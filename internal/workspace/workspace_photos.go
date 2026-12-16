package workspace

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"image/jpeg"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/s3"
)

// Families add their own photos to invitations and Save the Dates: a couple
// photo, a photo per function, story chapters and a gallery. The studio
// shrinks each photo on the phone before upload; the server checks it again,
// removes its metadata and stores it under a name made from the wedding and
// the image. Guests load photos from /media/photos/<name>.jpg. The name is
// the only key, so it works like the guest links: whoever was sent it can
// open it, and nobody can guess it.

const (
	// maxPhotoBytes matches the wedding_photos check. The studio aims for
	// about 300 KB, so this leaves room for detailed photos.
	maxPhotoBytes    = 400 << 10
	maxPhotoSide     = 1600
	maxWeddingPhotos = 60
	// Names never change for the same bytes, so browsers keep photos a year.
	photoCacheControl = "private, max-age=31536000, immutable"
)

var (
	errPhotoLimit = errors.New("wedding photo limit reached")
	photoFileName = regexp.MustCompile(`^([0-9a-f]{64})\.jpg$`)
	photoName     = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

const photoUploadMessage = "Choose a JPEG photo up to 400 KB and 1,600 pixels on each side."

// photoObjects keeps photo bytes outside the database. A nil photoObjects
// on the store means photos are kept in PostgreSQL (local runs and tests).
type photoObjects interface {
	put(ctx context.Context, key string, data []byte) error
	get(ctx context.Context, key string) ([]byte, error)
	remove(ctx context.Context, key string) error
}

type s3PhotoObjects struct {
	client *s3.Client
	bucket string
}

// newS3PhotoObjects reads SHAADI_PHOTO_BUCKET, normally the private video
// bucket (spp-video-…), whose photos/ prefix is never public and is not
// covered by the 30-day rule for renders/. It returns nil when no bucket is
// set.
func newS3PhotoObjects(ctx context.Context) (*s3PhotoObjects, error) {
	bucket := strings.TrimSpace(os.Getenv("SHAADI_PHOTO_BUCKET"))
	if bucket == "" {
		return nil, nil
	}
	region := ""
	for _, name := range []string{"SHAADI_PHOTO_REGION", "SHAADI_VIDEO_REGION", "AWS_REGION"} {
		if region = strings.TrimSpace(os.Getenv(name)); region != "" {
			break
		}
	}
	if region == "" {
		return nil, errors.New("SHAADI_PHOTO_BUCKET needs a region (SHAADI_PHOTO_REGION, SHAADI_VIDEO_REGION or AWS_REGION)")
	}
	config, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion(region))
	if err != nil {
		return nil, fmt.Errorf("load AWS config for photos: %w", err)
	}
	return &s3PhotoObjects{client: s3.NewFromConfig(config), bucket: bucket}, nil
}

func (s *s3PhotoObjects) put(ctx context.Context, key string, data []byte) error {
	_, err := s.client.PutObject(ctx, &s3.PutObjectInput{
		Bucket: aws.String(s.bucket), Key: aws.String(key), Body: bytes.NewReader(data),
		ContentLength: aws.Int64(int64(len(data))), ContentType: aws.String("image/jpeg"),
	})
	return err
}

func (s *s3PhotoObjects) get(ctx context.Context, key string) ([]byte, error) {
	output, err := s.client.GetObject(ctx, &s3.GetObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(key)})
	if err != nil {
		return nil, err
	}
	defer output.Body.Close()
	data, err := io.ReadAll(io.LimitReader(output.Body, maxPhotoBytes+1))
	if err == nil && len(data) > maxPhotoBytes {
		err = errors.New("stored photo is larger than allowed")
	}
	return data, err
}

func (s *s3PhotoObjects) remove(ctx context.Context, key string) error {
	_, err := s.client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: aws.String(s.bucket), Key: aws.String(key)})
	return err
}

