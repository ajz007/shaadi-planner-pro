package workspace

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"
)

type analyticsTestLogin struct{ testWorkspaceLogin }

func (login analyticsTestLogin) identity(ctx context.Context, code, verifier string) (workspaceIdentity, error) {
	identity, err := login.testWorkspaceLogin.identity(ctx, code, verifier)
	identity.email = code + "@example.test"
	return identity, err
}

func TestAdminAnalyticsAccessAndAccountCounts(t *testing.T) {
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
	const origin = "https://planner.example.test"
	prefix := googleSubjectPrefix + "analytics-test:" + workspaceSecret() + ":"
	app := &workspaceHTTP{store: store, origin: origin, adminEmail: "owner@example.test",
		login: analyticsTestLogin{testWorkspaceLogin{prefix: prefix}}}
	mux := http.NewServeMux()
	app.Register(mux)
	app.RegisterAdmin(mux, nil)
	request := func(path string, cookie *http.Cookie, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, origin+path, nil).WithContext(ctx)
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s: got %d, want %d: %s", path, w.Code, want, w.Body.String())
		}
		return w
	}
	login := func(code string) *http.Cookie {
		t.Helper()
		start := request("/auth/google/start?admin=1", nil, http.StatusSeeOther)
		destination, err := url.Parse(start.Header().Get("Location"))
		if err != nil {
			t.Fatal(err)
		}
		callback := request("/auth/google/callback?code="+code+"&state="+destination.Query().Get("state"),
			start.Result().Cookies()[0], http.StatusSeeOther)
		if callback.Header().Get("Location") != "/admin" {
			t.Fatal("Google callback did not return to admin")
		}
		for _, cookie := range callback.Result().Cookies() {
			if cookie.Name == workspaceSessionCookie {
				return cookie
			}
		}
		t.Fatal("Google callback did not set a session")
		return nil
	}
	now := time.Now()
	before, err := store.analytics(ctx, nil, now, 7)
	if err != nil {
		t.Fatal(err)
	}
	if redirect := request("/admin", nil, http.StatusSeeOther).Header().Get("Location"); redirect != "/auth/google/start?admin=1" {
		t.Fatalf("unexpected sign-in redirect %q", redirect)
	}
	if _, err := store.db.ExecContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name, created_at)
		VALUES ($1, 'Returning user', NULL), ($2, 'Legacy co-organizer', NULL)`, prefix+"returning", prefix+"legacy"); err != nil {
		t.Fatal(err)
	}
	var weddings []string
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, wedding := range weddings {
			if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
				t.Error(err)
			}
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
	}()
	denied := request("/admin", login("returning"), http.StatusForbidden)
	if strings.Contains(denied.Body.String(), "Successful sign-ins") || strings.Contains(denied.Body.String(), "returning@example.test") {
		t.Fatal("analytics exposed to a non-admin")
	}
	login("owner")
	owner := login("owner")
	var ownerID string
	if err := store.db.QueryRowContext(ctx, "SELECT id FROM workspace_accounts WHERE identity_subject = $1", prefix+"owner").Scan(&ownerID); err != nil {
		t.Fatal(err)
	}
	for _, membership := range []struct{ subject, role, plan string }{{"legacy", "co-organizer", "family"}, {"returning", "family", "invitation"}} {
		wedding, err := store.createWedding(ctx, ownerID, "Analytics wedding", "2027-12-01", "Asia/Kolkata")
		if err != nil {
			t.Fatal(err)
		}
		weddings = append(weddings, wedding)
		if _, err := store.db.ExecContext(ctx, "UPDATE weddings SET plan = $2 WHERE id = $1", wedding, membership.plan); err != nil {
			t.Fatal(err)
		}
		if _, err := store.db.ExecContext(ctx, `WITH person AS (
			INSERT INTO wedding_people (wedding_id, name) VALUES ($1, 'Invitee') RETURNING id
		) INSERT INTO wedding_memberships (wedding_id, account_id, person_id, role)
		SELECT $1, a.id, p.id, $3 FROM person p CROSS JOIN workspace_accounts a WHERE a.identity_subject = $2`,
			wedding, prefix+membership.subject, membership.role); err != nil {
			t.Fatal(err)
		}
	}
	page := request("/admin/activity?days=7", owner, http.StatusOK)
	if page.Header().Get("Cache-Control") != "private, no-store" ||
		!strings.Contains(page.Body.String(), "Daily activity") {
		t.Fatal("dashboard content or private cache header missing")
	}
	// Columns: joined, last sign-in, sign-ins, days active, planner weddings, invitations.
	date := `<td class="text">\d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2}</td>`
	rows := []*regexp.Regexp{
		// Created today and signed in twice.
		regexp.MustCompile(`<td class="text"><!--email_off-->owner@example.test<!--/email_off--></td>` + date + date + `<td>2</td><td>1</td><td>1</td><td>1</td>`),
		// Created before tracking, so no join date, then signed in once.
		regexp.MustCompile(`<td class="text"><!--email_off-->returning@example.test<!--/email_off--></td><td class="text">–</td>` + date + `<td>1</td><td>1</td><td>0</td><td>0</td>`),
		regexp.MustCompile(`Legacy co-organizer</th><td class="text"><span class="note">pending next sign-in</span></td><td class="text">–</td><td class="text">–</td><td>0</td><td>0</td><td>1</td><td>0</td>`),
	}
	body := request("/admin/accounts", owner, http.StatusOK).Body.String()
	for _, row := range rows {
		if len(row.FindAllStringIndex(body, -1)) != 1 {
			t.Errorf("expected one account row matching %q", row)
		}
	}
	// Newest accounts first; accounts without a creation date come last.
	if strings.Index(body, "owner@example.test") > strings.Index(body, "returning@example.test") {
		t.Error("accounts are not listed newest first")
	}
	if !strings.Contains(page.Body.String(), "Today so far") {
		t.Error("today's summary is missing")
	}
	report, err := store.analytics(ctx, nil, now, 7)
	if err != nil {
		t.Fatal(err)
	}
	if newAccounts, signins := report.Total.NewAccounts-before.Total.NewAccounts, report.Total.Signins-before.Total.Signins; newAccounts != 1 || signins != 3 {
		t.Fatalf("got %d new accounts and %d sign-ins, want 1 and 3", newAccounts, signins)
	}
	// Today, two of these accounts signed in; only the one created earlier is returning.
	if active, returning := report.Today.Active-before.Today.Active, report.Today.Returning-before.Today.Returning; active != 2 || returning != 1 {
		t.Fatalf("got %d active and %d returning accounts today, want 2 and 1", active, returning)
	}
	app.adminEmail = "changed@example.test"
	request("/admin", owner, http.StatusForbidden)
	app.adminEmail = ""
	request("/admin", owner, http.StatusNotFound)
}

func TestAdminAnalyticsAgencies(t *testing.T) {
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
	const origin = "https://planner.example.test"
	mark := strings.ToLower(workspaceSecret()[:10])
	mark = strings.NewReplacer("-", "x", "_", "x").Replace(mark)
	prefix := googleSubjectPrefix + "admin-agencies:" + mark + ":"
	app := &workspaceHTTP{store: store, origin: origin, adminEmail: mark + "-admin@example.test", professionalPilot: true, professionalOnboarding: true,
		professionalCreditMode: "live", login: analyticsTestLogin{testWorkspaceLogin{prefix: prefix}}}
	mux := http.NewServeMux()
	app.Register(mux)
	app.RegisterAdmin(mux, nil)
	id := func(query string, args ...any) string {
		t.Helper()
		var value string
		if err := store.db.QueryRowContext(ctx, query, args...).Scan(&value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := store.db.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	account := func(name string) (string, *http.Cookie) {
		email, token := mark+"-"+name+"@example.test", workspaceSecret()
		account := id("INSERT INTO workspace_accounts (identity_subject, display_name, google_email, created_at) VALUES ($1, $2, $3, now()) RETURNING id", prefix+name, name, email)
		var admin *string
		if email == app.adminEmail {
			admin = &email
		}
		exec("INSERT INTO workspace_sessions (token_hash, account_id, expires_at, admin_email) VALUES ($1, $2, now() + interval '1 hour', $3)", inviteHash(token), account, admin)
		return account, &http.Cookie{Name: workspaceSessionCookie, Value: token}
	}
	get := func(path string, cookie *http.Cookie, want int) string {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, origin+path, nil).WithContext(ctx)
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s: got %d, want %d: %s", path, w.Code, want, w.Body)
		}
		return w.Body.String()
	}
	_, admin := account("admin")
	planner, plannerCookie := account("planner")
	quiet, _ := account("quiet")
	staff, staffCookie := account("staff")
	waiting, _ := account("waiting")
	before, err := store.adminAgencies(ctx, time.Now(), app.adminEmail, "live")
	if err != nil {
		t.Fatal(err)
	}
	was, err := store.adminOverview(ctx, time.Now(), before, func(string) bool { return false })
	if err != nil {
		t.Fatal(err)
	}
	var weddings []string
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, wedding := range weddings {
			store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding)
		}
		for _, query := range []string{
			"DELETE FROM professional_wedding_credits WHERE grant_id IN (SELECT id FROM professional_credit_grants WHERE source LIKE '%' || $1 || '%')",
			"DELETE FROM professional_credit_grants WHERE source LIKE '%' || $1 || '%'",
			"DELETE FROM professional_organizations WHERE owner_account_id IN (SELECT id FROM workspace_accounts WHERE identity_subject LIKE '%' || $1 || '%')",
			"DELETE FROM workspace_accounts WHERE identity_subject LIKE '%' || $1 || '%'"} {
			if _, err := store.db.ExecContext(cleanup, query, mark); err != nil {
				t.Error(err)
			}
		}
	}()
	exec("INSERT INTO professional_pilot_requests (account_id, business_name, wedding_volume, phone) VALUES ($1, 'Quiet', '1-5', '098765 43210'), ($2, 'Waiting', '1-5', '')", quiet, waiting)
	busyOrg := id("INSERT INTO professional_organizations (owner_account_id, name, phone) VALUES ($1, $2, '+91 91234 56789') RETURNING id", planner, "Busy <b>"+mark)
	quietOrg := id("INSERT INTO professional_organizations (owner_account_id, name, created_at) VALUES ($1, $2, now() - interval '30 days') RETURNING id", quiet, "Quiet "+mark)
	exec("INSERT INTO professional_organization_staff (organization_id, account_id) VALUES ($1, $2)", busyOrg, staff)
	grant := id("INSERT INTO professional_credit_grants (organization_id, mode, source, kind, quantity) VALUES ($1, 'live', $2, 'complimentary', 2) RETURNING id", busyOrg, "admin-test-"+mark)
	exec("INSERT INTO professional_wedding_credits (grant_id, consumed_at) VALUES ($1, NULL), ($1, now())", grant)
	for i, date := range []string{time.Now().AddDate(0, 2, 0).Format(time.DateOnly), time.Now().AddDate(0, 0, -5).Format(time.DateOnly), time.Now().AddDate(0, 0, -120).Format(time.DateOnly)} {
		wedding, err := createWorkspaceWedding(ctx, store.db, planner, "Secret couple "+mark, date, "Asia/Kolkata")
		if err != nil {
			t.Fatal(err)
		}
		weddings = append(weddings, wedding)
		exec("INSERT INTO professional_organization_weddings (organization_id, wedding_id, creation_key) VALUES ($1, $2, gen_random_uuid())", busyOrg, wedding)
		// The last one is long past, so its access has ended and it isn't counted.
		exec("INSERT INTO family_passes (account_id, mode, source, wedding_id, consumed_at) VALUES ($1, 'live', $2, $3, now())", planner, "admin-test-"+mark+wedding, wedding)
		if i != 1 {
			exec("INSERT INTO wedding_guests (wedding_id, workbook_id, name) VALUES ($1, 'A', 'Secret guest'), ($1, 'B', 'Secret guest')", wedding)
		}
	}
	defer store.db.ExecContext(context.Background(), "DELETE FROM family_passes WHERE source LIKE $1", "admin-test-"+mark+"%")

	pages := []string{"/admin", "/admin/agencies", "/admin/agencies/" + busyOrg, "/admin/requests", "/admin/activity", "/admin/accounts"}
	for _, page := range pages {
		if body := get(page, admin, 200); strings.Contains(body, "Secret") || strings.Contains(body, "ZgotmplZ") {
			t.Errorf("%s shows a client's details or a broken link", page)
		}
		get(page, nil, 303)
		for _, other := range []*http.Cookie{plannerCookie, staffCookie} {
			if body := get(page, other, 403); strings.Contains(body, mark) {
				t.Errorf("%s is readable by a planner", page)
			}
		}
	}
	// The app shows its Admin link only when the session says so.
	if !strings.Contains(get("/api/workspace/session", admin, 200), `"admin":true`) ||
		strings.Contains(get("/api/workspace/session", plannerCookie, 200), `"admin":`) || strings.Contains(get("/api/workspace/session", nil, 200), `"admin":`) {
		t.Error("only the admin may be told about the admin pages")
	}
	get("/admin/agencies/"+waiting, admin, 404)
	get("/admin/agencies/none", admin, 404)

	agencies, err := store.adminAgencies(ctx, time.Now(), app.adminEmail, "live")
	if err != nil {
		t.Fatal(err)
	}
	find := func(id string) adminAgency {
		for _, agency := range agencies {
			if agency.ID == id {
				return agency
			}
		}
		t.Fatal("agency missing")
		return adminAgency{}
	}
	if busy := find(busyOrg); busy.Weddings != 2 || busy.Upcoming != 1 || busy.NewWeddings != 2 || busy.Guests != 2 || busy.Staff != 1 ||
		busy.CreditsLeft != 1 || busy.Stage() != "Planning" || busy.Quiet() != "" || busy.Email != mark+"-planner@example.test" {
		t.Errorf("unexpected totals %+v", busy)
	}
	// Without a number of its own, an agency shows the one from the owner's request.
	if quiet := find(quietOrg); quiet.Phone != "098765 43210" || quiet.Stage() != "No wedding yet" || quiet.Quiet() != "Quiet for 30 days" {
		t.Errorf("unexpected quiet agency %+v", quiet)
	}
	now, err := store.adminOverview(ctx, time.Now(), agencies, func(string) bool { return false })
	if err != nil {
		t.Fatal(err)
	}
	if now.Agencies-was.Agencies != 2 || now.Users-was.Users != 3 || now.Weddings-was.Weddings != 2 || now.Guests-was.Guests != 2 ||
		now.Waiting-was.Waiting != 1 || now.Quiet-was.Quiet != 1 || now.FamilyWeddings != was.FamilyWeddings {
		t.Errorf("overview went from %+v to %+v", was, now)
	}
	for query, want := range map[string]string{"q=" + mark + "-quiet": quietOrg, "q=" + mark + "&show=no-wedding": quietOrg, "q=" + mark + "&show=quiet": quietOrg,
		"q=busy+%3Cb%3E" + mark: busyOrg} {
		values, _ := url.ParseQuery(query)
		if list := filterAdminAgencies(agencies, values); len(list.Agencies) != 1 || list.Agencies[0].ID != want {
			t.Errorf("%s found %d agencies", query, len(list.Agencies))
		}
	}
	list := get("/admin/agencies?sort=guests&show=unknown", admin, 200)
	for _, text := range []string{"Busy &lt;b&gt;" + mark, `<a href="tel:09876543210">098765 43210</a> · <a href="https://wa.me/919876543210"`,
		`<a href="tel:+919123456789">`, `href="mailto:` + mark + `-planner@example.test"`} {
		if !strings.Contains(list, text) {
			t.Errorf("agency list is missing %q", text)
		}
	}
}
