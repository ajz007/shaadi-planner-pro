package workspace

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/jpeg"
	"maps"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

func testJPEG(t *testing.T, width, height int, shade uint8) []byte {
	t.Helper()
	picture := image.NewRGBA(image.Rect(0, 0, width, height))
	for x := range width {
		for y := range height {
			picture.Set(x, y, color.RGBA{shade, uint8(x), uint8(y), 255})
		}
	}
	var out bytes.Buffer
	if err := jpeg.Encode(&out, picture, &jpeg.Options{Quality: 80}); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func jpegSegment(marker byte, body string) []byte {
	length := len(body) + 2
	return append([]byte{0xFF, marker, byte(length >> 8), byte(length)}, body...)
}

func TestStripJPEGMetadata(t *testing.T) {
	plain := testJPEG(t, 40, 30, 90)
	icc := jpegSegment(0xE2, "ICC_PROFILE\x00\x01\x01profile")
	var phone []byte
	phone = append(phone, 0xFF, 0xD8)
	phone = append(phone, jpegSegment(0xE1, "Exif\x00\x00GPS 18.5204 N 73.8567 E")...)
	phone = append(phone, icc...)
	phone = append(phone, jpegSegment(0xE2, "MPF\x00second image")...)
	phone = append(phone, jpegSegment(0xED, "Photoshop 3.0\x00IPTC city")...)
	phone = append(phone, jpegSegment(0xFE, "taken at home")...)
	phone = append(phone, 0xFF) // a fill byte before the next marker
	phone = append(phone, plain[2:]...)
	// A second image after the first, as phones store depth maps, with its own Exif.
	phone = append(phone, 0xFF, 0xD8)
	phone = append(phone, jpegSegment(0xE1, "Exif\x00\x00GPS again")...)
	phone = append(phone, plain[2:]...)

	clean, ok := stripJPEGMetadata(phone)
	if !ok {
		t.Fatal("a valid phone JPEG was rejected")
	}
	want := append(append([]byte{0xFF, 0xD8}, icc...), plain[2:]...)
	if !bytes.Equal(clean, want) {
		t.Fatalf("stripped JPEG kept the wrong blocks: %d bytes, want %d", len(clean), len(want))
	}
	if bytes.Contains(clean, []byte("GPS")) || bytes.Contains(clean, []byte("IPTC")) || bytes.Contains(clean, []byte("home")) {
		t.Fatal("location or caption survived")
	}
	if _, err := jpeg.Decode(bytes.NewReader(clean)); err != nil {
		t.Fatalf("stripped JPEG does not decode: %v", err)
	}
	if again, ok := stripJPEGMetadata(plain); !ok || !bytes.Equal(again, plain) {
		t.Fatal("a JPEG without metadata changed")
	}
	for name, bad := range map[string][]byte{
		"empty":      nil,
		"PNG":        []byte("\x89PNG\r\n\x1a\nrest"),
		"truncated":  plain[:len(plain)/2],
		"no end":     plain[:len(plain)-2],
		"short head": {0xFF, 0xD8, 0xFF, 0xE1, 0x00},
		"bad length": append([]byte{0xFF, 0xD8, 0xFF, 0xE1, 0x00, 0x01}, plain[2:]...),
	} {
		if _, ok := stripJPEGMetadata(bad); ok {
			t.Errorf("%s: accepted", name)
		}
	}
}

type fakePhotoObjects struct {
	mu      sync.Mutex
	objects map[string][]byte
	removed []string
}

func (f *fakePhotoObjects) put(_ context.Context, key string, data []byte) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.objects[key] = bytes.Clone(data)
	return nil
}

func (f *fakePhotoObjects) get(_ context.Context, key string) ([]byte, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	data, ok := f.objects[key]
	if !ok {
		return nil, errors.New("no such object")
	}
	return data, nil
}

func (f *fakePhotoObjects) remove(_ context.Context, key string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	delete(f.objects, key)
	f.removed = append(f.removed, key)
	return nil
}