type weddingPhoto struct {
	Name   string `json:"name"`
	URL    string `json:"url"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Bytes  int    `json:"bytes"`
}

func photoURL(name string) string {
	return "/media/photos/" + name + ".jpg"
}

func photoObjectKey(wedding, name string) string {
	return "photos/" + wedding + "/" + name + ".jpg"
}

// stripJPEGMetadata returns the JPEG without the blocks that can carry
// location, camera or editing details: Exif and XMP (APP1), IPTC (APP13),
// comments, other application blocks, and a second image appended after the
// end of the first (phones store depth maps and HDR images that way, each
// with its own Exif). It keeps JFIF (APP0), the colour profile (APP2
// ICC_PROFILE) and Adobe colour information (APP14). Rotation in Exif is
// dropped too; the studio draws photos upright before upload.
func stripJPEGMetadata(data []byte) ([]byte, bool) {
	if len(data) < 4 || data[0] != 0xFF || data[1] != 0xD8 {
		return nil, false
	}
	out := make([]byte, 2, len(data))
	out[0], out[1] = 0xFF, 0xD8
	i := 2
	for {
		if i+2 > len(data) || data[i] != 0xFF {
			return nil, false
		}
		marker := data[i+1]
		if marker == 0xFF { // fill byte before a marker
			i++
			continue
		}
		if marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7) { // markers without a length
			out = append(out, 0xFF, marker)
			i += 2
			continue
		}
		if marker == 0xD8 || marker == 0xD9 || i+4 > len(data) {
			return nil, false
		}
		end := i + 2 + (int(data[i+2])<<8 | int(data[i+3]))
		if end < i+4 || end > len(data) {
			return nil, false
		}
		if marker == 0xDA { // start of scan: image data follows up to the end marker
			for j := end; j+1 < len(data); j++ {
				if data[j] == 0xFF && data[j+1] == 0xD9 {
					return append(out, data[i:j+2]...), true
				}
			}
			return nil, false
		}
		segment := data[i:end]
		keep := true
		switch {
		case marker == 0xE2:
			keep = bytes.HasPrefix(segment[4:], []byte("ICC_PROFILE\x00"))
		case marker == 0xE0 || marker == 0xEE:
		case marker >= 0xE1 && marker <= 0xEF, marker == 0xFE:
			keep = false
		}
		if keep {
			out = append(out, segment...)
		}
		i = end
	}
}

// uploadInvitationPhoto takes one JPEG as the request body and returns the
// photo's name and address. Uploading the same photo again returns the same
// name. Nothing shows the photo to guests until the invitation uses it.
func (a *workspaceHTTP) uploadInvitationPhoto(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxPhotoBytes+1))
	if err != nil || len(data) > maxPhotoBytes {
		httpx.Fail(w, http.StatusRequestEntityTooLarge, photoUploadMessage)
		return
	}
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	clean, ok := stripJPEGMetadata(data)
	if mediaType != "image/jpeg" || !ok {
		httpx.Fail(w, http.StatusUnprocessableEntity, photoUploadMessage)
		return
	}
	config, err := jpeg.DecodeConfig(bytes.NewReader(clean))
	if err != nil || config.Width > maxPhotoSide || config.Height > maxPhotoSide {
		httpx.Fail(w, http.StatusUnprocessableEntity, photoUploadMessage)
		return
	}
	if _, err := jpeg.Decode(bytes.NewReader(clean)); err != nil {
		httpx.Fail(w, http.StatusUnprocessableEntity, photoUploadMessage)
		return
	}
	photo, created, err := a.store.savePhoto(r.Context(), strings.ToLower(r.PathValue("wedding")), actor, clean,
		config.Width, config.Height)
	if errors.Is(err, errPhotoLimit) {
		httpx.Fail(w, http.StatusUnprocessableEntity, "A wedding can keep up to "+strconv.Itoa(maxWeddingPhotos)+" photos.")
		return
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	httpx.Reply(w, status, photo)
}

// savePhoto stores a checked JPEG for the wedding. created is false when the
// wedding already has the same photo. An empty actor skips the organizer
// check, for photos the app moves itself.
func (s *workspaceStore) savePhoto(ctx context.Context, wedding, actor string, data []byte, width, height int) (weddingPhoto, bool, error) {
	sum := sha256.New()
	sum.Write([]byte(wedding + ":"))
	sum.Write(data)
	name := hex.EncodeToString(sum.Sum(nil))
	photo := weddingPhoto{Name: name, URL: photoURL(name), Width: width, Height: height, Bytes: len(data)}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return photo, false, err
	}
	defer tx.Rollback()
	// Locking the wedding keeps two uploads at once from passing the limit.
	var id string
	if actor == "" {
		err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT id FROM weddings WHERE id=$1 FOR UPDATE`, wedding), &id)
	} else {
		err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT id FROM weddings WHERE id=$1 AND `+planningOrganizer+` FOR UPDATE`,
			wedding, actor), &id)
	}
	if err != nil {
		return photo, false, err
	}
	var count, same int
	err = tx.QueryRowContext(ctx, `SELECT count(*),count(*) FILTER (WHERE name=$2) FROM wedding_photos WHERE wedding_id=$1`,
		wedding, name).Scan(&count, &same)
	if err != nil {
		return photo, false, err
	}
	if same > 0 {
		return photo, false, nil
	}
	if count >= maxWeddingPhotos {
		return photo, false, errPhotoLimit
	}
	var key string
	var stored any = data
	if s.photos != nil {
		key, stored = photoObjectKey(wedding, name), nil
		// The same photo may have been deleted a moment ago. Taking its queue
		// entry waits for a cleanup that is removing the object right now,
		// so the upload below always comes after it.
		if _, err := tx.ExecContext(ctx, `DELETE FROM photo_object_deletions WHERE object_key=$1`, key); err != nil {
			return photo, false, err
		}
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO wedding_photos (name,wedding_id,bytes,width,height,object_key,data)
		VALUES ($1,$2,$3,$4,$5,NULLIF($6,''),$7)`, name, wedding, len(data), width, height, key, stored)
	if err != nil {
		return photo, false, err
	}
	if key != "" {
		if err := s.photos.put(ctx, key, data); err != nil {
			return photo, false, err
		}
	}
	return photo, true, tx.Commit()
}

