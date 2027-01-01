package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"
)

func TestProfessionalOnboarding(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_ONBOARDING_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("requires dedicated v50 upgrade database")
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
		var out string
		if err := db.QueryRowContext(ctx, query, args...).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	count := func(query string, args ...any) int {
		t.Helper()
		var n int
		if err := db.QueryRowContext(ctx, query, args...).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if id("SELECT current_database()") != "shaadi_professional_onboarding" || count("SELECT max(version) FROM workspace_migrations") != 50 {
		t.Fatal("expected disposable v50 database")
	}
	const origin = "https://planner.example.test"
	const root = "/api/workspace/professional"
	type user struct {
		id, email string
		cookie    *http.Cookie
	}
	newUser := func(name string, verified bool) user {
		t.Helper()
		subject := googleSubjectPrefix + "onboarding-" + name
		if !verified {
			subject = "local-test:" + name
		}
		email := name + "@example.test"
		account := id("INSERT INTO workspace_accounts (identity_subject,display_name,google_email) VALUES ($1,$2,$3) RETURNING id", subject, name, email)
		token := workspaceSecret()
		exec("INSERT INTO workspace_sessions (token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')", inviteHash(token), account)
		return user{account, email, &http.Cookie{Name: workspaceSessionCookie, Value: token}}
	}
	applicant, other, staff, outsider, local, personal, administrator := newUser("applicant", true), newUser("other", true), newUser("staff", true), newUser("outsider", true), newUser("local", false), newUser("personal", true), newUser("admin", true)
	date := time.Now().AddDate(0, 1, 0).Format(time.DateOnly)
	oldWedding, err := createWorkspaceWedding(ctx, db, personal.id, "Existing family wedding", date, "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO family_passes (account_id,mode,source,wedding_id,consumed_at) VALUES ($1,'test','onboarding-existing-pass',$2,now())", personal.id, oldWedding)
	before := id("SELECT row_to_json(a)::text FROM family_wedding_access a WHERE wedding_id=$1", oldWedding)
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	if count("SELECT max(version) FROM workspace_migrations") != 76 {
		t.Fatal("expected v55")
	}
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if after := id("SELECT row_to_json(a)::text FROM family_wedding_access a WHERE wedding_id=$1", oldWedding); after != before {
		t.Fatal("migration altered existing entitlement")
	}
	store.passMode = "test"
	app := &workspaceHTTP{store: store, origin: origin, professionalPilot: true, professionalCreditMode: "test",
		login: analyticsTestLogin{testWorkspaceLogin{prefix: googleSubjectPrefix + "onboarding-login-"}}, adminEmail: administrator.email}
	disabled := http.NewServeMux()
	app.Register(disabled)
	do := func(mux *http.ServeMux, method, path, body, from string, cookie *http.Cookie, want int) *httptest.ResponseRecorder {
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
			t.Fatalf("%s %s: got %d want %d: %s", method, path, rec.Code, want, rec.Body)
		}
		return rec
	}
	get := func(mux *http.ServeMux, path string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		return do(mux, "GET", path, "", "", who.cookie, want)
	}
	post := func(mux *http.ServeMux, path, body string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		return do(mux, "POST", path, body, origin, who.cookie, want)
	}
	home := func(mux *http.ServeMux, who user) professionalHome {
		t.Helper()
		rec := get(mux, root, who, 200)
		var v professionalHome
		if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	detail := func(mux *http.ServeMux, org string, who user) professionalDetail {
		t.Helper()
		rec := get(mux, root+"/organizations/"+org, who, 200)
		var v professionalDetail
		if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	loginReturn := func(mux *http.ServeMux, query, want string) {
		t.Helper()
		start := do(mux, "GET", "/auth/google/start"+query, "", "", nil, 303)
		u, err := url.Parse(start.Header().Get("Location"))
		if err != nil {
			t.Fatal(err)
		}
		var flow *http.Cookie
		for _, cookie := range start.Result().Cookies() {
			if cookie.Name == workspaceFlowCookie {
				flow = cookie
			}
		}
		if flow == nil {
			t.Fatal("missing flow cookie")
		}
		callback := do(mux, "GET", "/auth/google/callback?code=onboarding&state="+u.Query().Get("state"), "", "", flow, 303)
		if got := callback.Header().Get("Location"); got != want {
			t.Fatalf("return %q want %q", got, want)
		}
	}
	path := root + "/pilot-request"
	request := `{"businessName":"Wedding company","weddingVolume":"6-15","contactConsent":true}`
	post(disabled, path, request, applicant, 404)
	if home(disabled, applicant).PilotRequest != nil {
		t.Fatal("disabled request exposed")
	}
	if count("SELECT count(*) FROM professional_home_visit_days") != 0 {
		t.Fatal("disabled feature collected telemetry")
	}
	loginReturn(disabled, "?professional=1", "/#workspace")
	// Re-register after flag change, just as configuration is loaded at startup.
	app.professionalOnboarding = true
	enabled := http.NewServeMux()
	app.Register(enabled)
	app.RegisterAdmin(enabled, nil)
	// session discovery supports the landing page without exposing account data.
	if !strings.Contains(do(enabled, "GET", "/api/workspace/session", "", "", nil, 200).Body.String(), `"professionalOnboarding":true`) {
		t.Fatal("missing onboarding availability")
	}
	loginReturn(enabled, "?professional=1", "/#professional")
	loginReturn(enabled, "?home=1", "/#workspace")
	// An ordinary sign-in opens the agency for its owner and its staff, but never replaces another destination.
	signedIn := id("SELECT id FROM workspace_accounts WHERE identity_subject LIKE $1", googleSubjectPrefix+"onboarding-login-%")
	agency := id("INSERT INTO professional_organizations (name,owner_account_id) VALUES ('Sign-in agency',$1) RETURNING id", signedIn)
	loginReturn(enabled, "?home=1", "/#professional")
	loginReturn(enabled, "", "/#workspace")
	loginReturn(enabled, "?setup=1&home=1", "/#workspace/setup")
	exec("UPDATE professional_organizations SET owner_account_id=$2 WHERE id=$1", agency, other.id)
	loginReturn(enabled, "?home=1", "/#workspace")
	exec("INSERT INTO professional_organization_staff (organization_id,account_id) VALUES ($1,$2)", agency, signedIn)
	loginReturn(enabled, "?home=1", "/#professional")
	exec("DELETE FROM professional_organizations WHERE id=$1", agency)
	loginReturn(enabled, "?setup=1&professional=1", "/#workspace/setup")
	loginReturn(enabled, "?clientPortal=1&professional=1", "/#client-portal")
	do(enabled, "POST", path, request, origin, nil, 401)
	do(enabled, "POST", path, request, "https://other.example.test", applicant.cookie, 403)
	post(enabled, path, request, local, 403)
	post(enabled, path, `{"businessName":"Company","weddingVolume":"6-15","contactConsent":false}`, applicant, 422)
	post(enabled, path, `{"businessName":"Company","weddingVolume":"unknown","contactConsent":true}`, applicant, 422)
	if v := home(enabled, applicant); v.CanCreate || v.PilotRequest != nil {
		t.Fatalf("initial applicant %+v", v)
	}
	post(enabled, path, request, applicant, 200)
	first := home(enabled, applicant).PilotRequest
	if first == nil || first.BusinessName != "Wedding company" || first.WeddingVolume != "6-15" {
		t.Fatalf("missing request %+v", first)
	}
	post(enabled, path, request, applicant, 200)
	retry := home(enabled, applicant).PilotRequest
	if retry == nil || !retry.SubmittedAt.Equal(first.SubmittedAt) || !retry.UpdatedAt.Equal(first.UpdatedAt) ||
		count("SELECT count(*) FROM professional_pilot_requests WHERE account_id=$1", applicant.id) != 1 {
		t.Fatal("duplicate request changed identity or timestamps")
	}
	if home(enabled, other).PilotRequest != nil {
		t.Fatal("request leaked to another account")
	}
	if home(enabled, local).PilotRequest != nil {
		t.Fatal("local user saw a request")
	}
	post(enabled, path, `{"businessName":"Updated company","weddingVolume":"16-30","contactConsent":true}`, applicant, 200)
	updated := home(enabled, applicant).PilotRequest
	if updated == nil || updated.BusinessName != "Updated company" || !updated.SubmittedAt.Equal(first.SubmittedAt) {
		t.Fatal("request update was not idempotent")
	}
	// The phone is optional, and an earlier page that doesn't send it keeps the saved one.
	withPhone := func(field string) string {
		return `{"businessName":"Updated company","weddingVolume":"16-30",` + field + `"contactConsent":true}`
	}
	for _, step := range []struct{ field, want string }{{`"phone":" +91 98765 43210 ",`, "+91 98765 43210"}, {"", "+91 98765 43210"}, {`"phone":"",`, ""}} {
		post(enabled, path, withPhone(step.field), applicant, 200)
		if got := home(enabled, applicant).PilotRequest; got == nil || got.Phone != step.want {
			t.Fatalf("after %q the request has %+v", step.field, got)
		}
	}
	post(enabled, path, withPhone(`"phone":"`+strings.Repeat("9", 41)+`",`), applicant, 422)
	post(enabled, root+"/organizations", `{"name":"Cannot create"}`, applicant, 403)
	if count("SELECT count(*) FROM professional_organizations") != 0 || count("SELECT count(*) FROM professional_credit_grants") != 0 {
		t.Fatal("request secretly granted organization or credits")
	}
	if count("SELECT count(*) FROM professional_home_visit_days WHERE account_id=$1", applicant.id) != 1 {
		t.Fatal("same-day visits overcounted")
	}
	if count("SELECT count(*) FROM professional_home_visit_days WHERE account_id=$1", local.id) != 0 {
		t.Fatal("local identity counted")
	}
	app.professionalCreators = applicant.email
	if v := home(enabled, applicant); !v.CanCreate || v.PilotRequest == nil {
		t.Fatalf("approved home %+v", v)
	}
	post(enabled, path, request, applicant, 409)
	if count("SELECT count(*) FROM professional_home_visit_days WHERE account_id=$1 AND approved", applicant.id) != 1 {
		t.Fatal("approval visit did not update day")
	}
	rec := post(enabled, root+"/organizations", `{"name":"Updated company"}`, applicant, 200)
	var org professionalOrganization
	if err := json.Unmarshal(rec.Body.Bytes(), &org); err != nil || org.ID == "" {
		t.Fatalf("organization %s %v", rec.Body, err)
	}
	if count("SELECT count(*) FROM professional_credit_grants WHERE organization_id=$1", org.ID) != 1 {
		t.Fatal("first organization didn't come with one free wedding")
	}
	organizationPath := root + "/organizations/" + org.ID
	get(enabled, organizationPath, outsider, 404)
	if count("SELECT count(*) FROM professional_organization_visit_days WHERE organization_id=$1", org.ID) != 0 {
		t.Fatal("unauthorized visit recorded")
	}
	if v := detail(enabled, org.ID, applicant).Activation; v == nil || v.HasGuests || v.HasPublishedPortal {
		t.Fatalf("empty activation %+v", v)
	}
	exec("INSERT INTO professional_organization_staff (organization_id,account_id) VALUES ($1,$2)", org.ID, staff.id)
	if detail(enabled, org.ID, staff).Activation != nil {
		t.Fatal("staff received owner activation summary")
	}
	if count("SELECT count(*) FROM professional_organization_visit_days WHERE organization_id=$1 AND owner_opened AND staff_opened", org.ID) != 1 {
		t.Fatal("same-day organization visits not deduplicated")
	}
	projectBody := fmt.Sprintf(`{"name":"First client wedding","date":%q,"timeZone":"Asia/Kolkata","creationKey":%q,"useProfessionalCredit":true}`, date, id("SELECT gen_random_uuid()"))
	projectResp := post(enabled, organizationPath+"/weddings", projectBody, applicant, 201)
	var project struct{ ID string }
	if err := json.Unmarshal(projectResp.Body.Bytes(), &project); err != nil || project.ID == "" {
		t.Fatal("project creation failed")
	}
	// Only the first is free.
	post(enabled, organizationPath+"/weddings", fmt.Sprintf(`{"name":"Second client wedding","date":%q,"timeZone":"Asia/Kolkata","creationKey":%q,"useProfessionalCredit":true}`, date, id("SELECT gen_random_uuid()")), applicant, 402)
	exec("INSERT INTO wedding_guests (wedding_id,workbook_id,name) VALUES ($1,'guest-1','Guest fixture')", project.ID)
	exec("INSERT INTO professional_client_portals (wedding_id,title,contents,published) VALUES ($1,'Client portal','{}',true)", project.ID)
	post(enabled, organizationPath+"/invitations", `{"email":"future-staff@example.test"}`, applicant, 200)
	if v := detail(enabled, org.ID, applicant).Activation; v == nil || !v.HasGuests || !v.HasPublishedPortal {
		t.Fatalf("activation after project %+v", v)
	}
	oldBinaryView := &workspaceHTTP{store: store, origin: origin, professionalPilot: true, professionalCreditMode: "test"}
	off := http.NewServeMux()
	oldBinaryView.Register(off)
	if detail(off, org.ID, applicant).Activation != nil {
		t.Fatal("flag-off detail changed")
	}
	// Seed historical observed visit days. Same-day refreshes aren't returns.
	now := time.Now()
	y, m, d := now.In(indiaTime).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, indiaTime)
	exec("INSERT INTO professional_home_visit_days (account_id,day,approved) VALUES ($1,$2,false),($1,$3,true),($4,$5,false)", applicant.id, today.AddDate(0, 0, -10).Format(time.DateOnly), today.AddDate(0, 0, -8).Format(time.DateOnly), other.id, today.AddDate(0, 0, -2).Format(time.DateOnly))
	exec("INSERT INTO professional_organization_visit_days (organization_id,day,owner_opened) VALUES ($1,$2,true)", org.ID, today.AddDate(0, 0, -1).Format(time.DateOnly))
	report, err := store.professionalAnalytics(ctx, today.AddDate(0, 0, -29), today.AddDate(0, 0, 1), now, "")
	if err != nil {
		t.Fatal(err)
	}
	if report.HomeVisitors != 2 || report.FirstVisitors != 2 || report.ApprovedVisitors != 1 || report.ReturningVisitors != 2 ||
		report.MaturedFirstVisitors != 1 || report.ReturnedWithinSevenDays != 1 || report.RequestsSubmitted != 1 ||
		report.OrganizationsOpened != 1 || report.OrganizationsOpenedMultipleDays != 1 || report.NewOrganizations != 1 ||
		report.WithProject != 1 || report.WithGuests != 1 || report.WithInvite != 1 || report.WithStaff != 1 || report.WithPortal != 1 ||
		report.WithRepeatProject != 0 || report.WithLivePurchase != 0 || len(report.Applications) != 1 {
		t.Fatalf("analytics mismatch %+v", report)
	}
	week, err := store.professionalAnalytics(ctx, today.AddDate(0, 0, -6), today.AddDate(0, 0, 1), now, "")
	if err != nil || week.FirstVisitors != 1 || week.MaturedFirstVisitors != 0 {
		t.Fatalf("seven-day cohort %+v %v", week, err)
	}
	// Only the configured admin can read the queue and contact data.
	denied := get(enabled, "/admin/requests", other, 403)
	if strings.Contains(denied.Body.String(), applicant.email) {
		t.Fatal("admin data leaked")
	}
	exec("UPDATE workspace_sessions SET admin_email=$1 WHERE account_id=$2", administrator.email, administrator.id)
	if !strings.Contains(get(enabled, "/admin/activity?days=30", administrator, 200).Body.String(), "Professional workspace") {
		t.Fatal("admin missing professional activity")
	}
	admin := get(enabled, "/admin/requests", administrator, 200)
	if !strings.Contains(admin.Body.String(), applicant.email) ||
		!strings.Contains(admin.Body.String(), "Updated company") {
		t.Fatalf("admin missing professional report: %s", admin.Body)
	}
	// Existing personal account never visited professional workspace; remains uncounted.
	get(enabled, "/api/workspace/weddings/"+oldWedding, personal, 200)
	if count("SELECT count(*) FROM professional_home_visit_days WHERE account_id=$1", personal.id) != 0 {
		t.Fatal("personal users entered professional analytics")
	}
}