func TestWeddingPhotos(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	const origin = "http://127.0.0.1:8080"
	prefix := "photo-test:" + workspaceSecret() + ":"
	app := &workspaceHTTP{store: store, origin: origin, login: testWorkspaceLogin{prefix: prefix}}
	mux := http.NewServeMux()
	app.Register(mux)
	var weddings []string
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, wedding := range weddings {
			if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
				t.Error(err)
			}
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM photo_object_deletions WHERE object_key LIKE 'photos/%'"); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM family_passes WHERE source LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
	}()
	send := func(method, path, kind string, body []byte, cookie *http.Cookie, header http.Header, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, origin+path, bytes.NewReader(body)).WithContext(ctx)
		r.Header.Set("Content-Type", kind)
		r.Header.Set("Origin", origin)
		for name, values := range header {
			r.Header[name] = values
		}
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s: got %d, want %d: %s", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	login := func(code string) *http.Cookie {
		t.Helper()
		start := send("GET", "/auth/google/start", "", nil, nil, nil, http.StatusSeeOther)
		destination, err := url.Parse(start.Header().Get("Location"))
		if err != nil {
			t.Fatal(err)
		}
		callback := send("GET", "/auth/google/callback?code="+code+"&state="+destination.Query().Get("state"),
			"", nil, start.Result().Cookies()[0], nil, http.StatusSeeOther)
		for _, cookie := range callback.Result().Cookies() {
			if cookie.Name == workspaceSessionCookie {
				return cookie
			}
		}
		t.Fatal("sign-in did not set a session")
		return nil
	}
	owner, relative := login("owner"), login("relative")
	var ownerID string
	if err := store.db.QueryRowContext(ctx, "SELECT id FROM workspace_accounts WHERE identity_subject = $1", prefix+"owner").Scan(&ownerID); err != nil {
		t.Fatal(err)
	}
	newWedding := func() string {
		t.Helper()
		wedding, err := store.createWedding(ctx, ownerID, "Aarav & Meera", "2027-02-14", "Asia/Kolkata")
		if err != nil {
			t.Fatal(err)
		}
		weddings = append(weddings, wedding)
		return wedding
	}
	wedding := newWedding()
	if _, err := store.db.ExecContext(ctx, `WITH person AS (
		INSERT INTO wedding_people (wedding_id, name) VALUES ($1, 'Relative') RETURNING id
	) INSERT INTO wedding_memberships (wedding_id, account_id, person_id, role)
	SELECT $1, a.id, p.id, 'family' FROM person p CROSS JOIN workspace_accounts a WHERE a.identity_subject = $2`,
		wedding, prefix+"relative"); err != nil {
		t.Fatal(err)
	}
	upload := func(wedding string, photo []byte, cookie *http.Cookie, want int) weddingPhoto {
		t.Helper()
		w := send("POST", "/api/workspace/weddings/"+wedding+"/guest-rsvp/invitation/photos", "image/jpeg", photo, cookie, nil, want)
		var saved weddingPhoto
		if want == http.StatusOK || want == http.StatusCreated {
			if err := json.Unmarshal(w.Body.Bytes(), &saved); err != nil {
				t.Fatal(err)
			}
		}
		return saved
	}

	// Kept in PostgreSQL when no bucket is configured.
	plain := testJPEG(t, 64, 48, 10)
	withExif := append(append([]byte{0xFF, 0xD8}, jpegSegment(0xE1, "Exif\x00\x00GPS 18.52 N")...), plain[2:]...)
	saved := upload(wedding, withExif, owner, http.StatusCreated)
	if len(saved.Name) != 64 || saved.URL != "/media/photos/"+saved.Name+".jpg" || saved.Width != 64 || saved.Height != 48 ||
		saved.Bytes != len(plain) {
		t.Fatalf("saved photo: %+v", saved)
	}
	if again := upload(wedding, plain, owner, http.StatusOK); again != saved {
		t.Fatalf("the same photo without its Exif should match: %+v", again)
	}
	served := send("GET", saved.URL, "", nil, nil, nil, http.StatusOK)
	if !bytes.Equal(served.Body.Bytes(), plain) || served.Header().Get("Content-Type") != "image/jpeg" ||
		served.Header().Get("Cache-Control") != photoCacheControl {
		t.Fatalf("served photo: %d bytes, %v", served.Body.Len(), served.Header())
	}
	send("GET", saved.URL, "", nil, nil, http.Header{"If-None-Match": {`"` + saved.Name + `"`}}, http.StatusNotModified)

	// The same photo in another wedding gets another name.
	other := newWedding()
	if elsewhere := upload(other, plain, owner, http.StatusCreated); elsewhere.Name == saved.Name {
		t.Fatal("photo names must differ between weddings")
	}

	// Couple photos saved before photo storage move over, without their Exif.
	if _, err := store.db.ExecContext(ctx, `UPDATE weddings SET guest_page_photo=$2 WHERE id=$1`, other, withExif); err != nil {
		t.Fatal(err)
	}
	if err := store.moveGuestPagePhotos(ctx); err != nil {
		t.Fatal(err)
	}
	var movedName string
	var oldBytes []byte
	if err := store.db.QueryRowContext(ctx, `SELECT COALESCE(guest_page_photo_name,''),guest_page_photo FROM weddings WHERE id=$1`,
		other).Scan(&movedName, &oldBytes); err != nil || oldBytes != nil {
		t.Fatalf("couple photo not moved: %v", err)
	}
	if moved, err := store.photoBytes(ctx, movedName); err != nil || !bytes.Equal(moved, plain) {
		t.Fatalf("moved couple photo: %v", err)
	}

	// Only organizers upload, and only checked JPEGs.
	upload(wedding, testJPEG(t, 8, 8, 1), relative, http.StatusNotFound)
	upload(wedding, testJPEG(t, 8, 8, 1), nil, http.StatusUnauthorized)
	send("POST", "/api/workspace/weddings/"+wedding+"/guest-rsvp/invitation/photos", "image/png", plain, owner, nil, http.StatusUnprocessableEntity)
	upload(wedding, []byte("not a photo"), owner, http.StatusUnprocessableEntity)
	upload(wedding, testJPEG(t, 1601, 8, 1), owner, http.StatusUnprocessableEntity)
	upload(wedding, bytes.Repeat([]byte{0xFF}, maxPhotoBytes+1), owner, http.StatusRequestEntityTooLarge)
	send("GET", "/media/photos/"+strings.Repeat("0", 64)+".jpg", "", nil, nil, nil, http.StatusNotFound)
	send("GET", "/media/photos/"+saved.Name+".png", "", nil, nil, nil, http.StatusNotFound)

	// A wedding keeps up to 60 photos.
	// Each a different width, so no two compress to the same bytes.
	for i := range maxWeddingPhotos - 1 {
		upload(wedding, testJPEG(t, 9+i, 8, 20), owner, http.StatusCreated)
	}
	if body := send("POST", "/api/workspace/weddings/"+wedding+"/guest-rsvp/invitation/photos", "image/jpeg",
		testJPEG(t, 8, 8, 250), owner, nil, http.StatusUnprocessableEntity).Body.String(); !strings.Contains(body, "up to 60 photos") {
		t.Fatalf("limit message: %s", body)
	}

	// Photos stop working when the wedding's access ends.
	// Revoked access, as after a refund, closes the photo like the guest links.
	if _, err := store.db.ExecContext(ctx, `INSERT INTO family_passes (account_id, source, mode, wedding_id, consumed_at, revoked_at)
		VALUES ($1, $2, 'test', $3, now(), now())`, ownerID, prefix+"pass", wedding); err != nil {
		t.Fatal(err)
	}
	send("GET", saved.URL, "", nil, nil, nil, http.StatusNotFound)

	// With a bucket, the bytes go to S3 and are deleted with the wedding.
	objects := &fakePhotoObjects{objects: map[string][]byte{}}
	store.photos = objects
	defer func() { store.photos = nil }()
	bucketWedding := newWedding()
	inBucket := upload(bucketWedding, plain, owner, http.StatusCreated)
	key := photoObjectKey(bucketWedding, inBucket.Name)
	if !bytes.Equal(objects.objects[key], plain) {
		t.Fatalf("object not stored at %s", key)
	}
	var data []byte
	if err := store.db.QueryRowContext(ctx, `SELECT data FROM wedding_photos WHERE name=$1`, inBucket.Name).Scan(&data); err != nil || data != nil {
		t.Fatalf("bytes also kept in the database: %v", err)
	}
	if served := send("GET", inBucket.URL, "", nil, nil, nil, http.StatusOK); !bytes.Equal(served.Body.Bytes(), plain) {
		t.Fatal("photo from the bucket did not match")
	}
	if _, err := store.db.ExecContext(ctx, "DELETE FROM weddings WHERE id = $1", bucketWedding); err != nil {
		t.Fatal(err)
	}
	if err := store.deleteQueuedPhotoObjects(ctx); err != nil {
		t.Fatal(err)
	}
	if _, ok := objects.objects[key]; ok || !slices.Contains(objects.removed, key) {
		t.Fatalf("object not deleted with the wedding: removed %v", objects.removed)
	}
	send("GET", inBucket.URL, "", nil, nil, nil, http.StatusNotFound)

	// A photo uploaded again before the cleanup runs keeps its object.
	again := newWedding()
	first := upload(again, plain, owner, http.StatusCreated)
	if _, err := store.db.ExecContext(ctx, "DELETE FROM wedding_photos WHERE name = $1", first.Name); err != nil {
		t.Fatal(err)
	}
	upload(again, plain, owner, http.StatusCreated)
	if err := store.deleteQueuedPhotoObjects(ctx); err != nil {
		t.Fatal(err)
	}
	if _, ok := objects.objects[photoObjectKey(again, first.Name)]; !ok {
		t.Fatal("a re-uploaded photo lost its object")
	}

	// The invitation draft takes only this wedding's own photos.
	draft := func(name string, want int) {
		t.Helper()
		send("POST", "/api/workspace/weddings/"+again+"/guest-rsvp/invitation", "application/json",
			[]byte(`{"revision":0,"content":{"couplePhoto":{"name":"`+name+`","focusX":50,"focusY":30}},`+
				`"template":{"id":"blush-envelope","options":{"palette":"royal","lanterns":false}}}`), owner, nil, want)
	}
	draft(movedName, http.StatusUnprocessableEntity)
	draft(strings.Repeat("g", 64), http.StatusUnprocessableEntity)
	draft(first.Name, http.StatusOK)

	// Photos nothing uses are cleared after a day; the draft's photo stays.
	unused := upload(again, testJPEG(t, 10, 10, 5), owner, http.StatusCreated)
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_photos SET created_at=now()-interval '2 days' WHERE wedding_id=$1`, again); err != nil {
		t.Fatal(err)
	}
	if err := store.deleteUnusedPhotos(ctx); err != nil {
		t.Fatal(err)
	}
	var kept []string
	rows, err := store.db.QueryContext(ctx, `SELECT name FROM wedding_photos WHERE wedding_id=$1`, again)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			t.Fatal(err)
		}
		kept = append(kept, name)
	}
	rows.Close()
	if len(kept) != 1 || kept[0] != first.Name || slices.Contains(kept, unused.Name) {
		t.Fatalf("after clearing unused photos: %v", kept)
	}
}

func TestInvitationPhotoContent(t *testing.T) {
	name := func(c string) string { return strings.Repeat(c, 64) }
	event := "11111111-2222-3333-4444-555555555555"
	decode := func(raw string) (invitationContent, bool) {
		var content invitationContent
		if err := json.Unmarshal([]byte(raw), &content); err != nil {
			t.Fatal(err)
		}
		return content, content.normalize()
	}
	content, ok := decode(`{"couplePhoto":{"name":"` + name("a") + `","focusX":50,"focusY":20},
		"events":{"` + event + `":{"icon":"","subtitle":"","timeLabel":"","attire":"  Shades of yellow  ","photo":{"name":"` + name("b") + `","focusX":0,"focusY":100}}},
		"story":[{"when":"March 2019","place":"Pune","text":"We met.\nThen chai.","photo":{"name":"` + name("c") + `","focusX":10,"focusY":10}},
			{"when":"","place":"","text":""}],
		"gallery":[{"name":"` + name("d") + `","focusX":50,"focusY":50},{"name":"` + name("a") + `","focusX":50,"focusY":50}],
		"monogram":" A & M "}`)
	if !ok || content.Events[event].Attire != "Shades of yellow" || len(content.Story) != 1 || content.Story[0].Text != "We met.\nThen chai." ||
		content.Monogram != "A & M" {
		t.Fatalf("normalized: %+v", content)
	}
	if names := content.photoNames(); !slices.Equal(names, []string{name("a"), name("b"), name("c"), name("d")}) {
		t.Fatalf("photo names: %v", names)
	}
	// Guests get the couple photo but none of the section photos.
	shown := content
	shown.Events = maps.Clone(content.Events)
	shown.Story = slices.Clone(content.Story)
	shown.hideSectionPhotos()
	if shown.CouplePhoto == nil || shown.Events[event].Photo != nil || shown.Story[0].Photo != nil || shown.Gallery != nil ||
		content.Gallery == nil || content.Story[0].Photo == nil || content.Events[event].Photo == nil {
		t.Fatalf("section photos: shown %+v, stored %+v", shown, content)
	}
	content.removePhotos()
	if content.CouplePhoto != nil || content.Events[event].Photo != nil || content.Story[0].Photo != nil || content.Gallery != nil ||
		len(content.photoNames()) != 0 || content.Events[event].Attire == "" {
		t.Fatalf("photos left: %+v", content)
	}
	if content, ok := decode(`{"couplePhotoStyle":"watermark"}`); !ok || content.CouplePhotoStyle != "watermark" {
		t.Fatal("the watermark style was refused")
	}
	// An event style with only attire is kept; one left empty is dropped.
	if content, ok := decode(`{"events":{"` + event + `":{"icon":"","subtitle":"","timeLabel":"","attire":""}}}`); !ok || len(content.Events) != 0 {
		t.Fatalf("empty style kept: %+v", content.Events)
	}
	for label, raw := range map[string]string{
		"six chapters":    `{"story":[{},{},{},{},{},{}]}`,
		"nine photos":     `{"gallery":[` + strings.TrimSuffix(strings.Repeat(`{"name":"`+name("e")+`","focusX":1,"focusY":1},`, 9), ",") + `]}`,
		"bad name":        `{"gallery":[{"name":"photo.jpg","focusX":1,"focusY":1}]}`,
		"focus range":     `{"story":[{"photo":{"name":"` + name("f") + `","focusX":101,"focusY":1}}]}`,
		"long monogram":   `{"monogram":"ABCDEFGHI"}`,
		"photo style":     `{"couplePhotoStyle":"banner"}`,
		"long attire":     `{"events":{"` + event + `":{"icon":"","subtitle":"","timeLabel":"","attire":"` + strings.Repeat("x", 81) + `"}}}`,
		"long chapter":    `{"story":[{"text":"` + strings.Repeat("x", 241) + `"}]}`,
		"control in when": `{"story":[{"when":"a\u0007b"}]}`,
	} {
		if _, ok := decode(raw); ok {
			t.Errorf("%s: accepted", label)
		}
	}
}
