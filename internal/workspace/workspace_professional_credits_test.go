package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestProfessionalCredits(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_CREDITS_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("requires a dedicated version 49 database")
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
	if id("SELECT current_database()") != "shaadi_professional_credits" || count("SELECT max(version) FROM workspace_migrations") != 49 {
		t.Fatal("expected dedicated v49 credit upgrade database")
	}
	const origin = "https://planner.example.test"
	const root = "/api/workspace/professional/organizations/"
	type user struct {
		id     string
		cookie *http.Cookie
	}
	newUser := func(name string) user {
		t.Helper()
		account := id("INSERT INTO workspace_accounts (identity_subject,display_name) VALUES ($1,$2) RETURNING id", googleSubjectPrefix+"credit-"+workspaceSecret(), name)
		token := workspaceSecret()
		exec("INSERT INTO workspace_sessions (token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')", inviteHash(token), account)
		return user{account, &http.Cookie{Name: workspaceSessionCookie, Value: token}}
	}
	owner, staff, outsider, family := newUser("Owner"), newUser("Staff"), newUser("Outsider"), newUser("Family")
	org := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Agency') RETURNING id", owner.id)
	otherOrg := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Another agency') RETURNING id", owner.id)
	exec("INSERT INTO professional_organization_staff (organization_id,account_id) VALUES ($1,$2)", org, staff.id)
	date := time.Now().AddDate(0, 1, 0).Format(time.DateOnly)
	w, err := createWorkspaceWedding(ctx, db, family.id, "Existing personal wedding", date, "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO family_passes (account_id,mode,source,wedding_id,consumed_at) VALUES ($1,'test','pre-credit-fixture',$2,now())", family.id, w)
	legacyAccess := id("SELECT row_to_json(a)::text FROM family_wedding_access a WHERE wedding_id=$1", w)
	legacy, err := createWorkspaceWedding(ctx, db, owner.id, "Existing client wedding", date, "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	exec("INSERT INTO professional_organization_weddings (organization_id,wedding_id,creation_key) VALUES ($1,$2,gen_random_uuid())", otherOrg, legacy)
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	if count("SELECT max(version) FROM workspace_migrations") != 53 {
		t.Fatal("expected v53")
	}
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if got := id("SELECT row_to_json(a)::text FROM family_wedding_access a WHERE wedding_id=$1", w); got != legacyAccess {
		t.Fatal("changed legacy entitlement")
	}
	if count("SELECT count(*) FROM professional_credit_grants") != 0 {
		t.Fatal("migration issued credits")
	}
	if count("SELECT count(*) FROM family_wedding_access WHERE wedding_id=$1", legacy) != 0 {
		t.Fatal("migration converted legacy agency wedding")
	}

	store.passMode = "test"
	request := func(mux *http.ServeMux, method, path, body string, who user) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, origin+path, strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(who.cookie)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec
	}
	want := func(rec *httptest.ResponseRecorder, code int) {
		t.Helper()
		if rec.Code != code {
			t.Fatalf("got %d want %d: %s", rec.Code, code, rec.Body)
		}
	}
	muxFor := func(mode string) *http.ServeMux {
		mux := http.NewServeMux()
		(&workspaceHTTP{store: store, origin: origin, professionalPilot: true, professionalCreditMode: mode}).Register(mux)
		return mux
	}
	disabled, enabled := muxFor(""), muxFor("test")
	detail := func(mux *http.ServeMux, who user, organization string) professionalDetail {
		t.Helper()
		rec := request(mux, "GET", root+organization, "", who)
		want(rec, 200)
		var v professionalDetail
		if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	key := func() string { return id("SELECT gen_random_uuid()") }
	payload := func(k string, useCredit, usePass bool) string {
		return fmt.Sprintf(`{"name":"New client","date":%q,"timeZone":"Asia/Calcutta","creationKey":%q,"useProfessionalCredit":%t,"useFamilyPass":%t}`, date, k, useCredit, usePass)
	}
	post := func(mux *http.ServeMux, who user, organization, body string) *httptest.ResponseRecorder {
		return request(mux, "POST", root+organization+"/weddings", body, who)
	}
	if detail(disabled, owner, org).Credits != nil {
		t.Fatal("disabled feature exposed balance")
	}
	want(post(disabled, owner, org, payload(key(), true, false)), 422)
	if v := detail(enabled, owner, org).Credits; v == nil || v.Available != 0 {
		t.Fatalf("initial balance %+v", v)
	}
	caseRef := "professional-test-" + workspaceSecret()[:10]
	grant, created, err := GrantProfessionalCredits(ctx, connection, "test", org, caseRef, 1)
	if err != nil || !created {
		t.Fatalf("grant: %s %t %v", grant, created, err)
	}
	retry, created, err := GrantProfessionalCredits(ctx, connection, "test", org, caseRef, 1)
	if err != nil || created || retry != grant {
		t.Fatalf("grant retry: %s %t %v", retry, created, err)
	}
	if _, _, err := GrantProfessionalCredits(ctx, connection, "test", org, caseRef, 2); err == nil {
		t.Fatal("changed grant quantity accepted")
	}
	if _, _, err := GrantProfessionalCredits(ctx, connection, "test", otherOrg, caseRef, 1); err == nil {
		t.Fatal("changed grant org accepted")
	}
	if _, _, err := GrantProfessionalCredits(ctx, connection, "live", org, caseRef+"-live", 2); err != nil {
		t.Fatal(err)
	}
	if v := detail(enabled, owner, org).Credits; v.Available != 1 || v.Used != 0 || len(v.Grants) != 1 {
		t.Fatalf("test balance: %+v", v)
	}
	if detail(enabled, staff, org).Credits != nil {
		t.Fatal("staff received billing details")
	}
	want(request(enabled, "GET", root+org, "", outsider), 404)
	want(post(enabled, staff, org, payload(key(), true, false)), 404)
	want(post(enabled, outsider, org, payload(key(), true, false)), 404)
	want(post(enabled, owner, otherOrg, payload(key(), true, false)), 402)
	want(post(enabled, owner, org, payload(key(), true, true)), 422)
	want(post(enabled, owner, org, payload(key(), false, false)), 422)
	// A personal wedding cannot use the organization entitlement.
	want(request(enabled, "POST", "/api/workspace/weddings", fmt.Sprintf(`{"name":"Personal","date":%q,"timeZone":"Asia/Kolkata"}`, date), owner), 402)

	invalidZone := strings.Replace(payload(key(), true, false), "Asia/Calcutta", "Not/AZone", 1)
	want(post(enabled, owner, org, invalidZone), 422)
	if v := detail(enabled, owner, org).Credits; v.Available != 1 || v.Used != 0 {
		t.Fatalf("invalid zone consumed a credit: %+v", v)
	}

	// Race two distinct projects using the browser's legacy timezone alias
	// for a single credit. One must be rejected.
	k1, k2 := key(), key()
	type attempt struct {
		k   string
		rec *httptest.ResponseRecorder
	}
	results := make(chan attempt, 2)
	for _, k := range []string{k1, k2} {
		go func(k string) { results <- attempt{k, post(enabled, owner, org, payload(k, true, false))} }(k)
	}
	var project, successfulKey string
	var denied int
	for range 2 {
		result := <-results
		switch result.rec.Code {
		case 201:
			var body struct{ ID string }
			if err := json.Unmarshal(result.rec.Body.Bytes(), &body); err != nil {
				t.Fatal(err)
			}
			project, successfulKey = body.ID, result.k
		case 402:
			denied++
		default:
			t.Fatalf("unexpected response %d %s", result.rec.Code, result.rec.Body)
		}
	}
	if project == "" || denied != 1 {
		t.Fatal("one credit must create exactly one project")
	}
	if got := id("SELECT time_zone FROM weddings WHERE id=$1", project); got != "Asia/Kolkata" {
		t.Fatalf("legacy timezone alias was not normalized: %s", got)
	}
	want(post(enabled, owner, org, payload(successfulKey, true, false)), 200)
	want(post(enabled, owner, org, strings.Replace(payload(successfulKey, true, false), "Asia/Calcutta", "Asia/Kolkata", 1)), 200)
	want(post(disabled, owner, org, payload(successfulKey, true, false)), 200)
	if v := detail(enabled, owner, org).Credits; v.Available != 0 || v.Used != 1 {
		t.Fatalf("redeemed balance: %+v", v)
	}
	if count("SELECT count(*) FROM family_passes WHERE account_id=$1", owner.id) != 0 {
		t.Fatal("agency consumed/granted family pass")
	}
	if count("SELECT count(*) FROM family_wedding_access WHERE wedding_id=$1 AND delete_at>now() AND revoked_at IS NULL", project) != 1 {
		t.Fatal("credit wedding entitlement missing")
	}
	want(request(disabled, "GET", "/api/workspace/weddings/"+project, "", owner), 200)
	want(request(enabled, "GET", "/api/workspace/weddings/"+project, "", staff), 404)
	// A separate personal pass still works through the legacy explicit route.
	exec("INSERT INTO family_passes (account_id,mode,source) VALUES ($1,'test','owner-separate-pass')", owner.id)
	want(post(disabled, owner, otherOrg, strings.Replace(payload(key(), false, true), "Asia/Calcutta", "Asia/Kolkata", 1)), 201)
	if count("SELECT count(*) FROM family_passes WHERE account_id=$1 AND consumed_at IS NOT NULL", owner.id) != 1 {
		t.Fatal("legacy pass was not consumed")
	}
	// Deleting the wedding never restores the original credit.
	exec("DELETE FROM weddings WHERE id=$1", project)
	if v := detail(enabled, owner, org).Credits; v.Available != 0 || v.Used != 1 {
		t.Fatalf("deletion restored credit: %+v", v)
	}
	want(post(enabled, owner, org, payload(key(), true, false)), 402)
}
