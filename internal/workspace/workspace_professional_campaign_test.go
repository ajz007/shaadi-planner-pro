package workspace

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestProfessionalCampaignUpgrade(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_CAMPAIGN_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("requires disposable v51 database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	id := func(query string, args ...any) string {
		t.Helper()
		var v string
		if err := db.QueryRowContext(ctx, query, args...).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	count := func(query string, args ...any) int {
		t.Helper()
		var v int
		if err := db.QueryRowContext(ctx, query, args...).Scan(&v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	if id("SELECT current_database()") != "shaadi_professional_campaign" || count("SELECT max(version) FROM workspace_migrations") != 51 {
		t.Fatal("expected disposable v51 database")
	}
	type user struct {
		id, email string
		cookie    *http.Cookie
	}
	newUser := func(name string, verified bool) user {
		subject := "local-test:" + name
		if verified {
			subject = googleSubjectPrefix + "campaign-" + name
		}
		email := name + "@example.test"
		account := id("INSERT INTO workspace_accounts(identity_subject,display_name,google_email) VALUES ($1,$2,$3) RETURNING id", subject, name, email)
		token := workspaceSecret()
		exec("INSERT INTO workspace_sessions (token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')", inviteHash(token), account)
		return user{account, email, &http.Cookie{Name: workspaceSessionCookie, Value: token}}
	}
	old := newUser("prior", true)
	exec("INSERT INTO professional_home_visit_days (account_id,day) VALUES ($1,(now() AT TIME ZONE 'Asia/Kolkata')::date-1)", old.id)
	exec("INSERT INTO professional_pilot_requests(account_id,business_name,wedding_volume) VALUES ($1,'Existing agency','6-15')", old.id)
	before := id("SELECT (to_jsonb(p)-'phone')::text FROM professional_pilot_requests p WHERE account_id=$1", old.id)
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	if count("SELECT max(version) FROM workspace_migrations") != 71 {
		t.Fatal("expected v55")
	}
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if count("SELECT count(*) FROM professional_pilot_requests WHERE phone<>''") != 0 {
		t.Fatal("an earlier request has a phone number")
	}
	if count("SELECT count(*) FROM professional_home_visit_days WHERE account_id=$1", old.id) != 1 || id("SELECT (to_jsonb(p)-'phone')::text FROM professional_pilot_requests p WHERE account_id=$1", old.id) != before {
		t.Fatal("migration rewrote existing data")
	}
	const origin = "https://planner.example.test"
	const root = "/api/workspace/professional"
	app := &workspaceHTTP{store: store, origin: origin, professionalPilot: true, professionalOnboarding: true}
	mux := http.NewServeMux()
	app.Register(mux)
	off := http.NewServeMux()
	(&workspaceHTTP{store: store, origin: origin, professionalPilot: true}).Register(off)
	call := func(handler *http.ServeMux, method, path, body, from string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, origin+path, strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("Origin", from)
		r.Header.Set("Content-Type", "application/json")
		if who.cookie != nil {
			r.AddCookie(who.cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s got %d want %d: %s", method, path, w.Code, want, w.Body)
		}
		return w
	}
	visit := func(who user) { call(mux, "GET", root, "", "", who, 200) }
	campaign := func(who user, body string, want int) { call(mux, "POST", root+"/campaign", body, origin, who, want) }
	payload := `{"source":"google","medium":"cpc","campaign":"planner-pilot"}`
	noRequest, pending, approved, orgOnly, projectOnly, activated, staff, local := newUser("no-request", true), newUser("pending", true), newUser("approved", true), newUser("org-only", true), newUser("project-only", true), newUser("activated", true), newUser("staff", true), newUser("local", false)
	call(off, "POST", root+"/campaign", payload, origin, noRequest, 404)
	call(mux, "POST", root+"/campaign", payload, origin, user{}, 401)
	call(mux, "POST", root+"/campaign", payload, "https://other.example.test", noRequest, 403)
	campaign(noRequest, payload, 204)
	if count("SELECT count(*) FROM professional_campaign_attribution") != 0 {
		t.Fatal("attribution without home visit")
	}
	visit(local)
	campaign(local, payload, 204)
	visit(old)
	campaign(old, payload, 204)
	if count("SELECT count(*) FROM professional_campaign_attribution") != 0 {
		t.Fatal("local or returning account attributed")
	}
	app.professionalCreators = strings.Join([]string{approved.email, orgOnly.email, projectOnly.email, activated.email}, ",")
	for _, who := range []user{noRequest, pending, approved, orgOnly, projectOnly, activated, staff} {
		visit(who)
		campaign(who, payload, 204)
	}
	campaign(noRequest, `{"source":"other","medium":"organic","campaign":"new"}`, 204)
	campaign(noRequest, `{"source":"email@example.test"}`, 422)
	campaign(noRequest, `{"source":"valid","campaign":"https://example.test"}`, 422)
	if count("SELECT count(*) FROM professional_campaign_attribution") != 7 || id("SELECT source FROM professional_campaign_attribution WHERE account_id=$1", noRequest.id) != "google" {
		t.Fatal("bad campaign deduplication")
	}
	exec("INSERT INTO professional_pilot_requests (account_id,business_name,wedding_volume) VALUES ($1,'New agency','1-5')", pending.id)
	addOrg := func(who user) string {
		return id("INSERT INTO professional_organizations(owner_account_id,name) VALUES ($1,$2) RETURNING id", who.id, who.email)
	}
	org := addOrg(orgOnly)
	projectOrg := addOrg(projectOnly)
	activeOrg := addOrg(activated)
	exec("INSERT INTO professional_organization_staff (organization_id,account_id) VALUES ($1,$2)", org, staff.id)
	date := time.Now().AddDate(0, 1, 0).Format(time.DateOnly)
	addProject := func(owner user, organization string) string {
		wedding, err := createWorkspaceWedding(ctx, db, owner.id, "Sample wedding", date, "Asia/Kolkata")
		if err != nil {
			t.Fatal(err)
		}
		exec("INSERT INTO professional_organization_weddings (organization_id,wedding_id,creation_key) VALUES ($1,$2,gen_random_uuid())", organization, wedding)
		return wedding
	}
	addProject(projectOnly, projectOrg)
	first := addProject(activated, activeOrg)
	addProject(activated, activeOrg)
	if count("SELECT count(*) FROM professional_organization_weddings WHERE organization_id=$1", activeOrg) != 2 {
		t.Fatal("expected two projects")
	}
	exec("INSERT INTO wedding_guests(wedding_id,workbook_id,name) VALUES ($1,'guest-1','Fixture guest')", first)
	// Verify invitation expiry is visible only to the authorized invitee/owner.
	call(mux, "POST", root+"/organizations/"+org+"/invitations", fmt.Sprintf(`{"email":%q}`, noRequest.email), origin, orgOnly, 200)
	if !strings.Contains(call(mux, "GET", root, "", "", noRequest, 200).Body.String(), "expiresAt") {
		t.Fatal("invitee missing expiry")
	}
	if !strings.Contains(call(mux, "GET", root+"/organizations/"+org, "", "", orgOnly, 200).Body.String(), "expiresAt") {
		t.Fatal("owner missing expiry")
	}
	call(mux, "GET", root+"/organizations/"+org, "", "", noRequest, 404)
	y, m, d := time.Now().In(indiaTime).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, indiaTime)
	rows, err := store.professionalCampaignAnalytics(ctx, today.AddDate(0, 0, -6), today.AddDate(0, 0, 1), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[0].Source != "google" || rows[0].Visitors != 7 || rows[0].NoRequest != 1 || rows[0].Pending != 1 ||
		rows[0].ApprovedNoOrg != 1 || rows[0].TeamOnly != 1 || rows[0].OrganizationNoProject != 1 || rows[0].ProjectNoGuests != 1 ||
		rows[0].WithGuests != 1 || rows[0].Repeat != 1 || rows[0].Paid != 0 || rows[1].Source != "" || rows[1].Visitors != 1 || rows[1].Pending != 1 {
		t.Fatalf("campaign cohort: %+v", rows)
	}
}
