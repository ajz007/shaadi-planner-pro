package workspace

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"html"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
	"github.com/ajz007/shaadi-planner-pro/web"
	"github.com/jackc/pgx/v5/pgconn"
)

// A published invitation can be opened by anyone with its share link,
// /i/{slug}. Families forward it on WhatsApp, so the page carries a preview
// card. Unlike a household's RSVP link it shows only the functions that are
// not family-only, and it takes no replies.

var (
	shareSlugPattern = regexp.MustCompile(`^[a-z0-9-]{9,48}$`)
	pageDescription  = regexp.MustCompile(`<meta name="description" content="[^"]*" />`)
)

const shareSlugLetters = "abcdefghjkmnpqrstuvwxyz23456789"

// newShareSlug starts with the wedding's name, where it has Latin letters, so
// the link reads well when pasted, then adds 8 random characters (about 40
// bits) so links can't be guessed.
func newShareSlug(name string) string {
	var words []string
	for _, word := range strings.FieldsFunc(strings.ToLower(name), func(r rune) bool {
		return (r < 'a' || r > 'z') && (r < '0' || r > '9')
	}) {
		if len(strings.Join(append(words, word), "-")) > 30 {
			break
		}
		words = append(words, word)
	}
	if len(words) == 0 {
		words = []string{"wedding"}
	}
	random := make([]byte, 8)
	for i, b := range []byte(rand.Text())[:8] {
		random[i] = shareSlugLetters[int(b)%len(shareSlugLetters)]
	}
	return strings.Join(words, "-") + "-" + string(random)
}

type invitationShare struct {
	URL      string `json:"url,omitempty"`
	Enabled  bool   `json:"enabled"`
	Contacts bool   `json:"contacts"`
	Photo    bool   `json:"photo"`
}

func (a *workspaceHTTP) shareURL(slug string) string {
	if slug == "" {
		return ""
	}
	return a.origin + "/i/" + slug
}

