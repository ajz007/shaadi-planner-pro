package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Invitation-only weddings reach the studio and what it needs, and nothing else.
func TestInvitationRoutes(t *testing.T) {
	mux := http.NewServeMux()
	var allowed bool
	for _, pattern := range []string{
		"GET /api/workspace/weddings/{wedding}", "POST /api/workspace/weddings/{wedding}/{action}",
		"GET /api/workspace/weddings/{wedding}/guests", "GET /api/workspace/weddings/{wedding}/planning",
		"POST /api/workspace/weddings/{wedding}/planning/{kind}/{record}", "GET /api/workspace/weddings/{wedding}/guest-rsvp",
		"GET /api/workspace/weddings/{wedding}/guest-rsvp/page", "POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/publish",
		"GET /api/workspace/weddings/{wedding}/guest-rsvp/videos/{kind}", "GET /api/workspace/weddings/{wedding}/finance",
		"POST /api/workspace/weddings/{wedding}/details/{section}/{record}",
		"GET /api/workspace/weddings/{wedding}/snapshot.xlsx", "GET /api/workspace/weddings/{wedding}/team-access",
		"POST /api/workspace/weddings/{wedding}/invitation-pack", "POST /api/workspace/weddings/{wedding}/guest-rsvp/videos/design",
		"POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/preview-link",
		"POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/reminder",
	} {
		mux.HandleFunc(pattern, func(_ http.ResponseWriter, r *http.Request) { allowed = invitationRoute(r) })
	}
	const wedding = "/api/workspace/weddings/00000000-0000-4000-8000-000000000001"
	for path, want := range map[string]bool{
		"GET " + wedding:                                          true,
		"POST " + wedding + "/functions":                          true,
		"POST " + wedding + "/tasks":                              false,
		"POST " + wedding + "/invite":                             false,
		"GET " + wedding + "/guests":                              false,
		"GET " + wedding + "/planning":                            true,
		"POST " + wedding + "/planning/functions/new":             true,
		"POST " + wedding + "/planning/places/new":                true,
		"POST " + wedding + "/planning/timeline/new":              false,
		"GET " + wedding + "/guest-rsvp":                          false,
		"GET " + wedding + "/guest-rsvp/page":                     true,
		"POST " + wedding + "/guest-rsvp/invitation/publish":      true,
		"GET " + wedding + "/guest-rsvp/videos/invite":            true,
		"GET " + wedding + "/finance":                             false,
		"POST " + wedding + "/details/gifts/new":                  false,
		"GET " + wedding + "/snapshot.xlsx":                       false,
		"GET " + wedding + "/team-access":                         true,
		"POST " + wedding + "/invitation-pack":                    true,
		"POST " + wedding + "/guest-rsvp/videos/design":           true,
		"POST " + wedding + "/guest-rsvp/invitation/preview-link": true,
		"POST " + wedding + "/guest-rsvp/invitation/reminder":     true,
	} {
		method, target, _ := strings.Cut(path, " ")
		allowed = !want
		mux.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(method, target, nil))
		if allowed != want {
			t.Errorf("%s allowed = %v, want %v", path, allowed, want)
		}
	}
}