// weddingPhotoFile serves a photo by its name. It stops working once the
// wedding's access has ended, as the guest links do.
func (a *workspaceHTTP) weddingPhotoFile(w http.ResponseWriter, r *http.Request) {
	match := photoFileName.FindStringSubmatch(r.PathValue("file"))
	if match == nil {
		w.Header().Set("Cache-Control", "no-store")
		http.NotFound(w, r)
		return
	}
	name := match[1]
	var key sql.NullString
	var data []byte
	err := a.store.db.QueryRowContext(r.Context(), `SELECT p.object_key,p.data FROM wedding_photos p WHERE p.name=$1
		AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=p.wedding_id
			AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))`, name).Scan(&key, &data)
	if errors.Is(err, sql.ErrNoRows) {
		w.Header().Set("Cache-Control", "no-store")
		http.NotFound(w, r)
		return
	}
	if err == nil && key.Valid {
		if a.store.photos == nil {
			err = errors.New("photo is in S3 but no photo bucket is configured")
		} else {
			data, err = a.store.photos.get(r.Context(), key.String)
		}
	}
	if err != nil {
		log.Printf("Could not load a wedding photo: %T", err)
		w.Header().Set("Cache-Control", "no-store")
		http.Error(w, "unavailable", http.StatusServiceUnavailable)
		return
	}
	etag := `"` + name + `"`
	w.Header().Set("Cache-Control", photoCacheControl)
	w.Header().Set("ETag", etag)
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(data)
}

// deleteQueuedPhotoObjects removes the S3 objects of deleted photos, a
// batch at a time.
func (s *workspaceStore) deleteQueuedPhotoObjects(ctx context.Context) error {
	if s.photos == nil {
		return nil
	}
	for range 20 {
		done, err := s.deleteQueuedPhotoObject(ctx)
		if err != nil || done {
			return err
		}
	}
	return nil
}

