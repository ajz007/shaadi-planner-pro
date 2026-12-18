package workspace

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// WhatsApp videos are rendered on AWS Lambda (Remotion, see video/) from the
// published invitation. Organizers ask for a video; the studio then polls,
// and each poll checks the render's progress with Lambda and records the
// finished file. MP4s stay in Remotion's private S3 bucket and are served
// through short-lived links. Videos come with the Family Pass.

// The compositions (video/src/Root.tsx) mount the family's own invitation
// design at phone size; the renderer scales them to 1080 × 1920.
var videoCompositions = map[string]string{"save-the-date": "template-save-the-date", "invite": "template-invite"}
var videoFileNames = map[string]string{"save-the-date": "save-the-date", "invite": "invitation"}
var videoLanguages = map[string]bool{"english": true, "hindi": true, "tamil": true, "telugu": true}

// A render that has not finished in this long is treated as lost.
const videoRenderTimeout = 15 * time.Minute

// Fair use for paid weddings, across both kinds of video. A render costs a
// rupee or two on Lambda, so this only stops runaway use; it also keeps one
// wedding from holding the account's shared Lambda capacity. Unpaid weddings
// have unpaidVideoRenders instead.
const (
	paidVideoRendersPerDay = 20
	paidVideoRendersTotal  = 100
)

// Asking for a video again with nothing changed returns the last file while
// it is this fresh. The countdown in the video moves on, so older files are
// made again.
const videoReuseWindow = 6 * time.Hour

var (
	retentionInterval     = strconv.Itoa(int(videoRetention/time.Second)) + " seconds"
	renderTimeoutInterval = strconv.Itoa(int(videoRenderTimeout/time.Second)) + " seconds"
)

// What the video needs to draw. It matches PlannerSnapshot in
// video/src/wedding/snapshot.ts.
type videoSnapshot struct {
	WeddingName string `json:"weddingName"`
	// The guest page heading; templates fall back to it for the couple's names.
	Heading         string            `json:"heading"`
	WeddingDate     string            `json:"weddingDate"`
	TimeZone        string            `json:"timeZone"`
	TemplateID      string            `json:"templateId"`
	TemplateOptions map[string]any    `json:"templateOptions"`
	Content         invitationContent `json:"content"`
	Events          []invitationEvent `json:"events"`
	// A one-time URL Lambda fetches the couple photo from, if there is one.
	Photo    string `json:"photo,omitempty"`
	Language string `json:"language"`
	// When the render was requested, in Unix milliseconds. The countdown in
	// the video counts from it, so every Lambda rendering a chunk agrees.
	RenderedAt int64 `json:"renderedAt"`
	// Previews for unpaid invitation-only weddings carry a "made with" mark.
	Watermark bool `json:"watermark,omitempty"`
	// ShareURL is the invitation's public link. Invitation-only weddings
	// have no household RSVP links, so their invite video ends with it and a
	// QR code instead of "reply using the link we sent you".
	ShareURL string `json:"shareUrl,omitempty"`
}

type weddingVideo struct {
	Kind        string     `json:"kind"`
	Language    string     `json:"language"`
	Status      string     `json:"status"`
	Progress    float64    `json:"progress"`
	HasFile     bool       `json:"hasFile"`
	Bytes       int64      `json:"bytes"`
	RequestedAt time.Time  `json:"requestedAt"`
	FinishedAt  *time.Time `json:"finishedAt,omitempty"`
	Watermarked bool       `json:"watermarked"`
	// The design the video was made with; empty for videos made before this was recorded.
	TemplateID string `json:"templateId"`
	renderID   string
	bucket     string
	checkedAt  sql.NullTime
}

const weddingVideoColumns = `kind,language,status,progress,
	file_key IS NOT NULL AND file_finished_at > now() - $2::interval,COALESCE(file_bytes,0),requested_at,file_finished_at,
	COALESCE(render_id,''),COALESCE(render_bucket,''),checked_at,watermarked,COALESCE(template_id,'')`

func scanWeddingVideo(row interface{ Scan(...any) error }, video *weddingVideo) error {
	var finished sql.NullTime
	if err := row.Scan(&video.Kind, &video.Language, &video.Status, &video.Progress, &video.HasFile, &video.Bytes,
		&video.RequestedAt, &finished, &video.renderID, &video.bucket, &video.checkedAt, &video.Watermarked, &video.TemplateID); err != nil {
		return err
	}
	if finished.Valid && video.HasFile {
		video.FinishedAt = &finished.Time
	}
	return nil
}

