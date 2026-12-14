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
	page := request("/admin?days=7", owner, http.StatusOK)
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
	body := page.Body.String()
	for _, row := range rows {
		if len(row.FindAllStringIndex(body, -1)) != 1 {
			t.Errorf("expected one account row matching %q", row)
		}
	}
	// Newest accounts first; accounts without a creation date come last.
	if strings.Index(body, "owner@example.test") > strings.Index(body, "returning@example.test") {
		t.Error("accounts are not listed newest first")
	}
	if !strings.Contains(body, "Today so far") {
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