func (s *workspaceStore) deleteQueuedPhotoObject(ctx context.Context) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var key string
	var kept bool
	// The lock holds back an upload of the same photo until this is done.
	err = tx.QueryRowContext(ctx, `SELECT d.object_key,EXISTS (SELECT 1 FROM wedding_photos p WHERE p.object_key=d.object_key)
		FROM photo_object_deletions d ORDER BY d.queued_at,d.object_key LIMIT 1 FOR UPDATE OF d SKIP LOCKED`).Scan(&key, &kept)
	if errors.Is(err, sql.ErrNoRows) {
		return true, nil
	}
	if err != nil {
		return false, err
	}
	if !kept {
		if err := s.photos.remove(ctx, key); err != nil {
			return false, err
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM photo_object_deletions WHERE object_key=$1`, key); err != nil {
		return false, err
	}
	return false, tx.Commit()
}

// photoBytes loads a stored photo by name.
func (s *workspaceStore) photoBytes(ctx context.Context, name string) ([]byte, error) {
	var key sql.NullString
	var data []byte
	err := scanWorkspace(s.db.QueryRowContext(ctx, `SELECT object_key,data FROM wedding_photos WHERE name=$1`, name), &key, &data)
	if err == nil && key.Valid {
		if s.photos == nil {
			return nil, errors.New("photo is in S3 but no photo bucket is configured")
		}
		data, err = s.photos.get(ctx, key.String)
	}
	return data, err
}

// moveGuestPagePhotos moves couple photos saved before wedding_photos
// existed into it, a batch at a time. A photo changed while it moves is
// left for the next pass.
func (s *workspaceStore) moveGuestPagePhotos(ctx context.Context) error {
	type oldPhoto struct {
		wedding string
		data    []byte
	}
	photos, err := queryWorkspace(ctx, s.db, func(row *sql.Rows, photo *oldPhoto) error {
		return row.Scan(&photo.wedding, &photo.data)
	}, `SELECT id::text,guest_page_photo FROM weddings
		WHERE guest_page_photo IS NOT NULL AND guest_page_photo_name IS NULL ORDER BY id LIMIT 20`)
	if err != nil {
		return err
	}
	for _, photo := range photos {
		// Saved photos were checked as JPEGs; keep the original if its
		// structure is unusual rather than lose it.
		clean, ok := stripJPEGMetadata(photo.data)
		if !ok {
			clean = photo.data
		}
		config, err := jpeg.DecodeConfig(bytes.NewReader(clean))
		if err != nil || len(clean) > maxPhotoBytes || config.Width > maxPhotoSide || config.Height > maxPhotoSide {
			log.Printf("Left a couple photo that could not be moved (%d bytes)", len(photo.data))
			continue
		}
		saved, _, err := s.savePhoto(ctx, photo.wedding, "", clean, config.Width, config.Height)
		if err != nil {
			return err
		}
		moved, err := s.db.ExecContext(ctx, `UPDATE weddings SET guest_page_photo_name=$2,guest_page_photo=NULL
			WHERE id=$1 AND guest_page_photo_name IS NULL AND guest_page_photo=$3`, photo.wedding, saved.Name, photo.data)
		if err != nil {
			return err
		}
		if count, err := moved.RowsAffected(); err != nil || count == 0 {
			continue
		}
		// As migration 043 did for photos that had already moved.
		if _, err := s.db.ExecContext(ctx, `UPDATE wedding_invitations SET
				content=jsonb_set(content,'{couplePhoto}',jsonb_build_object('name',$2::text,'focusX',50,'focusY',50)),
				published=CASE WHEN published ? 'content' THEN jsonb_set(published,'{content,couplePhoto}',
					jsonb_build_object('name',$2::text,'focusX',50,'focusY',50)) ELSE published END
			WHERE wedding_id=$1 AND NOT (content ? 'couplePhoto')`, photo.wedding, saved.Name); err != nil {
			return err
		}
	}
	return nil
}

// deleteUnusedPhotos removes photos that nothing has used for a day: not the
// RSVP page, nor the invitation's draft or published version. The day gives
// a family time to save the draft a photo was uploaded for.
func (s *workspaceStore) deleteUnusedPhotos(ctx context.Context) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM wedding_photos p WHERE p.name IN (
		SELECT p.name FROM wedding_photos p
		WHERE p.created_at < now() - interval '1 day'
		AND NOT EXISTS (SELECT 1 FROM weddings w WHERE w.guest_page_photo_name=p.name)
		AND NOT EXISTS (SELECT 1 FROM wedding_invitations i WHERE i.wedding_id=p.wedding_id
			AND (strpos(i.content::text,p.name) > 0 OR strpos(COALESCE(i.published::text,''),p.name) > 0))
		AND NOT EXISTS (SELECT 1 FROM wedding_videos v WHERE v.photo_name=p.name AND v.status='rendering')
		ORDER BY p.created_at LIMIT 100)`)
	return err
}