// saveInvitationShare turns the link on or off, chooses what it shows, or
// replaces it with a new link so the old one stops working.
func (a *workspaceHTTP) saveInvitationShare(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	var input struct {
		Enabled, Contacts, Photo *bool
		Renew                    bool
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	var name string
	if err := scanWorkspace(a.store.db.QueryRowContext(ctx, `SELECT name FROM weddings WHERE id=$1`, wedding), &name); err != nil {
		workspaceFailure(w, err)
		return
	}
	var share invitationShare
	var slug sql.NullString
	for attempt := 0; ; attempt++ {
		err := scanWorkspace(a.store.db.QueryRowContext(ctx, `UPDATE wedding_invitations SET
			share_enabled=COALESCE($3,share_enabled),share_contacts=COALESCE($4,share_contacts),share_photo=COALESCE($5,share_photo),
			share_slug=CASE WHEN $6 AND share_slug IS NOT NULL THEN $7 ELSE share_slug END
			WHERE wedding_id=$1 AND `+planningOrganizer+` RETURNING share_slug,share_enabled,share_contacts,share_photo`,
			wedding, actor, input.Enabled, input.Contacts, input.Photo, input.Renew, newShareSlug(name)),
			&slug, &share.Enabled, &share.Contacts, &share.Photo)
		var dbError *pgconn.PgError
		if err != nil && attempt < 2 && errors.As(err, &dbError) && dbError.Code == "23505" {
			continue
		}
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		break
	}
	share.URL = a.shareURL(slug.String)
	httpx.Reply(w, http.StatusOK, share)
}

// sharedInvitation is the wedding behind a working share link. A link works
// while the invitation is published, the link is on, the wedding is paid for
// and its access hasn't been revoked or run out.
type sharedInvitation struct {
	Wedding, Name, Date, TimeZone string
	Contacts, Photo               bool
	// Design is the published invitation's design, for the link card.
	Design string
}

const sharedInvitationQuery = `SELECT w.id,w.name,w.wedding_date::text,w.time_zone,i.share_contacts,
	i.share_photo AND i.published->'content'->'couplePhoto'->>'name' IS NOT NULL, COALESCE(i.published->>'templateId','')
	FROM wedding_invitations i JOIN weddings w ON w.id=i.wedding_id
	WHERE i.share_slug=$1 AND i.share_enabled AND i.enabled AND i.published IS NOT NULL
	AND (w.plan='family' OR EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id=w.id AND p.revoked_at IS NULL))
	AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=w.id
		AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))`

func findSharedInvitation(ctx context.Context, db workspaceQueryer, slug string) (sharedInvitation, error) {
	var shared sharedInvitation
	if !shareSlugPattern.MatchString(slug) {
		return shared, errWorkspaceNotFound
	}
	err := scanWorkspace(db.QueryRowContext(ctx, sharedInvitationQuery, slug),
		&shared.Wedding, &shared.Name, &shared.Date, &shared.TimeZone, &shared.Contacts, &shared.Photo, &shared.Design)
	return shared, err
}

// publicInvitationPage answers the share page with the published invitation.
func (a *workspaceHTTP) publicInvitationPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	shared, err := findSharedInvitation(ctx, tx, r.PathValue("slug"))
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	page := guestPageDetails{Name: shared.Name, Date: shared.Date, TimeZone: shared.TimeZone}
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT guest_page_heading,guest_page_welcome,guest_page_theme
		FROM weddings WHERE id=$1`, shared.Wedding), &page.Design.Heading, &page.Design.Welcome, &page.Design.Theme)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	functions, err := queryWorkspace(ctx, tx, func(row *sql.Rows, id *string) error { return row.Scan(id) },
		`SELECT id FROM wedding_functions WHERE wedding_id=$1 AND NOT family_only`, shared.Wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	invitation, err := loadPublicInvitation(ctx, tx, shared.Wedding, functions)
	if err == nil && invitation == nil {
		err = errWorkspaceNotFound
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	showInvitationPhoto(&page.Design, invitation, shared.Photo)
	if page.Agency, err = a.guestBrand(ctx, tx, shared.Wedding); err != nil {
		workspaceFailure(w, err)
		return
	}
	couplePage, err := sharedCouplePath(ctx, tx, shared.Wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if !shared.Contacts {
		invitation.Content.Contacts = []invitationContact{}
	}
	// Each opening of a shared link is counted, without any detail of the
	// wedding or the guest. Link previews in chat apps fetch only the page
	// (sharePage), not this, so they aren't counted. A failed count doesn't
	// stop the invitation.
	counted, cancel := context.WithTimeout(r.Context(), time.Second)
	_ = a.store.countFunnelStep(counted, "share_view", "")
	cancel()
	httpx.Reply(w, http.StatusOK, struct {
		guestPageDetails
		Invitation *publicInvitation `json:"invitation"`
		CouplePage string            `json:"couplePage,omitempty"`
	}{page, invitation, couplePage})
}

func (a *workspaceHTTP) publicInvitationMusic(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	shared, err := findSharedInvitation(r.Context(), a.store.db, r.PathValue("slug"))
	var music []byte
	if err == nil {
		err = scanWorkspace(a.store.db.QueryRowContext(r.Context(), `SELECT music FROM wedding_invitations
			WHERE wedding_id=$1 AND music IS NOT NULL`, shared.Wedding), &music)
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.Header().Set("Content-Type", "audio/mpeg")
	w.Write(music)
}

// sharedPhoto is the couple's photo for the link's preview card. It is shown
// only when the organizers chose to.
func (a *workspaceHTTP) sharedPhoto(w http.ResponseWriter, r *http.Request) {
	shared, err := findSharedInvitation(r.Context(), a.store.db, r.PathValue("slug"))
	var photo []byte
	if err == nil && !shared.Photo {
		err = errWorkspaceNotFound
	}
	if err == nil {
		var name string
		err = scanWorkspace(a.store.db.QueryRowContext(r.Context(), `SELECT published->'content'->'couplePhoto'->>'name'
			FROM wedding_invitations WHERE wedding_id=$1 AND published->'content'->'couplePhoto'->>'name' IS NOT NULL`,
			shared.Wedding), &name)
		if err == nil {
			photo, err = a.store.photoBytes(r.Context(), name)
		}
	}
	if err != nil {
		w.Header().Set("Cache-Control", "no-store")
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.Header().Set("Content-Type", "image/jpeg")
	w.Write(photo)
}

// sharePage serves the app with the invitation's title and preview card in
// the page head, because WhatsApp reads those without running scripts.
func (a *workspaceHTTP) sharePage(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	var shared sharedInvitation
	err := errWorkspaceNotFound
	if shareSlugPattern.MatchString(slug) {
		shared, err = findSharedInvitation(r.Context(), a.store.db, slug)
	}
	status := http.StatusOK
	title, description := "Wedding invitation", "This invitation link is unavailable. Ask the family for a new link."
	var tags []string
	switch {
	case errors.Is(err, errWorkspaceNotFound):
		status = http.StatusNotFound
	case err != nil:
		status = http.StatusServiceUnavailable
		description = "This invitation can't be opened right now. Try again in a minute."
	default:
		title = shared.Name + " · Wedding invitation"
		description = "You're invited. Tap to open the invitation."
		if date, err := time.Parse(time.DateOnly, shared.Date); err == nil {
			description = date.Format("Monday, 2 January 2006") + " · " + description
		}
		tags = append(tags, `<meta property="og:type" content="website" />`,
			`<meta property="og:url" content="`+html.EscapeString(a.shareURL(slug))+`" />`)
		if shared.Photo {
			tags = append(tags, `<meta property="og:image" content="`+html.EscapeString(a.shareURL(slug)+"/photo.jpg")+`" />`)
		} else {
			// Without the couple's photo, the card shows the invitation's design.
			tags = append(tags, a.designCardTags(shared.Design)...)
		}
	}
	a.writeLinkPage(w, status, title, description, tags)
}

// designCardTags are the head tags for a design's link card, if it has one.
func (a *workspaceHTTP) designCardTags(design string) []string {
	if shareCard(design) == nil {
		return nil
	}
	return []string{`<meta property="og:image" content="` + html.EscapeString(a.origin+"/share-cards/"+design+".jpg") + `" />`,
		`<meta property="og:image:width" content="1200" />`, `<meta property="og:image:height" content="630" />`}
}

// writeLinkPage serves the app with a link's own title, description and card
// tags. Search engines are told not to list it.
func (a *workspaceHTTP) writeLinkPage(w http.ResponseWriter, status int, title, description string, tags []string) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex")
	file := a.indexFile
	if file == "" {
		file = "web/dist/index.html"
	}
	index, err := os.ReadFile(file)
	if err != nil {
		http.Error(w, "unavailable", http.StatusServiceUnavailable)
		return
	}
	tags = append(tags, `<meta name="robots" content="noindex" />`,
		`<meta property="og:title" content="`+html.EscapeString(title)+`" />`,
		`<meta property="og:description" content="`+html.EscapeString(description)+`" />`)
	page := string(index)
	page = strings.Replace(page, "<title>Shaadi Planner Pro</title>", "<title>"+html.EscapeString(title)+"</title>\n    "+strings.Join(tags, "\n    "), 1)
	page = pageDescription.ReplaceAllLiteralString(page, `<meta name="description" content="`+html.EscapeString(description)+`" />`)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	w.Write([]byte(page))
}

// coupleCard names the couple page's link card among the designs'.
const coupleCard = "couple"

var shareCardName = regexp.MustCompile(`^([a-z0-9-]{1,40})\.jpg$`)

// shareCard is a design's link card, or nil if the design has none.
func shareCard(design string) []byte {
	if design == coupleCard {
		return web.CoupleCard
	}
	if !shareCardName.MatchString(design + ".jpg") {
		return nil
	}
	card, err := web.ShareCards.ReadFile("src/invitation/templates/" + design + "/card.jpg")
	if err != nil {
		return nil
	}
	return card
}

// shareCardFile serves a design's link card. The cards show no wedding's
// details, so apps and browsers may cache them.
func shareCardFile(w http.ResponseWriter, r *http.Request) {
	match := shareCardName.FindStringSubmatch(r.PathValue("file"))
	var card []byte
	if match != nil {
		card = shareCard(match[1])
	}
	if card == nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Write(card)
}
