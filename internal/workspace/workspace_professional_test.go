package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestProfessionalEmailValidation(t *testing.T) {
	for raw, want := range map[string]string{
		"  USER@Example.com ":              "user@example.com",
		"Display Name <user@example.com>":  "",
		"one@example.com, two@example.com": "",
		"not-an-email":                     "",
		"":                                 "",
	} {
		if got := professionalEmail(raw); got != want {
			t.Errorf("professionalEmail(%q) = %q, want %q", raw, got, want)
		}
	}
}

// The dedicated CI job migrates a disposable database using the reviewed
// pre-professional main revision (version 44). Seed existing wedding and preview data
// before migrating, then exercise both old and new routes.
func TestProfessionalWorkspacePilot(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_PROFESSIONAL_UPGRADE_DATABASE_URL to a dedicated version 44 test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var version int
	if err := db.QueryRowContext(ctx, "SELECT max(version) FROM workspace_migrations").Scan(&version); err != nil || version != 44 {
		t.Fatalf("expected the version 44 baseline, got %d: %v", version, err)
	}

	legacy := &workspaceStore{db: db}
	const origin = "https://planner.example.test"
	prefix := googleSubjectPrefix + "professional-test-" + workspaceSecret()[:8] + "-"
	type testUser struct {
		id, email string
		cookie    *http.Cookie
	}
	newUser := func(name string) testUser {
		t.Helper()
		id, err := legacy.syncAccount(ctx, prefix+name, name)
		id = requireWorkspaceID(t, id, err)
		email := strings.ToLower(name) + "-" + strings.ToLower(prefix[len(googleSubjectPrefix):]) + "@example.test"
		token := workspaceSecret()
		if _, err := db.ExecContext(ctx, "UPDATE workspace_accounts SET google_email = $1 WHERE id = $2", email, id); err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, "INSERT INTO workspace_sessions (token_hash, account_id, expires_at) VALUES ($1, $2, $3)",
			inviteHash(token), id, time.Now().Add(time.Hour)); err != nil {
			t.Fatal(err)
		}
		return testUser{id, email, &http.Cookie{Name: workspaceSessionCookie, Value: token}}
	}
	owner, staff, outsider := newUser("owner"), newUser("staff"), newUser("outsider")
	date := time.Now().AddDate(0, 2, 0).Format("2006-01-02")
	personalWedding, err := legacy.createPlannedWedding(ctx, owner.id, "Family wedding", date, "Asia/Kolkata",
		&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30", Template: "royal-scroll"}, false)
	personalWedding = requireWorkspaceID(t, personalWedding, err)
	staffWedding, err := createWorkspaceWedding(ctx, db, staff.id, "Staff personal wedding", date, "Asia/Kolkata")
	staffWedding = requireWorkspaceID(t, staffWedding, err)

	request := func(mux *http.ServeMux, method, path, body, from string, cookie *http.Cookie, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, origin+path, strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Origin", from)
		req.Header.Set("Content-Type", "application/json")
		if cookie != nil {
			req.AddCookie(cookie)
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Fatalf("%s %s: status %d, want %d: %s", method, path, rec.Code, want, rec.Body)
		}
		return rec
	}
	decode := func(rec *httptest.ResponseRecorder, target any) {
		t.Helper()
		if err := json.Unmarshal(rec.Body.Bytes(), target); err != nil {
			t.Fatalf("invalid JSON: %v: %s", err, rec.Body)
		}
	}
	// Feature off: session response and legacy wedding access have no pilot
	// field or endpoint, even when the user is already signed in.
	disabled := http.NewServeMux()
	(&workspaceHTTP{store: legacy, origin: origin}).Register(disabled)
	original := request(disabled, "GET", "/api/workspace/weddings", "", "", owner.cookie, 200).Body.String()
	staffOriginal := request(disabled, "GET", "/api/workspace/weddings", "", "", staff.cookie, 200).Body.String()
	sessionBefore := request(disabled, "GET", "/api/workspace/session", "", "", owner.cookie, 200).Body.String()
	if strings.Contains(sessionBefore, "professionalPilot") {
		t.Fatal("feature off changed session response")
	}
	request(disabled, "GET", "/api/workspace/professional", "", "", owner.cookie, 404)

	// Create a real pre-upgrade family preview through the existing version-44 route.
	var preview invitationPreviewLink
	previewRoute := "/api/workspace/weddings/" + personalWedding + "/guest-rsvp/invitation/preview-link"
	decode(request(disabled, "POST", previewRoute, `{"enabled":true}`, origin, owner.cookie, 200), &preview)
	slug := strings.TrimPrefix(preview.URL, origin+"/p/")
	if slug == "" || slug == preview.URL || preview.ExpiresAt == nil {
		t.Fatalf("missing pre-upgrade preview link: %+v", preview)
	}
	publicPreviewRoute := "/api/invitation-preview/" + slug
	previewBefore := request(disabled, "GET", publicPreviewRoute, "", "", nil, 200).Body.String()
	var storedExpiry time.Time
	if err := db.QueryRowContext(ctx, "SELECT preview_expires_at FROM wedding_invitations WHERE wedding_id=$1", personalWedding).Scan(&storedExpiry); err != nil {
		t.Fatal(err)
	}

	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	if err := db.QueryRowContext(ctx, "SELECT max(version) FROM workspace_migrations").Scan(&version); err != nil || version < 47 {
		t.Fatalf("expected migration 47 or later, got %d: %v", version, err)
	}
	// The migration is replay-safe on startup.
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 8*time.Second)
		defer stop()
		for _, statement := range []struct {
			query string
			args  []any
		}{
			{"DELETE FROM professional_organizations WHERE owner_account_id = $1", []any{owner.id}},
			{"DELETE FROM weddings WHERE id = $1 OR id = $2", []any{personalWedding, staffWedding}},
			{"DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", []any{prefix + "%"}},
		} {
			if _, err := db.ExecContext(cleanup, statement.query, statement.args...); err != nil {
				t.Error(err)
			}
		}
	}()

	// No legacy response changes after migration with the flag still off.
	postUpgradeDisabled := http.NewServeMux()
	(&workspaceHTTP{store: store, origin: origin}).Register(postUpgradeDisabled)
	if got := request(postUpgradeDisabled, "GET", "/api/workspace/weddings", "", "", owner.cookie, 200).Body.String(); got != original {
		t.Fatal("migration changed existing wedding list")
	}
	if got := request(postUpgradeDisabled, "GET", "/api/workspace/session", "", "", owner.cookie, 200).Body.String(); got != sessionBefore {
		t.Fatal("migration changed existing session response")
	}
	if got := request(postUpgradeDisabled, "GET", publicPreviewRoute, "", "", nil, 200).Body.String(); got != previewBefore {
		t.Fatal("migration changed existing invitation preview")
	}
	var expiryAfter time.Time
	var slugAfter string
	if err := db.QueryRowContext(ctx, "SELECT preview_slug, preview_expires_at FROM wedding_invitations WHERE wedding_id=$1", personalWedding).Scan(&slugAfter, &expiryAfter); err != nil || slugAfter != slug || !expiryAfter.Equal(storedExpiry) {
		t.Fatalf("migration changed preview slug or expiry: %s %v %v", slugAfter, expiryAfter, err)
	}

	app := &workspaceHTTP{store: store, origin: origin, professionalPilot: true, professionalCreators: " " + strings.ToUpper(owner.email) + " "}
	mux := http.NewServeMux()
	app.Register(mux)
	if got := request(mux, "GET", publicPreviewRoute, "", "", nil, 200).Body.String(); got != previewBefore {
		t.Fatal("enabling professional workspace changed existing invitation preview")
	}
	const root = "/api/workspace/professional"
	get := func(path string, user testUser, status int) *httptest.ResponseRecorder {
		t.Helper()
		return request(mux, "GET", path, "", "", user.cookie, status)
	}
	post := func(path, body string, user testUser, status int) *httptest.ResponseRecorder {
		t.Helper()
		return request(mux, "POST", path, body, origin, user.cookie, status)
	}
	request(mux, "GET", root, "", "", nil, 401)
	request(mux, "POST", root+"/organizations", `{"name":"Other origin"}`, "https://elsewhere.example", owner.cookie, 403)
	request(mux, "GET", root, "", "", owner.cookie, 200)
	var home professionalHome
	decode(get(root, owner, 200), &home)
	if !home.CanCreate || len(home.Organizations) != 0 {
		t.Fatalf("unexpected initial home: %+v", home)
	}
	decode(get(root, outsider, 200), &home)
	if home.CanCreate || len(home.Organizations) != 0 || len(home.Invitations) != 0 {
		t.Fatal("unapproved account has professional creation or other account data")
	}
	post(root+"/organizations", `{"name":"Unapproved"}`, outsider, 403)
	post(root+"/organizations", `{"name":" "}`, owner, 422)
	post(root+"/organizations", `{"name":"Bad","ownerAccountId":"`+outsider.id+`"}`, owner, 400)
	var org professionalOrganization
	decode(post(root+"/organizations", `{"name":" Dream Weddings "}`, owner, 200), &org)
	if org.ID == "" || org.Name != "Dream Weddings" || org.Role != "owner" {
		t.Fatalf("invalid organization: %+v", org)
	}
	var retry professionalOrganization
	decode(post(root+"/organizations", `{"name":"dream weddings"}`, owner, 200), &retry)
	if retry.ID != org.ID {
		t.Fatal("repeated create opened a second organization")
	}
	path := root + "/organizations/" + org.ID
	// Create a second organization for isolation within the owner's portfolio.
	var second professionalOrganization
	decode(post(root+"/organizations", `{"name":"Second agency"}`, owner, 200), &second)
	secondPath := root + "/organizations/" + second.ID
	get(path, outsider, 404)
	post(path+"/invitations", `{"email":"`+staff.email+`"}`, outsider, 404)
	post(path+"/invitations", `{"email":"not-an-email"}`, owner, 422)
	post(path+"/invitations", `{"email":"`+owner.email+`"}`, owner, 409)
	makeInvite := func(user testUser) string {
		t.Helper()
		var invite map[string]string
		decode(post(path+"/invitations", `{"email":"`+strings.ToUpper(user.email)+`"}`, owner, 200), &invite)
		if invite["id"] == "" {
			t.Fatal("missing invite ID")
		}
		return invite["id"]
	}
	invite := makeInvite(staff)
	if makeInvite(staff) != invite {
		t.Fatal("repeat invite was not idempotent")
	}
	decode(get(root, staff, 200), &home)
	if len(home.Organizations) != 0 || len(home.Invitations) != 1 || home.Invitations[0].ID != invite || home.Invitations[0].Email != "" {
		t.Fatalf("unexpected staff invitation list: %+v", home)
	}
	decode(get(root, outsider, 200), &home)
	if len(home.Invitations) != 0 {
		t.Fatal("outsider can see another account's invite")
	}
	post(root+"/invitations/"+invite+"/accept", "{}", outsider, 404)
	post(secondPath+"/invitations/"+invite+"/revoke", "{}", owner, 404)
	post(root+"/invitations/"+invite+"/accept", "{}", staff, 200)
	post(root+"/invitations/"+invite+"/accept", "{}", staff, 404)
	post(path+"/invitations", `{"email":"`+staff.email+`"}`, owner, 409)
	var detail professionalDetail
	decode(get(path, staff, 200), &detail)
	if detail.Organization.Role != "staff" || len(detail.Staff) != 0 || len(detail.Invitations) != 0 {
		t.Fatalf("staff gained owner-only data: %+v", detail)
	}
	decode(get(path, owner, 200), &detail)
	if detail.Organization.Role != "owner" || len(detail.Staff) != 1 || detail.Staff[0].AccountID != staff.id {
		t.Fatalf("unexpected owner roster: %+v", detail)
	}
	get(secondPath, staff, 404)
	post(path+"/invitations", `{"email":"`+outsider.email+`"}`, staff, 404)
	post(path+"/staff/"+staff.id+"/remove", "{}", staff, 404)
	post(path+"/staff/"+owner.id+"/remove", "{}", owner, 404)
	post(root+"/organizations", `{"name":"Staff agency"}`, staff, 403)
	// Joining a professional team does not grant either user the other's
	// family wedding or change existing wedding list/payment behavior.
	get("/api/workspace/weddings/"+personalWedding, staff, 404)
	get("/api/workspace/weddings/"+staffWedding, owner, 404)
	if got := get("/api/workspace/weddings", owner, 200).Body.String(); got != original {
		t.Fatal("professional actions changed owner wedding list")
	}
	if got := get("/api/workspace/weddings", staff, 200).Body.String(); got != staffOriginal {
		t.Fatal("professional actions changed staff wedding list")
	}
	post(path+"/staff/"+staff.id+"/remove", "{}", owner, 204)
	get(path, staff, 404)
	decode(get(root, staff, 200), &home)
	if len(home.Organizations) != 0 {
		t.Fatal("removed staff retained professional access")
	}
	// Reinvite, withdraw, expire, and reinvite again. Expired and revoked
	// invitations cannot be accepted; existing family access is unaffected.
	invite = makeInvite(staff)
	post(path+"/invitations/"+invite+"/revoke", "{}", owner, 204)
	post(root+"/invitations/"+invite+"/accept", "{}", staff, 404)
	invite = makeInvite(staff)
	if _, err := db.ExecContext(ctx, "UPDATE professional_organization_invites SET expires_at = now() - interval '1 second' WHERE id = $1", invite); err != nil {
		t.Fatal(err)
	}
	post(root+"/invitations/"+invite+"/accept", "{}", staff, 404)
	decode(get(root, staff, 200), &home)
	if len(home.Invitations) != 0 {
		t.Fatal("expired invitation remained visible")
	}
	// The owner still sees it, to renew or withdraw.
	var ownerDetail professionalDetail
	decode(get(path, owner, 200), &ownerDetail)
	if !slices.ContainsFunc(ownerDetail.Invitations, func(item professionalInvite) bool {
		return item.ID == invite && item.ExpiresAt.Before(time.Now())
	}) {
		t.Fatalf("owner lost sight of an expired invitation: %+v", ownerDetail.Invitations)
	}
	invite = makeInvite(staff)
	post(root+"/invitations/"+invite+"/accept", "{}", staff, 200)
	if got := get("/api/workspace/weddings", staff, 200).Body.String(); got != staffOriginal {
		t.Fatal("professionally rejoining changed existing wedding access")
	}

	// Phone numbers are optional: everything above was saved without one.
	const number, changed = "+91 98765 43210", "+91 91234 56789"
	phones := func(user testUser) professionalDetail {
		t.Helper()
		var d professionalDetail
		decode(get(path, user, 200), &d)
		return d
	}
	if d := phones(owner); d.Organization.Phone != "" || d.Staff[0].Phone != "" {
		t.Fatalf("a number appeared by itself: %+v", d)
	}
	post(path+"/phone", `{"phone":" `+number+` "}`, owner, 204)
	post(path+"/phone", `{"phone":"`+strings.Repeat("9", 41)+`"}`, owner, 422)
	post(path+"/phone", `{"phone":"1"}`, staff, 404)
	post(path+"/phone", `{"phone":"1"}`, outsider, 404)
	post(path+"/staff/"+staff.id+"/phone", `{"phone":"`+number+`"}`, owner, 204)
	post(path+"/staff/"+staff.id+"/phone", `{"phone":"1"}`, staff, 404)
	post(path+"/staff/"+outsider.id+"/phone", `{"phone":"1"}`, owner, 404)
	post(secondPath+"/staff/"+staff.id+"/phone", `{"phone":"1"}`, owner, 404)
	if d := phones(owner); d.Organization.Phone != number || d.Staff[0].Phone != number {
		t.Fatalf("numbers were not saved: %+v", d)
	}
	// Staff can call the agency, and still don't get the team list.
	if d := phones(staff); d.Organization.Phone != number || len(d.Staff) != 0 {
		t.Fatalf("unexpected numbers for staff: %+v", d)
	}
	post(path+"/staff/"+staff.id+"/phone", `{"phone":""}`, owner, 204)
	if d := phones(owner); d.Staff[0].Phone != "" {
		t.Fatal("a number could not be removed")
	}
	// A number given with an invitation survives a renewal and joins with the person.
	post(path+"/staff/"+staff.id+"/remove", "{}", owner, 204)
	post(path+"/invitations", `{"email":"`+staff.email+`","phone":"`+strings.Repeat("9", 41)+`"}`, owner, 422)
	post(path+"/invitations", `{"email":"`+staff.email+`","phone":"`+changed+`"}`, owner, 200)
	invite = makeInvite(staff)
	if d := phones(owner); len(d.Invitations) != 1 || d.Invitations[0].Phone != changed {
		t.Fatalf("renewing lost the number: %+v", d.Invitations)
	}
	post(root+"/invitations/"+invite+"/accept", "{}", staff, 200)
	if d := phones(owner); d.Staff[0].Phone != changed {
		t.Fatal("joining lost the number")
	}
}