func (a *workspaceHTTP) weddingVideos(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	var published, drafted bool
	var invitationDesign, saveTheDateDesign string
	err := a.store.db.QueryRowContext(ctx, `SELECT published IS NOT NULL,true,COALESCE(published->>'templateId',template_id),
		COALESCE(save_the_date_design->>'templateId','') FROM wedding_invitations WHERE wedding_id=$1`, wedding).
		Scan(&published, &drafted, &invitationDesign, &saveTheDateDesign)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		workspaceFailure(w, err)
		return
	}
	_, paid, err := a.store.weddingPlan(ctx, wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	videos, err := queryWorkspace(ctx, a.store.db, func(rows *sql.Rows, video *weddingVideo) error { return scanWeddingVideo(rows, video) },
		`SELECT `+weddingVideoColumns+` FROM wedding_videos WHERE wedding_id=$1 ORDER BY kind DESC`, wedding, retentionInterval)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	for i := range videos {
		if err := a.checkVideo(r, wedding, &videos[i]); err != nil {
			log.Printf("could not check a video render: %v", err)
		}
	}
	if videos == nil {
		videos = []weddingVideo{}
	}
	httpx.Reply(w, http.StatusOK, map[string]any{"enabled": a.video != nil, "published": published, "drafted": drafted, "paid": paid,
		"invitationDesign": invitationDesign, "saveTheDateDesign": saveTheDateDesign, "videos": videos})
}

// checkVideo asks Lambda how a render is going, at most every few seconds,
// and records the result. Updates only apply to the render that was checked.
func (a *workspaceHTTP) checkVideo(r *http.Request, wedding string, video *weddingVideo) error {
	if video.Status != "rendering" || a.video == nil {
		return nil
	}
	ctx := r.Context()
	if time.Since(video.RequestedAt) > videoRenderTimeout {
		video.Status = "failed"
		_, err := a.store.db.ExecContext(ctx, `UPDATE wedding_videos SET status='failed',error='The render did not finish.',photo_token=NULL
			WHERE wedding_id=$1 AND kind=$2 AND status='rendering' AND requested_at=$3`, wedding, video.Kind, video.RequestedAt)
		return err
	}
	if video.renderID == "" || (video.checkedAt.Valid && time.Since(video.checkedAt.Time) < 3*time.Second) {
		return nil
	}
	progress, err := a.video.progress(ctx, video.renderID, video.bucket)
	if err != nil {
		return err
	}
	switch {
	case progress.Failed:
		video.Status = "failed"
		_, err = a.store.db.ExecContext(ctx, `UPDATE wedding_videos SET status='failed',error=$4,photo_token=NULL,checked_at=now()
			WHERE wedding_id=$1 AND kind=$2 AND render_id=$3`, wedding, video.Kind, video.renderID, truncate(progress.Error, 500))
	case progress.Done && progress.Key != "":
		now := time.Now()
		video.Status, video.Progress, video.HasFile, video.Bytes, video.FinishedAt = "ready", 1, true, progress.Bytes, &now
		_, err = a.store.db.ExecContext(ctx, `UPDATE wedding_videos SET status='ready',progress=1,photo_token=NULL,checked_at=now(),
			file_bucket=render_bucket,file_key=$4,file_bytes=$5,file_finished_at=now(),error=NULL
			WHERE wedding_id=$1 AND kind=$2 AND render_id=$3`, wedding, video.Kind, video.renderID, progress.Key, progress.Bytes)
	default:
		video.Progress = progress.Progress
		_, err = a.store.db.ExecContext(ctx, `UPDATE wedding_videos SET progress=$4,checked_at=now()
			WHERE wedding_id=$1 AND kind=$2 AND render_id=$3`, wedding, video.Kind, video.renderID, progress.Progress)
	}
	return err
}

func truncate(text string, limit int) string {
	if len(text) <= limit {
		return text
	}
	return strings.ToValidUTF8(text[:limit], "")
}