func TestInvitationOnlyWeddings(t *testing.T) {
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
	store.passMode = "test"
	const origin = "http://127.0.0.1:8080"
	prefix := "invitation-plan-test:" + workspaceSecret() + ":"
	files := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("mp4")) }))
	defer files.Close()
	renderer := &fakeVideoRenderer{files: files.URL}
	app := &workspaceHTTP{store: store, origin: origin, login: testWorkspaceLogin{prefix: prefix}, video: renderer}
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
	login := func(code string) *http.Cookie {
		t.Helper()
		start := request("GET", "/auth/google/start", "", nil, http.StatusSeeOther)
		destination, err := url.Parse(start.Header().Get("Location"))
		if err != nil {
			t.Fatal(err)
		}
		callback := request("GET", "/auth/google/callback?code="+code+"&state="+destination.Query().Get("state"),
			"", start.Result().Cookies()[0], http.StatusSeeOther)
		for _, cookie := range callback.Result().Cookies() {
			if cookie.Name == workspaceSessionCookie {
				return cookie
			}
		}
		t.Fatal("sign-in did not set a session")
		return nil
	}
	owner := login("owner")
	create := `{"name":"Meera & Aarav","date":"2027-02-14","timeZone":"Asia/Kolkata","plan":"invitation",
		"draft":{"bride":"Meera","groom":"Aarav","function":"Wedding","functionTime":"19:30","template":"royal-scroll"}}`

	// Switched off, an invitation-only wedding can't be created, and a full
	// planner wedding still needs a Family Pass.
	request("POST", "/api/workspace/weddings", create, owner, http.StatusUnprocessableEntity)
	request("POST", "/api/workspace/weddings", strings.Replace(create, `"plan":"invitation",`, "", 1), owner, http.StatusPaymentRequired)
	request("POST", "/api/workspace/weddings", strings.Replace(create, `"invitation"`, `"deluxe"`, 1), owner, http.StatusUnprocessableEntity)
	if body := request("GET", "/api/workspace/session", "", owner, http.StatusOK).Body.String(); !strings.Contains(body, `"invitationPack":false`) {
		t.Fatalf("session before switching on: %s", body)
	}

	store.invitationPack = true
	if body := request("GET", "/api/workspace/session", "", owner, http.StatusOK).Body.String(); !strings.Contains(body, `"invitationPack":true`) {
		t.Fatalf("session after switching on: %s", body)
	}
	var created struct{ ID string }
	if err := json.Unmarshal(request("POST", "/api/workspace/weddings", create, owner, http.StatusCreated).Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	wedding := "/api/workspace/weddings/" + created.ID
	// One unpaid invitation at a time.
	if body := request("POST", "/api/workspace/weddings", create, owner, http.StatusConflict).Body.String(); !strings.Contains(body, "invitation in progress") {
		t.Fatalf("second unpaid invitation: %s", body)
	}
	var view struct {
		Wedding weddingSummary `json:"wedding"`
	}
	if err := json.Unmarshal(request("GET", wedding, "", owner, http.StatusOK).Body.Bytes(), &view); err != nil {
		t.Fatal(err)
	}
	if view.Wedding.Plan != "invitation" || view.Wedding.Paid {
		t.Fatalf("new invitation wedding is %+v", view.Wedding)
	}
	var list []weddingSummary
	if err := json.Unmarshal(request("GET", "/api/workspace/weddings", "", owner, http.StatusOK).Body.Bytes(), &list); err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].Plan != "invitation" || list[0].Paid || list[0].AccessEndsAt == nil {
		t.Fatalf("wedding list %+v", list)
	}
	// Unpaid drafts are removed after 60 days.
	var days float64
	if err := store.db.QueryRowContext(ctx, `SELECT EXTRACT(EPOCH FROM a.delete_at - w.created_at) / 86400
		FROM family_wedding_access a JOIN weddings w ON w.id = a.wedding_id WHERE a.wedding_id = $1`, created.ID).Scan(&days); err != nil || days < 59.9 || days > 60.1 {
		t.Fatalf("unpaid draft expires after %.2f days (%v), want 60", days, err)
	}

	// The studio and what it needs work; the rest of the planner does not.
	request("GET", wedding+"/planning", "", owner, http.StatusOK)
	request("GET", wedding+"/guest-rsvp/page", "", owner, http.StatusOK)
	request("GET", wedding+"/guest-rsvp/invitation", "", owner, http.StatusOK)
	request("GET", wedding+"/guests", "", owner, http.StatusPaymentRequired)
	request("GET", wedding+"/guest-rsvp", "", owner, http.StatusPaymentRequired)
	request("GET", wedding+"/finance", "", owner, http.StatusPaymentRequired)
	request("POST", wedding+"/tasks", `{"title":"Book a band"}`, owner, http.StatusPaymentRequired)

	// Unpaid: no publishing; videos are watermarked previews of the draft.
	request("POST", wedding+"/guest-rsvp/invitation/publish", `{"action":"publish","revision":1}`, owner, http.StatusPaymentRequired)
	videos := wedding + "/guest-rsvp/videos"
	if body := request("GET", videos, "", owner, http.StatusOK).Body.String(); !strings.Contains(body, `"paid":false`) {
		t.Fatalf("unpaid video list: %s", body)
	}
	request("POST", videos, `{"kind":"invite","language":"english"}`, owner, http.StatusAccepted)
	if !renderer.props.Watermark || renderer.props.TemplateID != "royal-scroll" || renderer.props.Content.Bride.Name != "Meera" || renderer.props.ShareURL != "" {
		t.Fatalf("unpaid preview rendered %+v", renderer.props)
	}
	renderer.state = videoProgress{Done: true, Key: "renders/preview.mp4", Bytes: 3}
	if body := request("GET", videos, "", owner, http.StatusOK).Body.String(); !strings.Contains(body, `"watermarked":true`) {
		t.Fatalf("finished preview: %s", body)
	}
	request("GET", videos+"/invite", "", owner, http.StatusFound)
	request("GET", videos+"/invite?download=1", "", owner, http.StatusPaymentRequired)
	request("GET", videos+"/invite?share=1", "", owner, http.StatusPaymentRequired)
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_videos SET renders = $2 WHERE wedding_id = $1`, created.ID, unpaidVideoRenders); err != nil {
		t.Fatal(err)
	}
	request("POST", videos, `{"kind":"invite","language":"english"}`, owner, http.StatusTooManyRequests)

	// With an invitation pass the wedding publishes, and videos film what
	// guests see without a watermark. The planner stays closed.
	if _, err := store.db.ExecContext(ctx, `INSERT INTO family_passes (account_id, source, mode, kind, wedding_id, consumed_at)
		SELECT id, $2, 'test', 'invitation', $3, now() FROM workspace_accounts WHERE identity_subject = $1`,
		prefix+"owner", prefix+"pass", created.ID); err != nil {
		t.Fatal(err)
	}
	var settings struct{ Revision int }
	if err := json.Unmarshal(request("GET", wedding+"/guest-rsvp/invitation", "", owner, http.StatusOK).Body.Bytes(), &settings); err != nil {
		t.Fatal(err)
	}
	request("POST", wedding+"/guest-rsvp/invitation/publish", `{"action":"publish","revision":`+strconv.Itoa(settings.Revision)+`}`, owner, http.StatusOK)
	request("GET", videos+"/invite?download=1", "", owner, http.StatusFound)
	request("POST", videos, `{"kind":"invite","language":"english"}`, owner, http.StatusAccepted)
	// A published pack wedding's invite video ends with its public link.
	if renderer.props.Watermark || !strings.HasPrefix(renderer.props.ShareURL, origin+"/i/") {
		t.Fatalf("paid video was watermarked or has no share link: %+v", renderer.props)
	}
	// One payment is for one couple: the first paid publish kept the names.
	var kept struct{ NamesKept bool }
	if err := json.Unmarshal(request("GET", wedding+"/guest-rsvp/invitation", "", owner, http.StatusOK).Body.Bytes(), &kept); err != nil || !kept.NamesKept {
		t.Fatalf("names not kept after the paid publish (%v)", err)
	}
	rename := func(groom string) string {
		var revision int
		if err := store.db.QueryRowContext(ctx, `UPDATE wedding_invitations SET content = jsonb_set(content, '{groom,name}', to_jsonb($2::text)),
			revision = revision + 1 WHERE wedding_id = $1 RETURNING revision`, created.ID, groom).Scan(&revision); err != nil {
			t.Fatal(err)
		}
		return strconv.Itoa(revision)
	}
	if body := request("POST", wedding+"/guest-rsvp/invitation/publish", `{"action":"publish","revision":`+rename("Rohan")+`}`, owner, http.StatusConflict).Body.String(); !strings.Contains(body, "fixed once you’ve paid") {
		t.Fatalf("another groom published: %s", body)
	}
	// A save-the-date made from the draft is checked too.
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_invitations SET published = NULL WHERE wedding_id = $1`, created.ID); err != nil {
		t.Fatal(err)
	}
	request("POST", videos, `{"kind":"save-the-date","language":"english"}`, owner, http.StatusConflict)
	// Spelling fixes are fine.
	request("POST", wedding+"/guest-rsvp/invitation/publish", `{"action":"publish","revision":`+rename("Aaruv Sharma")+`}`, owner, http.StatusOK)
	request("POST", videos, `{"kind":"save-the-date","language":"english"}`, owner, http.StatusAccepted)
	request("GET", wedding+"/guests", "", owner, http.StatusPaymentRequired)
	if err := json.Unmarshal(request("GET", wedding, "", owner, http.StatusOK).Body.Bytes(), &view); err != nil || !view.Wedding.Paid {
		t.Fatalf("paid invitation wedding is %+v (%v)", view.Wedding, err)
	}
	// Paid, it follows the wedding date instead of the 60-day draft limit,
	// and another free invitation can be started.
	if err := store.db.QueryRowContext(ctx, `SELECT EXTRACT(EPOCH FROM a.delete_at - w.created_at) / 86400
		FROM family_wedding_access a JOIN weddings w ON w.id = a.wedding_id WHERE a.wedding_id = $1`, created.ID).Scan(&days); err != nil || days < 61 {
		t.Fatalf("paid invitation expires after %.2f days (%v)", days, err)
	}
	request("POST", "/api/workspace/weddings", create, owner, http.StatusCreated)

	// Full planner weddings are unaffected.
	var ownerID string
	if err := store.db.QueryRowContext(ctx, "SELECT id FROM workspace_accounts WHERE identity_subject = $1", prefix+"owner").Scan(&ownerID); err != nil {
		t.Fatal(err)
	}
	store.passMode = ""
	family, err := store.createWedding(ctx, ownerID, "Family wedding", "2027-03-01", "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	if plan, paid, err := store.weddingPlan(ctx, family); err != nil || plan != "family" || !paid {
		t.Fatalf("family wedding plan %q paid %v (%v)", plan, paid, err)
	}
	request("GET", "/api/workspace/weddings/"+family+"/guests", "", owner, http.StatusOK)
	// Household links belong to the full planner. When a refunded Family Pass
	// upgrade turns a wedding back into an invitation-only one, they stop.
	secret := strings.Repeat("u", 43)
	// A link opens only with at least one guest invited to a function on it.
	if _, err := store.db.ExecContext(ctx, `WITH link AS (
			INSERT INTO wedding_rsvp_links (wedding_id, label, token_hash, expires_at)
			VALUES ($1, 'Household', $2, now() + interval '30 days') RETURNING id
		), guest AS (
			INSERT INTO wedding_guests (wedding_id, workbook_id, name) VALUES ($1, 'G-plan', 'Guest') RETURNING id
		), function AS (
			INSERT INTO wedding_functions (wedding_id, name, starts_at) VALUES ($1, 'Reception', '2027-03-01T13:30:00Z') RETURNING id
		)
		INSERT INTO wedding_rsvp_invitations (wedding_id, link_id, guest_id, function_id)
		SELECT $1, link.id, guest.id, function.id FROM link, guest, function`, family, inviteHash(secret)); err != nil {
		t.Fatal(err)
	}
	guest := `{"token":"` + secret + `"}`
	request("POST", "/api/guest-rsvp", guest, nil, http.StatusOK)
	if _, err := store.db.ExecContext(ctx, "UPDATE weddings SET plan = 'invitation' WHERE id = $1", family); err != nil {
		t.Fatal(err)
	}
	request("POST", "/api/guest-rsvp", guest, nil, http.StatusNotFound)
	request("POST", "/api/guest-rsvp", `{"token":"`+secret+`","id":"00000000-0000-4000-8000-000000000001","reply":{"status":"attending","revision":1}}`, nil, http.StatusNotFound)
	if _, err := store.db.ExecContext(ctx, "UPDATE weddings SET plan = 'family' WHERE id = $1", family); err != nil {
		t.Fatal(err)
	}
	request("POST", "/api/guest-rsvp", guest, nil, http.StatusOK)
	if _, err := store.createPlannedWedding(ctx, ownerID, "No draft", "2027-03-01", "Asia/Kolkata", nil, true); !errors.Is(err, errWorkspaceInput) {
		t.Fatalf("invitation wedding without a draft: %v", err)
	}
}
