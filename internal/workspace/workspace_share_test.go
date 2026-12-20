package workspace

import (
	"bytes"
	"context"
	"encoding/json"
	"github.com/ajz007/shaadi-planner-pro/web"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestNewShareSlug(t *testing.T) {
	for name, prefix := range map[string]string{
		"Aarav & Meera":                     "aarav-meera-",
		"आरव & मीरा":                        "wedding-",
		"Meera Venkataraman & Aarav Sharma": "meera-venkataraman-aarav-",
		"Priya 2027":                        "priya-2027-",
	} {
		slug := newShareSlug(name)
		if !strings.HasPrefix(slug, prefix) || len(slug) != len(prefix)+8 || !shareSlugPattern.MatchString(slug) {
			t.Errorf("newShareSlug(%q) = %q, want %q and 8 random characters", name, slug, prefix)
		}
	}
	if newShareSlug("Aarav & Meera") == newShareSlug("Aarav & Meera") {
		t.Error("two links for the same names are the same")
	}
}

func writeTestIndex(t *testing.T) string {
	t.Helper()
	file := filepath.Join(t.TempDir(), "index.html")
	if err := os.WriteFile(file, []byte(`<html><head>
    <meta name="description" content="Plan an Indian wedding together." />
    <title>Shaadi Planner Pro</title>
  </head><body><div id="root"></div></body></html>`), 0o600); err != nil {
		t.Fatal(err)
	}
	return file
}

// A link that can't be a share link is answered without the database.
func TestSharePageUnavailable(t *testing.T) {
	app := &workspaceHTTP{origin: "https://planner.example.test", indexFile: writeTestIndex(t)}
	w := httptest.NewRecorder()
	r := httptest.NewRequest("GET", "/i/NOT_A_LINK", nil)
	r.SetPathValue("slug", "NOT_A_LINK")
	app.sharePage(w, r)
	body := w.Body.String()
	if w.Code != http.StatusNotFound || w.Header().Get("X-Robots-Tag") != "noindex" ||
		!strings.Contains(body, `<title>Wedding invitation</title>`) || !strings.Contains(body, `content="This invitation link is unavailable.`) ||
		strings.Contains(body, "Plan an Indian wedding") || !strings.Contains(body, `<div id="root">`) {
		t.Fatalf("unavailable link: %d %v\n%s", w.Code, w.Header(), body)
	}
}

func TestInvitationShareLink(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	const origin = "http://127.0.0.1:8080"
	prefix := "share-link-test:" + workspaceSecret() + ":"
	app := &workspaceHTTP{store: store, origin: origin, login: testWorkspaceLogin{prefix: prefix}, indexFile: writeTestIndex(t)}
	mux := http.NewServeMux()
	app.Register(mux)
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, `DELETE FROM weddings WHERE id IN (SELECT m.wedding_id FROM wedding_memberships m
			JOIN workspace_accounts a ON a.id = m.account_id WHERE a.identity_subject LIKE $1)`, prefix+"%"); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM family_passes WHERE source LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
	}()
	request := func(method, path, body string, cookie *http.Cookie, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, origin+path, strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", origin)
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
	start := request("GET", "/auth/google/start", "", nil, http.StatusSeeOther)
	destination, err := url.Parse(start.Header().Get("Location"))
	if err != nil {
		t.Fatal(err)
	}
	var owner *http.Cookie
	for _, cookie := range request("GET", "/auth/google/callback?code=owner&state="+destination.Query().Get("state"),
		"", start.Result().Cookies()[0], http.StatusSeeOther).Result().Cookies() {
		if cookie.Name == workspaceSessionCookie {
			owner = cookie
		}
	}
	var account string
	if err := store.db.QueryRowContext(ctx, "SELECT id FROM workspace_accounts WHERE identity_subject = $1", prefix+"owner").Scan(&account); err != nil {
		t.Fatal(err)
	}
	created, err := store.createWeddingFromDraft(ctx, account, "Aarav & Meera", "2027-02-14", "Asia/Kolkata",
		&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30", Template: "royal-scroll"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.ExecContext(ctx, `INSERT INTO wedding_functions (wedding_id, name, starts_at, family_only)
		VALUES ($1, 'Family puja', '2027-02-13 09:00+05:30', true)`, created); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_invitations SET content = jsonb_set(content, '{contacts}',
		'[{"name":"Ravi","role":"Uncle","phone":"9800000000"}]') WHERE wedding_id = $1`, created); err != nil {
		t.Fatal(err)
	}
	couplePhoto := testJPEG(t, 24, 16, 120)
	savedPhoto, _, err := store.savePhoto(ctx, created, "", couplePhoto, 24, 16)
	if err != nil {
		t.Fatal(err)
	}
	// The share link shows the published invitation's photo, not the RSVP page's.
	if _, err := store.db.ExecContext(ctx, `UPDATE weddings SET guest_page_photo_name = $2 WHERE id = $1`, created, savedPhoto.Name); err != nil {
		t.Fatal(err)
	}
	invitationPhoto := testJPEG(t, 30, 20, 200)
	publishedPhoto, _, err := store.savePhoto(ctx, created, "", invitationPhoto, 30, 20)
	if err != nil {
		t.Fatal(err)
	}
	// In the draft, so it is published with the rest.
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_invitations SET content = jsonb_set(content, '{couplePhoto}',
		jsonb_build_object('name', $2::text, 'focusX', 40, 'focusY', 25)),
		published = CASE WHEN published ? 'content' THEN jsonb_set(published, '{content,couplePhoto}',
			jsonb_build_object('name', $2::text, 'focusX', 40, 'focusY', 25)) END
		WHERE wedding_id = $1`, created, publishedPhoto.Name); err != nil {
		t.Fatal(err)
	}
	invitation := "/api/workspace/weddings/" + created + "/guest-rsvp/invitation"
	var settings struct {
		Revision int
		Share    invitationShare
	}
	load := func() {
		t.Helper()
		if err := json.Unmarshal(request("GET", invitation, "", owner, http.StatusOK).Body.Bytes(), &settings); err != nil {
			t.Fatal(err)
		}
	}
	load()
	if settings.Share.URL != "" || !settings.Share.Enabled || !settings.Share.Contacts || settings.Share.Photo {
		t.Fatalf("share link before publishing: %+v", settings.Share)
	}
	request("POST", invitation+"/publish", `{"action":"publish","revision":`+strconv.Itoa(settings.Revision)+`}`, owner, http.StatusOK)
	load()
	first := settings.Share.URL
	slug := strings.TrimPrefix(first, origin+"/i/")
	if !strings.HasPrefix(slug, "aarav-meera-") || !shareSlugPattern.MatchString(slug) {
		t.Fatalf("share link after publishing: %+v", settings.Share)
	}
	// Publishing again keeps the link.
	request("POST", invitation+"/publish", `{"action":"publish","revision":`+strconv.Itoa(settings.Revision)+`}`, owner, http.StatusOK)
	load()
	if settings.Share.URL != first {
		t.Fatalf("republishing changed the link from %s to %s", first, settings.Share.URL)
	}

	// Anyone can open it, without signing in: functions that aren't
	// family-only, with contacts, without the photo unless chosen.
	var shared struct {
		Name       string
		Design     guestPageDesign
		Invitation publicInvitation
	}
	open := func(slug string) {
		t.Helper()
		if err := json.Unmarshal(request("GET", "/api/public-invitation/"+slug, "", nil, http.StatusOK).Body.Bytes(), &shared); err != nil {
			t.Fatal(err)
		}
	}
	open(slug)
	if shared.Name != "Aarav & Meera" || len(shared.Invitation.Events) != 1 || shared.Invitation.Events[0].Name != "Wedding" ||
		len(shared.Invitation.Content.Contacts) != 1 || shared.Design.CoverPhotoURL != "" || shared.Invitation.Content.CouplePhoto != nil ||
		shared.Invitation.Template.ID != "royal-scroll" {
		t.Fatalf("shared invitation: %+v", shared)
	}
	var views int64
	if err := store.db.QueryRowContext(ctx, `SELECT COALESCE(SUM(sessions),0) FROM invitation_funnel_daily WHERE step='share_view'
		AND day=(now() AT TIME ZONE 'Asia/Kolkata')::date`).Scan(&views); err != nil || views < 1 {
		t.Fatalf("shared invitation view not counted: %d (%v)", views, err)
	}
	page := request("GET", "/i/"+slug, "", nil, http.StatusOK)
	if body := page.Body.String(); page.Header().Get("X-Robots-Tag") != "noindex" ||
		!strings.Contains(body, `<title>Aarav &amp; Meera · Wedding invitation</title>`) ||
		!strings.Contains(body, `<meta property="og:description" content="Sunday, 14 February 2027 · You&#39;re invited.`) ||
		!strings.Contains(body, `<meta property="og:url" content="`+first+`" />`) ||
		!strings.Contains(body, `<meta property="og:image" content="`+origin+`/share-cards/royal-scroll.jpg" />`) || strings.Contains(body, "photo.jpg") {
		t.Fatalf("share page head:\n%s", body)
	}
	request("GET", "/i/"+slug+"/photo.jpg", "", nil, http.StatusNotFound)
	if card := request("GET", "/share-cards/royal-scroll.jpg", "", nil, http.StatusOK); card.Header().Get("Content-Type") != "image/jpeg" || card.Body.Len() < 1000 {
		t.Fatalf("design card: %d bytes", card.Body.Len())
	}

	share := invitation + "/share"
	request("POST", share, `{"contacts":false,"photo":true}`, owner, http.StatusOK)
	open(slug)
	if len(shared.Invitation.Content.Contacts) != 0 || shared.Design.CoverPhotoURL != publishedPhoto.URL ||
		shared.Design.CoverPhotoFocus == nil || *shared.Design.CoverPhotoFocus != (photoFocus{X: 40, Y: 25}) {
		t.Fatalf("shared invitation without contacts, with the photo: %+v", shared)
	}
	if photo := request("GET", "/i/"+slug+"/photo.jpg", "", nil, http.StatusOK); !bytes.Equal(photo.Body.Bytes(), invitationPhoto) {
		t.Fatalf("photo: %d bytes", photo.Body.Len())
	}
	if body := request("GET", "/i/"+slug, "", nil, http.StatusOK).Body.String(); !strings.Contains(body, `<meta property="og:image" content="`+first+`/photo.jpg" />`) {
		t.Fatalf("share page with photo:\n%s", body)
	}

	// Turning the link off, or making a new one, stops the old link.
	request("POST", share, `{"enabled":false}`, owner, http.StatusOK)
	request("GET", "/api/public-invitation/"+slug, "", nil, http.StatusNotFound)
	request("GET", "/i/"+slug, "", nil, http.StatusNotFound)
	request("POST", share, `{"enabled":true}`, owner, http.StatusOK)
	open(slug)
	var renewed invitationShare
	if err := json.Unmarshal(request("POST", share, `{"renew":true}`, owner, http.StatusOK).Body.Bytes(), &renewed); err != nil || renewed.URL == first {
		t.Fatalf("new link %+v (%v)", renewed, err)
	}
	request("GET", "/api/public-invitation/"+slug, "", nil, http.StatusNotFound)
	slug = strings.TrimPrefix(renewed.URL, origin+"/i/")
	open(slug)
	// Hidden from guests, the link shows nothing.
	load()
	request("POST", invitation+"/publish", `{"action":"unpublish","revision":`+strconv.Itoa(settings.Revision)+`}`, owner, http.StatusOK)
	request("GET", "/api/public-invitation/"+slug, "", nil, http.StatusNotFound)
	request("GET", "/api/public-invitation/"+slug+"/music", "", nil, http.StatusNotFound)
	load()
	request("POST", invitation+"/publish", `{"action":"publish","revision":`+strconv.Itoa(settings.Revision)+`}`, owner, http.StatusOK)
	open(slug)
	// Revoked access, as after a refund, closes the link.
	if _, err := store.db.ExecContext(ctx, `INSERT INTO family_passes (account_id, source, mode, wedding_id, consumed_at, revoked_at)
		VALUES ($1, $2, 'test', $3, now(), now())`, account, prefix+"pass", created); err != nil {
		t.Fatal(err)
	}
	request("GET", "/api/public-invitation/"+slug, "", nil, http.StatusNotFound)

	// An unpaid invitation-only wedding's link never opens, even if one exists.
	store.invitationPack = true
	unpaid, err := store.createPlannedWedding(ctx, account, "Draft wedding", "2027-03-01", "Asia/Kolkata",
		&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30"}, true)
	if err != nil {
		t.Fatal(err)
	}
	draft := newShareSlug("Draft wedding")
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_invitations SET share_slug = $2,
		published = `+draftSnapshot+`, enabled = true WHERE wedding_id = $1`, unpaid, draft); err != nil {
		t.Fatal(err)
	}
	request("GET", "/api/public-invitation/"+draft, "", nil, http.StatusNotFound)
	request("GET", "/api/public-invitation/Not-A-Slug", "", nil, http.StatusNotFound)

	// A default time setup filled in reads "Time to be announced"; a chosen time, even midnight, keeps no label.
	for _, test := range []struct {
		time    string
		unknown bool
		label   string
	}{{"20:00", true, "Time to be announced"}, {"00:00", false, ""}, {"19:30", false, ""}} {
		wedding, err := store.createWeddingFromDraft(ctx, account, "Timed wedding", "2027-03-01", "Asia/Kolkata",
			&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: test.time, TimeUnknown: test.unknown, Template: "royal-scroll"})
		if err != nil {
			t.Fatal(err)
		}
		var label string
		if err := store.db.QueryRowContext(ctx, `SELECT COALESCE(i.content->'events'->(f.id::text)->>'timeLabel', '')
			FROM wedding_invitations i JOIN wedding_functions f USING (wedding_id) WHERE i.wedding_id = $1`, wedding).Scan(&label); err != nil {
			t.Fatal(err)
		}
		if label != test.label {
			t.Errorf("start %s: got time label %q, want %q", test.time, label, test.label)
		}
	}
}

// The family's preview link shows the saved draft of an unpaid wedding for a
// week, without contacts, and never opens the share link it stands before.
func TestInvitationShareLinkPreview(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	store.invitationPack = true
	const origin = "http://127.0.0.1:8080"
	subject := "preview-link-test:" + workspaceSecret()
	var owner, other, wedding string
	for _, account := range []struct {
		subject string
		id      *string
	}{{subject + ":owner", &owner}, {subject + ":other", &other}} {
		if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name) VALUES ($1, 'Tester') RETURNING id`,
			account.subject).Scan(account.id); err != nil {
			t.Fatal(err)
		}
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, query := range []string{`DELETE FROM weddings WHERE id IN (SELECT m.wedding_id FROM wedding_memberships m
			JOIN workspace_accounts a ON a.id = m.account_id WHERE a.identity_subject LIKE $1)`,
			`DELETE FROM family_passes WHERE source LIKE $1`, `DELETE FROM workspace_accounts WHERE identity_subject LIKE $1`} {
			if _, err := store.db.ExecContext(cleanup, query, subject+"%"); err != nil {
				t.Error(err)
			}
		}
	}()
	wedding, err = store.createPlannedWedding(ctx, owner, "Aarav & Meera", "2027-02-14", "Asia/Kolkata",
		&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30", Template: "royal-scroll"}, true)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.ExecContext(ctx, `INSERT INTO wedding_functions (wedding_id, name, starts_at, family_only)
		VALUES ($1, 'Family puja', '2027-02-13 09:00+05:30', true)`, wedding); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_invitations SET content = jsonb_set(content, '{contacts}',
		'[{"name":"Ravi","role":"Uncle","phone":"9800000000"}]') WHERE wedding_id = $1`, wedding); err != nil {
		t.Fatal(err)
	}
	app := &workspaceHTTP{store: store, origin: origin, indexFile: writeTestIndex(t)}
	// As the signed-in account, past the session check.
	change := func(account, body string, want int) (link invitationPreviewLink) {
		t.Helper()
		r := httptest.NewRequest("POST", origin+"/preview-link", strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		r.SetPathValue("wedding", wedding)
		w := httptest.NewRecorder()
		app.saveInvitationPreview(w, r, account)
		if w.Code != want {
			t.Fatalf("preview link %s: got %d, want %d: %s", body, w.Code, want, w.Body)
		}
		if want == http.StatusOK {
			if err := json.Unmarshal(w.Body.Bytes(), &link); err != nil {
				t.Fatal(err)
			}
		}
		return link
	}
	mux := http.NewServeMux()
	app.login = testWorkspaceLogin{prefix: subject}
	app.Register(mux)
	get := func(path string, want int) string {
		t.Helper()
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", origin+path, nil).WithContext(ctx))
		if w.Code != want {
			t.Fatalf("GET %s: got %d, want %d: %s", path, w.Code, want, w.Body)
		}
		return w.Body.String()
	}

	change(other, `{"enabled":true}`, http.StatusNotFound)
	link := change(owner, `{"enabled":true}`, http.StatusOK)
	slug := strings.TrimPrefix(link.URL, origin+"/p/")
	if !strings.HasPrefix(slug, "aarav-meera-") || link.ExpiresAt == nil || time.Until(*link.ExpiresAt) < 6*24*time.Hour {
		t.Fatalf("preview link: %+v", link)
	}
	var shown struct {
		Name       string
		Invitation publicInvitation
	}
	body := get("/api/invitation-preview/"+slug, http.StatusOK)
	if err := json.Unmarshal([]byte(body), &shown); err != nil {
		t.Fatal(err)
	}
	if shown.Name != "Aarav & Meera" || shown.Invitation.Template.ID != "royal-scroll" || shown.Invitation.HasMusic ||
		len(shown.Invitation.Events) != 1 || shown.Invitation.Events[0].Name != "Wedding" || strings.Contains(body, "9800000000") {
		t.Fatalf("previewed invitation: %s", body)
	}
	if page := get("/p/"+slug, http.StatusOK); !strings.Contains(page, `<title>Aarav &amp; Meera · Invitation preview</title>`) ||
		!strings.Contains(page, `/share-cards/royal-scroll.jpg`) || !strings.Contains(page, `content="noindex"`) {
		t.Fatalf("preview page head:\n%s", page)
	}
	// It is not a share link, and asking again keeps it.
	get("/api/public-invitation/"+slug, http.StatusNotFound)
	get("/i/"+slug, http.StatusNotFound)
	if again := change(owner, `{"enabled":true}`, http.StatusOK); again.URL != link.URL {
		t.Fatalf("the link changed from %s to %s", link.URL, again.URL)
	}
	// After a week it ends, and the next one is new.
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_invitations SET preview_expires_at = now() - interval '1 minute' WHERE wedding_id = $1`, wedding); err != nil {
		t.Fatal(err)
	}
	get("/api/invitation-preview/"+slug, http.StatusNotFound)
	get("/p/"+slug, http.StatusNotFound)
	renewed := change(owner, `{"enabled":true}`, http.StatusOK)
	if renewed.URL == link.URL {
		t.Fatal("an ended link came back")
	}
	slug = strings.TrimPrefix(renewed.URL, origin+"/p/")
	get("/api/invitation-preview/"+slug, http.StatusOK)
	if off := change(owner, `{"enabled":false}`, http.StatusOK); off.URL != "" {
		t.Fatalf("link after turning it off: %+v", off)
	}
	get("/api/invitation-preview/"+slug, http.StatusNotFound)
	// Access that has ended closes it too.
	slug = strings.TrimPrefix(change(owner, `{"enabled":true}`, http.StatusOK).URL, origin+"/p/")
	get("/api/invitation-preview/"+slug, http.StatusOK)
	if _, err := store.db.ExecContext(ctx, `INSERT INTO family_passes (account_id, source, mode, wedding_id, consumed_at, revoked_at)
		VALUES ($1, $2, 'test', $3, now(), now())`, owner, subject+":pass", wedding); err != nil {
		t.Fatal(err)
	}
	get("/api/invitation-preview/"+slug, http.StatusNotFound)
}

// Every design has a link card, and only design cards are served.
func TestShareCards(t *testing.T) {
	designs, err := web.InvitationTemplates.ReadDir("src/invitation/templates")
	if err != nil || len(designs) == 0 {
		t.Fatal(err)
	}
	for _, design := range designs {
		if card := shareCard(design.Name()); len(card) < 1000 || len(card) > 300_000 || card[0] != 0xFF || card[1] != 0xD8 {
			t.Errorf("%s: card missing, not a JPEG, or over WhatsApp's 300 KB: %d bytes", design.Name(), len(card))
		}
	}
	for file, want := range map[string]int{"royal-scroll.jpg": 200, "royal-scroll.png": 404, "nope.jpg": 404, "..%2Fmanifest.jpg": 404, "Royal-Scroll.jpg": 404} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", "/share-cards/x", nil)
		r.SetPathValue("file", file)
		shareCardFile(w, r)
		if w.Code != want {
			t.Errorf("%s: got %d, want %d", file, w.Code, want)
		}
	}
}

// Every design has the WebP thumbnail the gallery shows (made from its
// preview.png by web/scripts/preview-webp.mjs); without it the card is blank.
func TestDesignThumbnails(t *testing.T) {
	designs, err := web.InvitationTemplates.ReadDir("src/invitation/templates")
	if err != nil || len(designs) == 0 {
		t.Fatal(err)
	}
	for _, design := range designs {
		thumbnail, err := os.ReadFile("../../web/src/invitation/templates/" + design.Name() + "/preview.webp")
		if err != nil || len(thumbnail) < 12 || string(thumbnail[:4]) != "RIFF" || string(thumbnail[8:12]) != "WEBP" {
			t.Errorf("%s: preview.webp missing or not WebP (%v); run node scripts/preview-webp.mjs %s", design.Name(), err, design.Name())
		}
	}
}
