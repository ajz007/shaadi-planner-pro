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

// Run only against the dedicated version-45 database created by CI.
func TestProfessionalWeddingPortfolio(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_PROJECTS_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_PROFESSIONAL_PROJECTS_UPGRADE_DATABASE_URL to a dedicated version 45 test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var version int
	if err := db.QueryRowContext(ctx, "SELECT max(version) FROM workspace_migrations").Scan(&version); err != nil || version != 45 {
		t.Fatalf("expected version 45 baseline, got %d: %v", version, err)
	}
	const origin = "https://planner.example.test"
	const root = "/api/workspace/professional"
	const weddings = "/api/workspace/weddings/"
	legacy := &workspaceStore{db: db}
	prefix := googleSubjectPrefix + "portfolio-test-" + workspaceSecret()[:8] + "-"
	type user struct {
		id     string
		cookie *http.Cookie
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	id := func(query string, args ...any) string {
		t.Helper()
		var result string
		if err := db.QueryRowContext(ctx, query, args...).Scan(&result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	newUser := func(name string) user {
		t.Helper()
		account, err := legacy.syncAccount(ctx, prefix+name, name)
		account = requireWorkspaceID(t, account, err)
		token := workspaceSecret()
		exec("INSERT INTO workspace_sessions (token_hash, account_id, expires_at) VALUES ($1,$2,$3)", inviteHash(token), account, time.Now().Add(time.Hour))
		return user{account, &http.Cookie{Name: workspaceSessionCookie, Value: token}}
	}
	owner, staff, direct, outsider := newUser("Owner"), newUser("Staff"), newUser("Direct"), newUser("Outsider")
	date := time.Now().AddDate(0, 2, 0).Format(time.DateOnly)
	personal, err := createWorkspaceWedding(ctx, db, owner.id, "Existing personal wedding", date, "Asia/Kolkata")
	personal = requireWorkspaceID(t, personal, err)
	staffPersonal, err := createWorkspaceWedding(ctx, db, staff.id, "Staff personal wedding", date, "Asia/Kolkata")
	staffPersonal = requireWorkspaceID(t, staffPersonal, err)
	org := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Dream Weddings') RETURNING id", owner.id)
	secondOrg := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Another agency') RETURNING id", owner.id)
	exec("INSERT INTO professional_organization_staff (organization_id,account_id) VALUES ($1,$2),($1,$3)", org, staff.id, direct.id)
	path := root + "/organizations/" + org
	otherPath := root + "/organizations/" + secondOrg

	request := func(mux *http.ServeMux, method, path, body string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, origin+path, strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(who.cookie)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Fatalf("%s %s: got %d, want %d: %s", method, path, rec.Code, want, rec.Body)
		}
		return rec
	}
	disabled := http.NewServeMux()
	(&workspaceHTTP{store: legacy, origin: origin}).Register(disabled)
	original := request(disabled, "GET", strings.TrimSuffix(weddings, "/"), "", owner, 200).Body.String()
	staffOriginal := request(disabled, "GET", strings.TrimSuffix(weddings, "/"), "", staff, 200).Body.String()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	if err := db.QueryRowContext(ctx, "SELECT max(version) FROM workspace_migrations").Scan(&version); err != nil || version < 47 {
		t.Fatalf("expected migration 47 or later, got %d: %v", version, err)
	}
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	newDisabled := http.NewServeMux()
	(&workspaceHTTP{store: store, origin: origin}).Register(newDisabled)
	if got := request(newDisabled, "GET", strings.TrimSuffix(weddings, "/"), "", owner, 200).Body.String(); got != original {
		t.Fatal("migration changed existing personal wedding list")
	}
	if got := request(newDisabled, "GET", strings.TrimSuffix(weddings, "/"), "", staff, 200).Body.String(); got != staffOriginal {
		t.Fatal("migration changed existing staff personal wedding list")
	}
	request(newDisabled, "GET", path, "", owner, 404)

	store.passMode = "test"
	mux := http.NewServeMux()
	(&workspaceHTTP{store: store, origin: origin, professionalPilot: true}).Register(mux)
	get := func(path string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		return request(mux, "GET", path, "", who, want)
	}
	post := func(path, body string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		return request(mux, "POST", path, body, who, want)
	}
	portfolio := func(path string, who user) professionalDetail {
		t.Helper()
		var d professionalDetail
		if err := json.Unmarshal(get(path, who, 200).Body.Bytes(), &d); err != nil {
			t.Fatal(err)
		}
		return d
	}
	if d := portfolio(path, owner); !d.PassRequired || d.PassAvailable || len(d.Weddings) != 0 || len(d.Staff) != 2 {
		t.Fatalf("unexpected upgraded organization: %+v", d)
	}
	if d := portfolio(path, staff); len(d.Weddings) != 0 || len(d.Staff) != 0 || d.PassRequired || d.PassAvailable {
		t.Fatalf("staff gained owner-only information: %+v", d)
	}
	get(path, outsider, 404)
	get(otherPath, staff, 404)
	get(weddings+personal, staff, 404)
	get(weddings+staffPersonal, owner, 404)
	const key1 = "11111111-1111-4111-8111-111111111111"
	const key2 = "22222222-2222-4222-8222-222222222222"
	const key3 = "33333333-3333-4333-8333-333333333333"
	payload := func(name, key string, confirmed bool) string {
		return fmt.Sprintf(`{"name":%q,"date":%q,"timeZone":"Asia/Kolkata","creationKey":%q,"useFamilyPass":%t}`, name, date, key, confirmed)
	}
	createPath := path + "/weddings"
	post(createPath, payload("Client One", key1, true), staff, 404)
	post(createPath, payload("Client One", key1, true), outsider, 404)
	post(createPath, payload("Client One", key1, false), owner, 422)
	post(createPath, payload("Client One", key1, true), owner, 402)
	post(createPath, `{"weddingId":"`+personal+`"}`, owner, 400)
	exec("INSERT INTO family_passes (account_id,source,mode) VALUES ($1,$2,'test'),($1,$3,'test')", owner.id, prefix+"-one", prefix+"-two")
	if !portfolio(path, owner).PassAvailable {
		t.Fatal("available pass not exposed to owner")
	}
	created := func(body string, want int) string {
		t.Helper()
		var result map[string]string
		if err := json.Unmarshal(post(createPath, body, owner, want).Body.Bytes(), &result); err != nil || result["id"] == "" {
			t.Fatalf("missing wedding ID: %+v %v", result, err)
		}
		return result["id"]
	}
	first := created(payload("Client One", key1, true), 201)
	if again := created(payload("Client One", key1, true), 200); again != first {
		t.Fatal("retry created another professional wedding")
	}
	if !portfolio(path, owner).PassAvailable {
		t.Fatal("retry consumed a second pass")
	}
	second := created(payload("Client Two", key2, true), 201)
	post(createPath, payload("Client Three", key3, true), owner, 402)
	if d := portfolio(path, owner); len(d.Weddings) != 2 || d.PassAvailable {
		t.Fatalf("unexpected created portfolio: %+v", d)
	}
	if d := portfolio(otherPath, owner); len(d.Weddings) != 0 {
		t.Fatal("projects leaked into another organization")
	}
	if d := portfolio(path, staff); len(d.Weddings) != 0 {
		t.Fatal("staff can see unassigned projects")
	}
	get(weddings+first, owner, 200)
	get(weddings+first, staff, 404)
	clientPhone := func(who user) string {
		t.Helper()
		for _, item := range portfolio(path, who).Weddings {
			if item.ID == first {
				return item.ClientPhone
			}
		}
		t.Fatal("wedding missing from the portfolio")
		return ""
	}
	if clientPhone(owner) != "" {
		t.Fatal("a wedding made without a client number has one")
	}
	const clientNumber = "+91 98765 43210"
	post(createPath+"/"+first+"/client-phone", `{"phone":"`+clientNumber+`"}`, owner, 204)
	post(createPath+"/"+first+"/client-phone", `{"phone":"1"}`, staff, 404)
	post(otherPath+"/weddings/"+first+"/client-phone", `{"phone":"1"}`, owner, 404)
	if clientPhone(owner) != clientNumber {
		t.Fatal("client number was not saved")
	}
	post(createPath+"/"+first+"/staff/"+staff.id+"/assign", "{}", owner, 204)
	if clientPhone(staff) != "" {
		t.Fatal("staff can see the client's number")
	}
	post(createPath+"/"+first+"/staff/"+staff.id+"/remove", "{}", owner, 204)
	agency := func(server *http.ServeMux, wedding string, who user, want string) {
		t.Helper()
		var plan struct{ Wedding weddingSummary }
		if err := json.Unmarshal(request(server, "GET", weddings+wedding, "", who, 200).Body.Bytes(), &plan); err != nil {
			t.Fatal(err)
		}
		got := ""
		if plan.Wedding.Organization != nil {
			got = plan.Wedding.Organization.ID
		}
		if got != want {
			t.Fatalf("wedding shows agency %q, want %q", got, want)
		}
	}
	agency(mux, first, owner, org)
	agency(mux, personal, owner, "")
	agency(newDisabled, first, owner, "")
	assign := func(base, wedding, member string, who user, want int) {
		t.Helper()
		post(base+"/weddings/"+wedding+"/staff/"+member+"/assign", "{}", who, want)
	}
	unassign := func(wedding, member string, who user, want int) {
		t.Helper()
		post(path+"/weddings/"+wedding+"/staff/"+member+"/remove", "{}", who, want)
	}
	assign(path, first, staff.id, staff, 404)
	assign(path, first, outsider.id, owner, 404)
	assign(path, personal, staff.id, owner, 404)
	assign(otherPath, first, staff.id, owner, 404)
	assign(path, first, staff.id, owner, 204)
	assign(path, first, staff.id, owner, 204)
	if d := portfolio(path, staff); len(d.Weddings) != 1 || d.Weddings[0].ID != first || len(d.Weddings[0].AssignedStaff) != 0 {
		t.Fatalf("unexpected staff portfolio: %+v", d)
	}
	agency(mux, first, staff, org)
	get(weddings+second, staff, 404)
	get(weddings+first+"/team-access", staff, 404)
	get(weddings+first+"/finance", staff, 404)
	person := id("SELECT person_id FROM wedding_memberships WHERE wedding_id=$1 AND account_id=$2 AND role='co-organizer' AND finance_access='none' AND NOT can_invite_family", first, staff.id)

	// Existing per-wedding controls continue to work for agency staff.
	post(weddings+first+"/team-access/"+person, `{"financeAccess":"view","canInviteFamily":true}`, owner, 204)
	get(weddings+first+"/finance", staff, 200)
	guest, err := store.addPerson(ctx, first, staff.id, "Pending family")
	guest = requireWorkspaceID(t, guest, err)
	token, err := store.invite(ctx, first, staff.id, guest, "family")
	if err != nil {
		t.Fatal(err)
	}
	task, err := store.addTask(ctx, first, owner.id, workspaceTask{Title: "Keep wedding task history", Assignee: &person})
	task = requireWorkspaceID(t, task, err)

	// An independently invited staff member keeps original family access.
	directPerson, err := store.addPerson(ctx, first, owner.id, "Independent family")
	directPerson = requireWorkspaceID(t, directPerson, err)
	directInvite, err := store.invite(ctx, first, owner.id, directPerson, "family")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.acceptInvite(ctx, direct.id, directInvite); err != nil {
		t.Fatal(err)
	}
	// Working for the agency isn't enough: this account joined as family.
	agency(mux, first, direct, "")
	assign(path, first, direct.id, owner, 409)
	assign(path, second, staff.id, owner, 204)
	unassign(first, staff.id, staff, 404)
	unassign(first, staff.id, owner, 204)
	get(weddings+first, staff, 404)
	get(weddings+second, staff, 200)
	get(weddings+staffPersonal, staff, 200)
	if got := id("SELECT assignee_id FROM wedding_tasks WHERE id=$1", task); got != person {
		t.Fatal("revocation deleted task assignee history")
	}
	if got := id("SELECT person_id FROM wedding_invites WHERE token_hash=$1 AND revoked_at IS NOT NULL", inviteHash(token)); got != guest {
		t.Fatal("delegated invitation survived staff revocation")
	}
	post("/api/workspace/join", fmt.Sprintf(`{"token":%q}`, token), outsider, 404)
	assign(path, first, staff.id, owner, 204)

	// Refunded wedding stays export-only for owner and is absent for staff.
	exec("UPDATE family_passes SET revoked_at=now() WHERE wedding_id=$1", second)
	if d := portfolio(path, staff); len(d.Weddings) != 1 || d.Weddings[0].ID != first {
		t.Fatalf("refunded project visible to staff: %+v", d.Weddings)
	}
	get(weddings+second, staff, 410)
	get(weddings+second, owner, 410)
	assign(path, second, direct.id, owner, 404)
	foundExportOnly := false
	for _, w := range portfolio(path, owner).Weddings {
		if w.ID == second && w.ExportOnly {
			foundExportOnly = true
		}
	}
	if !foundExportOnly {
		t.Fatal("owner lost refunded export window")
	}
	// Existing staff-removal route (unchanged from v45) must revoke every
	// derived membership, including the refunded project, via DB trigger.
	post(path+"/staff/"+staff.id+"/remove", "{}", owner, 204)
	get(path, staff, 404)
	get(weddings+first, staff, 404)
	get(weddings+second, staff, 404)
	get(weddings+staffPersonal, staff, 200)
	post(path+"/staff/"+direct.id+"/remove", "{}", owner, 204)
	get(path, direct, 404)
	get(weddings+first, direct, 200)
	if got := id("SELECT role FROM wedding_memberships WHERE wedding_id=$1 AND account_id=$2", first, direct.id); got != "family" {
		t.Fatal("independent family role was modified")
	}
	get(weddings+personal, owner, 200)
	exec("DELETE FROM weddings WHERE id=$1", second)
	if d := portfolio(path, owner); len(d.Weddings) != 1 || d.Weddings[0].ID != first {
		t.Fatal("retention deletion did not cascade association")
	}
}