// requestWeddingVideo snapshots the published invitation and starts a render
// on Lambda. While a render is running, asking again is refused.
func (a *workspaceHTTP) requestWeddingVideo(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	if a.video == nil {
		httpx.Fail(w, http.StatusServiceUnavailable, "WhatsApp videos aren’t switched on yet.")
		return
	}
	var input struct{ Kind, Language string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if videoCompositions[input.Kind] == "" || !videoLanguages[input.Language] {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	plan, paid, err := a.store.weddingPlan(ctx, wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if !paid {
		var renders int
		if err := a.store.db.QueryRowContext(ctx, `SELECT COALESCE(SUM(renders),0) FROM wedding_videos WHERE wedding_id=$1`, wedding).Scan(&renders); err != nil {
			workspaceFailure(w, err)
			return
		}
		if renders >= unpaidVideoRenders {
			httpx.Fail(w, http.StatusTooManyRequests, "You’ve made the most preview videos we can offer before the Invitation Pack. Get the pack to keep making videos.")
			return
		}
	} else {
		var today, total int
		if err := a.store.db.QueryRowContext(ctx, `SELECT
			(SELECT count(*) FROM wedding_video_renders WHERE wedding_id=$1 AND requested_at > now() - interval '1 day'),
			(SELECT COALESCE(SUM(renders),0) FROM wedding_videos WHERE wedding_id=$1)`, wedding).Scan(&today, &total); err != nil {
			workspaceFailure(w, err)
			return
		}
		if total >= paidVideoRendersTotal {
			httpx.Fail(w, http.StatusTooManyRequests, "You’ve made "+strconv.Itoa(paidVideoRendersTotal)+" videos for this wedding, the most we include. Write to us if you need more.")
			return
		}
		if today >= paidVideoRendersPerDay {
			httpx.Fail(w, http.StatusTooManyRequests, "You’ve made "+strconv.Itoa(paidVideoRendersPerDay)+" videos today. You can make more tomorrow.")
			return
		}
	}
	// Paid weddings' invite videos film what guests see. A save-the-date only
	// needs the names and the date, so it may be made from the draft before
	// the invitation is published. An unpaid invitation-only wedding can't
	// publish, so its watermarked previews film the draft.
	saveTheDate := input.Kind == "save-the-date"
	snapshot := videoSnapshot{Language: input.Language, RenderedAt: time.Now().UnixMilli(), Watermark: !paid}
	var raw, options, ownDesign []byte
	var template string
	var version int
	var hasPhoto bool
	var shareSlug, photoHash string
	err = a.store.db.QueryRowContext(ctx, `WITH i AS (SELECT wedding_id,
			CASE WHEN $2 AND $3 THEN COALESCE(published,`+draftSnapshot+`) WHEN $2 THEN published ELSE `+draftSnapshot+` END AS shown,
			CASE WHEN $2 AND share_enabled AND enabled THEN COALESCE(share_slug,'') ELSE '' END AS share,
			CASE WHEN $3 THEN save_the_date_design END AS own_design
			FROM wedding_invitations WHERE wedding_id=$1)
		SELECT w.name,w.guest_page_heading,w.wedding_date::text,w.time_zone,
		-- Videos don't draw the watermark yet, so a watermark invitation's video has no photo.
		CASE WHEN i.shown->'content'->>'couplePhotoStyle'='watermark' THEN NULL ELSE i.shown->'content'->'couplePhoto'->>'name' END IS NOT NULL,
		CASE WHEN i.shown->'content'->>'couplePhotoStyle'='watermark' THEN '' ELSE COALESCE(i.shown->'content'->'couplePhoto'->>'name','') END,
		i.shown->'content',i.shown->>'templateId',(i.shown->>'templateVersion')::integer,i.shown->'templateOptions',i.share,i.own_design
		FROM weddings w JOIN i ON i.wedding_id=w.id
		WHERE w.id=$1 AND i.shown IS NOT NULL`, wedding, paid, saveTheDate).
		Scan(&snapshot.WeddingName, &snapshot.Heading, &snapshot.WeddingDate, &snapshot.TimeZone, &hasPhoto, &photoHash,
			&raw, &template, &version, &options, &shareSlug, &ownDesign)
	if errors.Is(err, sql.ErrNoRows) {
		if saveTheDate {
			httpx.Fail(w, http.StatusConflict, "Add your names in the invitation studio first. The save-the-date uses them.")
		} else {
			httpx.Fail(w, http.StatusConflict, "Publish the invitation first. The video uses what guests see.")
		}
		return
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	snapshot.Content = decodeInvitationContent(raw)
	// A clean video is for the couple who paid (workspace_names.go).
	if paid {
		if err := a.store.keepCoupleNames(ctx, wedding, snapshot.Content); err != nil {
			workspaceFailure(w, err)
			return
		}
	}
	if plan == "invitation" {
		snapshot.ShareURL = a.shareURL(shareSlug)
	}
	// Videos get posted to WhatsApp Status and Instagram, so they leave out
	// the family's phone numbers. Templates hide the section when it's empty.
	snapshot.Content.Contacts = []invitationContact{}
	design := storedDesign(template, version, options)
	// The save-the-date's own design, in that design's default look.
	var own struct {
		TemplateID      string `json:"templateId"`
		TemplateVersion int    `json:"templateVersion"`
	}
	if json.Unmarshal(ownDesign, &own) == nil && own.TemplateID != "" {
		if _, ok := invitationTemplates[own.TemplateID]; ok {
			design = storedDesign(own.TemplateID, own.TemplateVersion, nil)
		}
	}
	snapshot.TemplateID, snapshot.TemplateOptions = design.ID, design.Options
	token := newRSVPToken()
	if hasPhoto {
		snapshot.Photo = a.origin + "/api/video-photo/" + token
	}
	snapshot.Events, err = queryWorkspace(ctx, a.store.db, scanInvitationEvent, `SELECT `+invitationEventColumns+`
		FROM wedding_functions f `+guestPlaceJoin+` WHERE f.wedding_id=$1 AND NOT f.family_only ORDER BY f.starts_at,f.id`, wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	hash, err := videoSnapshotHash(snapshot, photoHash)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	// Nothing changed since the last video: hand that one back.
	var reused bool
	err = a.store.db.QueryRowContext(ctx, `SELECT true FROM wedding_videos WHERE wedding_id=$1 AND kind=$2 AND status='ready'
		AND snapshot_hash=$3 AND file_key IS NOT NULL AND file_finished_at > now() - $4::interval`,
		wedding, input.Kind, hash, strconv.Itoa(int(videoReuseWindow/time.Second))+" seconds").Scan(&reused)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		workspaceFailure(w, err)
		return
	}
	if reused {
		httpx.Reply(w, http.StatusOK, map[string]any{"status": "ready", "reused": true})
		return
	}
	var claimed bool
	err = a.store.db.QueryRowContext(ctx, `INSERT INTO wedding_videos (wedding_id,kind,language,status,photo_token,requested_by,watermarked,template_id,snapshot_hash,photo_name)
		VALUES ($1,$2,$3,'rendering',$4,$5,$7,$8,$9,NULLIF($10,''))
		ON CONFLICT (wedding_id,kind) DO UPDATE SET language=excluded.language,status='rendering',photo_token=excluded.photo_token,
			photo_name=excluded.photo_name,
			watermarked=excluded.watermarked,template_id=excluded.template_id,snapshot_hash=excluded.snapshot_hash,
			render_id=NULL,render_bucket=NULL,progress=0,error=NULL,requested_by=excluded.requested_by,requested_at=now(),
			checked_at=NULL,renders=wedding_videos.renders+1
		WHERE wedding_videos.status<>'rendering' OR wedding_videos.requested_at < now() - $6::interval
		RETURNING true`, wedding, input.Kind, input.Language, token, actor, renderTimeoutInterval, !paid, design.ID, hash,
		photoHash).Scan(&claimed)
	if errors.Is(err, sql.ErrNoRows) {
		httpx.Fail(w, http.StatusConflict, "This video is already being made. It will be ready in a minute or two.")
		return
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	renderID, bucket, err := a.video.start(ctx, videoCompositions[input.Kind], snapshot)
	if err != nil {
		log.Printf("could not start a video render: %v", err)
		if _, dbErr := a.store.db.ExecContext(ctx, `UPDATE wedding_videos SET status='failed',error=$2,photo_token=NULL
			WHERE photo_token=$1`, token, truncate(err.Error(), 500)); dbErr != nil {
			log.Printf("could not record the failed render: %v", dbErr)
		}
		// Not 502: Railway's proxy replaces a 502 body with its own HTML page.
		httpx.Fail(w, http.StatusInternalServerError, "We couldn’t start the video. Try again in a minute.")
		return
	}
	if _, err := a.store.db.ExecContext(ctx, `UPDATE wedding_videos SET render_id=$2,render_bucket=$3 WHERE photo_token=$1`,
		token, renderID, bucket); err != nil {
		workspaceFailure(w, err)
		return
	}
	// Counted once the render has started, so a family retrying through a
	// Lambda outage isn't held to the daily limit. Only the last day counts,
	// so older entries go as new ones come.
	if _, err := a.store.db.ExecContext(ctx, `WITH old AS (DELETE FROM wedding_video_renders WHERE wedding_id=$1 AND requested_at < now() - interval '2 days')
		INSERT INTO wedding_video_renders (wedding_id,kind) VALUES ($1,$2)`, wedding, input.Kind); err != nil {
		log.Printf("could not count a video render: %v", err)
	}
	httpx.Reply(w, http.StatusAccepted, map[string]string{"status": "rendering"})
}

// videoSnapshotHash identifies what a render would draw. The request time
// and the photo's one-time link change on every request, so the hash leaves
// them out and uses the photo's own hash instead.
func videoSnapshotHash(snapshot videoSnapshot, photoHash string) (string, error) {
	snapshot.RenderedAt, snapshot.Photo = 0, ""
	data, err := json.Marshal(snapshot)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(append(data, photoHash...))
	return hex.EncodeToString(sum[:]), nil
}

// saveVideoDesign sets the save-the-date video's design. An empty templateId
// goes back to the invitation's design.
func (a *workspaceHTTP) saveVideoDesign(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	var input struct {
		TemplateID string `json:"templateId"`
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	var design any
	if input.TemplateID != "" {
		template, ok := invitationTemplates[input.TemplateID]
		if !ok {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		raw, err := json.Marshal(map[string]any{"templateId": template.ID, "templateVersion": template.Version})
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		design = string(raw)
	}
	result, err := a.store.db.ExecContext(r.Context(), `UPDATE wedding_invitations SET save_the_date_design=$2::jsonb WHERE wedding_id=$1`,
		r.PathValue("wedding"), design)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if changed, _ := result.RowsAffected(); changed == 0 {
		httpx.Fail(w, http.StatusConflict, "Add your names in the invitation studio first.")
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]string{"saveTheDateDesign": input.TemplateID})
}

// videoPhoto serves the couple photo to the Lambda render that holds the
// one-time token. Tokens stop working when the render finishes or after the
// render timeout.
func (a *workspaceHTTP) videoPhoto(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	token := r.PathValue("token")
	if len(token) != 43 {
		http.NotFound(w, r)
		return
	}
	var name string
	var photo []byte
	err := a.store.db.QueryRowContext(r.Context(), `SELECT photo_name FROM wedding_videos
		WHERE photo_token=$1 AND status='rendering' AND requested_at > now() - $2::interval AND photo_name IS NOT NULL`,
		token, renderTimeoutInterval).Scan(&name)
	if err == nil {
		photo, err = a.store.photoBytes(r.Context(), name)
	}
	if errors.Is(err, sql.ErrNoRows) || errors.Is(err, errWorkspaceNotFound) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		http.Error(w, "unavailable", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	// The render's browser reads the photo's bytes from the S3-hosted
	// templates' origin. The one-time token is the only access check.
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Write(photo)
}

var unsafeFileName = regexp.MustCompile(`[^\p{L}\p{N}]+`)

// weddingVideoFile sends the last finished MP4. Playing and downloading
// redirect to a short-lived S3 link; ?share=1 streams the file through the
// app so the browser can hand it to the phone's share sheet (S3 links are
// cross-origin, which fetch can't read).
func (a *workspaceHTTP) weddingVideoFile(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	kind := r.PathValue("kind")
	if videoCompositions[kind] == "" || a.video == nil {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	var bucket, key, name string
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, `SELECT v.file_bucket,v.file_key,w.name
		FROM wedding_videos v JOIN weddings w ON w.id=v.wedding_id
		WHERE v.wedding_id=$1 AND v.kind=$2 AND v.file_key IS NOT NULL AND v.file_finished_at > now() - $3::interval`,
		wedding, kind, retentionInterval), &bucket, &key, &name)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	file := strings.Trim(unsafeFileName.ReplaceAllString(name, "-"), "-")
	if file == "" {
		file = "wedding"
	}
	file += "-" + videoFileNames[kind] + ".mp4"
	download, share := r.URL.Query().Get("download") == "1", r.URL.Query().Get("share") == "1"
	if download || share {
		_, paid, err := a.store.weddingPlan(ctx, wedding)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		if !paid {
			workspaceFailure(w, errInvitationUnpaid)
			return
		}
		if _, err := a.store.db.ExecContext(ctx, `UPDATE wedding_videos SET downloads=downloads+1 WHERE wedding_id=$1 AND kind=$2`, wedding, kind); err != nil {
			workspaceFailure(w, err)
			return
		}
	}
	link, err := a.video.fileURL(ctx, bucket, key, file, download)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if !share {
		http.Redirect(w, r, link, http.StatusFound)
		return
	}
	// A 5 MB file can take longer than the server's default write timeout on
	// a slow phone connection.
	http.NewResponseController(w).SetWriteDeadline(time.Now().Add(5 * time.Minute))
	response, err := http.Get(link)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	w.Header().Set("Content-Type", "video/mp4")
	if response.ContentLength > 0 {
		w.Header().Set("Content-Length", strconv.FormatInt(response.ContentLength, 10))
	}
	io.Copy(w, response.Body)
}
