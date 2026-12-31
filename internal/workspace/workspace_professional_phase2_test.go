package workspace

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"
)

func TestProfessionalTemplateCalendar(t *testing.T) {
	if offset, err := professionalDateOffset("2027-03-13", "2027-03-15"); err != nil || offset != 2 {
		t.Fatalf("calendar day offset: %d %v", offset, err)
	}
	zone, err := time.LoadLocation("America/New_York")
	if err != nil {
		t.Fatal(err)
	}
	body := professionalTemplateBody{Functions: []professionalTemplateFunction{{Name: "Event", DayOffset: 1, Time: "02:30"}}}
	if _, err := body.localStarts("2027-03-13", zone); err == nil {
		t.Fatal("nonexistent DST time was accepted")
	}
	body.Functions[0].Time = "18:00"
	starts, err := body.localStarts("2027-03-13", zone)
	if err != nil || starts[0].In(zone).Format("2006-01-02 15:04") != "2027-03-14 18:00" {
		t.Fatalf("event calendar shift: %v %v", starts, err)
	}
}

// Dedicated disposable database migrated with the exact merged Phase 1B
// binary. Seed existing portfolio data before applying migration 047.
func TestProfessionalPhase2(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_PHASE2_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_PROFESSIONAL_PHASE2_UPGRADE_DATABASE_URL to a dedicated version 46 test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var version int
	if err := db.QueryRowContext(ctx, "SELECT max(version) FROM workspace_migrations").Scan(&version); err != nil || version != 46 {
		t.Fatalf("expected v46 baseline: %d %v", version, err)
	}
	legacy := &workspaceStore{db: db}
	const origin = "https://planner.example.test"
	const root = "/api/workspace/professional/organizations/"
	const weddingRoot = "/api/workspace/weddings/"
	prefix := googleSubjectPrefix + "phase2-test-" + workspaceSecret()[:8] + "-"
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
	count := func(query string, args ...any) int {
		t.Helper()
		var n int
		if err := db.QueryRowContext(ctx, query, args...).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	newUser := func(name string) user {
		t.Helper()
		account, err := legacy.syncAccount(ctx, prefix+name, name)
		account = requireWorkspaceID(t, account, err)
		token := workspaceSecret()
		exec("INSERT INTO workspace_sessions (token_hash,account_id,expires_at) VALUES ($1,$2,$3)", inviteHash(token), account, time.Now().Add(time.Hour))
		return user{account, &http.Cookie{Name: workspaceSessionCookie, Value: token}}
	}
	owner, staff, outsider := newUser("Owner"), newUser("Staff"), newUser("Outsider")
	org := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Agency One') RETURNING id", owner.id)
	otherOrg := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Agency Two') RETURNING id", owner.id)
	exec("INSERT INTO professional_organization_staff (organization_id,account_id) VALUES ($1,$2)", org, staff.id)
	path, otherPath := root+org, root+otherOrg
	zone, err := time.LoadLocation("Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	today := time.Now().In(zone)
	date := today.AddDate(0, 0, 2).Format(time.DateOnly)
	overdue := today.AddDate(0, 0, -1).Format(time.DateOnly)
	future := today.AddDate(0, 0, 3).Format(time.DateOnly)
	wedding := func(name, organization string) string {
		t.Helper()
		w, err := createWorkspaceWedding(ctx, db, owner.id, name, date, "Asia/Kolkata")
		w = requireWorkspaceID(t, w, err)
		if organization != "" {
			exec("INSERT INTO professional_organization_weddings (organization_id,wedding_id,creation_key) VALUES ($1,$2,gen_random_uuid())", organization, w)
		}
		return w
	}
	source := wedding("Source client", org)
	unassigned := wedding("Unassigned secret", org)
	other := wedding("Other agency secret", otherOrg)
	personal := wedding("Personal secret", "")
	addMembership := func(w string, who user) string {
		t.Helper()
		p := id("INSERT INTO wedding_people (wedding_id,name) VALUES ($1,'Staff person') RETURNING id", w)
		exec("INSERT INTO wedding_memberships (wedding_id,account_id,person_id,role) VALUES ($1,$2,$3,'co-organizer')", w, who.id, p)
		return p
	}
	person := addMembership(source, staff)
	exec("INSERT INTO professional_wedding_assignments (organization_id,wedding_id,account_id) VALUES ($1,$2,$3)", org, source, staff.id)
	// Direct membership on an organization wedding is not an assignment.
	addMembership(unassigned, staff)
	start := today.AddDate(0, 0, 1).Format(time.DateOnly) + " 18:30:00+05:30"
	event := id(`INSERT INTO wedding_functions (wedding_id,name,starts_at,venue,duration_minutes,family_only)
		VALUES ($1,'Sangeet',$2::timestamptz,'Client venue confidential',90,true) RETURNING id`, source, start)
	exec(`INSERT INTO wedding_tasks (wedding_id,title,function_id,due_date,assignee_id)
		VALUES ($1,'Review checklist',$2,$3::date,$4)`, source, event, overdue, person)
	exec(`INSERT INTO wedding_tasks (wedding_id,title,due_date,done) VALUES ($1,'Completed checklist',$2::date,true),($1,'Upcoming task',$3::date,false)`, source, overdue, future)
	for _, w := range []string{unassigned, other, personal} {
		exec("INSERT INTO wedding_tasks (wedding_id,title,due_date) VALUES ($1,'Private deadline',$2::date)", w, overdue)
	}

	request := func(mux *http.ServeMux, method, path, body string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, origin+path, strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Origin", origin)
		req.Header.Set("Content-Type", "application/json")
		req.AddCookie(who.cookie)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != want {
			t.Fatalf("%s %s got %d want %d: %s", method, path, rec.Code, want, rec.Body)
		}
		return rec
	}
	legacyMux := http.NewServeMux()
	(&workspaceHTTP{store: legacy, origin: origin}).Register(legacyMux)
	before := request(legacyMux, "GET", strings.TrimSuffix(weddingRoot, "/"), "", owner, 200).Body.String()
	beforeView := request(legacyMux, "GET", weddingRoot+source, "", owner, 200).Body.String()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	if err := db.QueryRowContext(ctx, "SELECT max(version) FROM workspace_migrations").Scan(&version); err != nil || version < 47 {
		t.Fatalf("expected v47 schema or later: %d %v", version, err)
	}
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	disabled := http.NewServeMux()
	(&workspaceHTTP{store: store, origin: origin}).Register(disabled)
	if after := request(disabled, "GET", strings.TrimSuffix(weddingRoot, "/"), "", owner, 200).Body.String(); after != before {
		t.Fatal("legacy wedding list changed")
	}
	if after := request(disabled, "GET", weddingRoot+source, "", owner, 200).Body.String(); after != beforeView {
		t.Fatal("legacy wedding content changed")
	}
	request(disabled, "GET", path+"/operations", "", owner, 404)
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
	decode := func(rec *httptest.ResponseRecorder, target any) {
		t.Helper()
		if err := json.Unmarshal(rec.Body.Bytes(), target); err != nil {
			t.Fatalf("invalid JSON: %v %s", err, rec.Body)
		}
	}
	ops := func(path string, who user) professionalOperationsData {
		t.Helper()
		var d professionalOperationsData
		decode(get(path+"/operations", who, 200), &d)
		return d
	}
	get(path+"/operations", outsider, 404)
	get(otherPath+"/operations", staff, 404)
	if d := ops(path, owner); len(d.Projects) != 2 || len(d.Tasks) != 3 || len(d.Events) != 1 {
		t.Fatalf("owner operations: %+v", d)
	}
	if d := ops(path, staff); len(d.Projects) != 1 || d.Projects[0].ID != source || d.Projects[0].Open != 2 || d.Projects[0].Overdue != 1 || d.Projects[0].DueSoon != 1 || d.Projects[0].Unassigned != 1 || len(d.Tasks) != 2 || len(d.Events) != 1 {
		t.Fatalf("staff operations: %+v", d)
	}
	// Guest counts match the guest list, and only the owner sees who is assigned.
	for i, rsvp := range []string{"Confirmed", "Confirmed", "Pending", "Maybe", "Declined", ""} {
		exec("INSERT INTO wedding_guests (wedding_id,workbook_id,name,wedding_rsvp) VALUES ($1,$2,'Counted guest',$3)", source, fmt.Sprintf("COUNT%d", i), rsvp)
	}
	for _, view := range []struct {
		who  user
		team bool
	}{{owner, true}, {staff, false}} {
		for _, p := range ops(path, view.who).Projects {
			if p.ID == source && (p.Guests != 6 || p.Unknown != 1 || p.Confirmed != 2 || p.Awaiting != 2 || (p.Team != "") != view.team) {
				t.Fatalf("guest counts or team: %+v", p)
			}
			if p.ID != source && (p.Guests != 0 || p.Team != "") {
				t.Fatalf("counts leaked between weddings: %+v", p)
			}
		}
	}
	exec("DELETE FROM wedding_guests WHERE wedding_id=$1 AND workbook_id LIKE 'COUNT%'", source)
	// Vendor dues follow finance access wedding by wedding: staff with none see no amounts.
	contractDue := func(w, vendor, final string, paise int) string {
		return id(`INSERT INTO wedding_contracts (wedding_id,fields,value_paise)
			VALUES ($1,jsonb_build_array('Decor',$2::text,'','','','',$3::text,'','',''),$4) RETURNING id`, w, vendor, final, paise)
	}
	staged := contractDue(source, "Staged decorator", today.AddDate(0, 0, 31).Format(time.DateOnly), 100000)
	exec(`INSERT INTO wedding_contract_stages (contract_id,step,label,amount_paise,due_on) VALUES
		($1,0,'Advance',30000,$2::date),($1,1,'Second',40000,$3::date)`, staged, overdue, today.AddDate(0, 0, 30).Format(time.DateOnly))
	exec("INSERT INTO wedding_vendor_payments (contract_id,amount_paise,paid_on,method,notes) VALUES ($1,10000,$2::date,'','')", staged, overdue)
	contractDue(source, "Undated caterer", "after the wedding", 5000)
	contractDue(unassigned, "Unassigned vendor", today.Format(time.DateOnly), 700)
	contractDue(other, "Other agency vendor", overdue, 900)
	dues := func(who user) string {
		t.Helper()
		var result []string
		d := ops(path, who)
		for _, p := range d.Projects {
			if p.ID == source {
				result = append(result, fmt.Sprint(p.Money, p.DuesLate, p.DuesSoon, p.DuesUndated))
			}
		}
		for _, due := range d.Dues {
			result = append(result, fmt.Sprint(due.Vendor, " ", due.Label, " ", due.Left, due.Late, due.DueToday))
		}
		return strings.Join(result, "; ")
	}
	const sourceDues = "true 20000 40000 5000; Staged decorator Advance 20000 true false; "
	if got, want := dues(owner), sourceDues+"Unassigned vendor  700 false true; Staged decorator Second 40000 false false"; got != want {
		t.Fatalf("owner dues\n got %s\nwant %s", got, want)
	}
	if got := dues(staff); got != "false 0 0 0" {
		t.Fatalf("staff without finance access see amounts: %s", got)
	}
	exec("UPDATE wedding_memberships SET finance_access='view' WHERE wedding_id=$1 AND account_id=$2", source, staff.id)
	if got, want := dues(staff), sourceDues+"Staged decorator Second 40000 false false"; got != want {
		t.Fatalf("staff dues\n got %s\nwant %s", got, want)
	}
	exec("UPDATE wedding_memberships SET finance_access='none' WHERE wedding_id=$1 AND account_id=$2", source, staff.id)
	exec("DELETE FROM wedding_contracts WHERE wedding_id=ANY(ARRAY[$1,$2,$3]::uuid[])", source, unassigned, other)
	// Everyone has one list of their own tasks across weddings, and hears about those others gave them.
	work := func(who user) string {
		t.Helper()
		var data professionalMyWork
		decode(get(path+"/my-work", who, 200), &data)
		var home struct {
			Organizations []professionalOrganization
		}
		decode(get(strings.TrimSuffix(root, "/organizations/"), who, 200), &home)
		result := ""
		for _, o := range home.Organizations {
			if o.ID == org {
				result = fmt.Sprintf("late %d new %d:", o.Late, o.New)
			}
		}
		for _, task := range data.Tasks {
			result += " " + task.Title
			if task.New {
				result += "*"
			}
		}
		return result
	}
	expectWork := func(who user, want string) {
		t.Helper()
		if got := work(who); got != want {
			t.Fatalf("my work\n got %s\nwant %s", got, want)
		}
	}
	expectWork(staff, "late 1 new 0: Review checklist")
	expectWork(owner, "late 0 new 0:")
	addTask := func(w, title, due, assignee string, who user) string {
		t.Helper()
		var created struct{ ID string }
		decode(post(weddingRoot+w+"/tasks", fmt.Sprintf(`{"title":%q,"due":%s,"assignee":%s}`, title, due, assignee), who, 201), &created)
		return created.ID
	}
	quoted := func(value string) string { return `"` + value + `"` }
	given := addTask(source, "Given", "null", quoted(person), owner)
	addTask(source, "Own idea", quoted(today.AddDate(0, 0, 60).Format(time.DateOnly)), quoted(person), staff)
	expectWork(staff, "late 1 new 1: Given* Review checklist Own idea")
	// Moving it away and back makes it new again; acknowledging leaves its version alone.
	post(weddingRoot+source+"/reassign", fmt.Sprintf(`{"task":%q,"revision":1,"assignee":null}`, given), owner, 200)
	expectWork(staff, "late 1 new 0: Review checklist Own idea")
	post(weddingRoot+source+"/reassign", fmt.Sprintf(`{"task":%q,"revision":2,"assignee":%q}`, given, person), owner, 200)
	// A long list keeps its new tasks, even one without a date.
	exec("INSERT INTO wedding_tasks (wedding_id,title,due_date,assignee_id) SELECT $1,'Bulk',current_date+90,$2 FROM generate_series(1,$3)", source, person, professionalMyWorkLimit)
	var long professionalMyWork
	decode(get(path+"/my-work", staff, 200), &long)
	if !long.More || len(long.Tasks) != professionalMyWorkLimit || long.Tasks[0].ID != given || !long.Tasks[0].New {
		t.Fatalf("new task missing from a long list: %d %+v", len(long.Tasks), long.Tasks[0])
	}
	exec("DELETE FROM wedding_tasks WHERE wedding_id=$1 AND title='Bulk'", source)
	post(path+"/my-work/seen", fmt.Sprintf(`{"tasks":[%q]}`, given), owner, 204)
	expectWork(staff, "late 1 new 1: Given* Review checklist Own idea")
	post(path+"/my-work/seen", `{"tasks":["nonsense"]}`, staff, 422)
	post(path+"/my-work/seen", fmt.Sprintf(`{"tasks":[%q]}`, given), outsider, 404)
	post(path+"/my-work/seen", fmt.Sprintf(`{"tasks":[%q]}`, given), staff, 204)
	expectWork(staff, "late 1 new 0: Review checklist Own idea Given")
	post(weddingRoot+source+"/complete", fmt.Sprintf(`{"task":%q,"revision":3,"done":true}`, given), staff, 200)
	expectWork(staff, "late 1 new 0: Review checklist Own idea")
	get(path+"/my-work", outsider, 404)
	get(otherPath+"/my-work", staff, 404)
	exec("DELETE FROM wedding_tasks WHERE wedding_id=$1 AND title IN ('Given','Own idea')", source)
	// The agency's vendor list: the whole team reads and edits it, and only the owner removes.
	list := func(who user) []professionalVendor {
		t.Helper()
		var items []professionalVendor
		decode(get(path+"/vendors", who, 200), &items)
		return items
	}
	get(path+"/vendors", outsider, 404)
	get(otherPath+"/vendors", staff, 404)
	post(path+"/vendors/new", `{"category":"Decor","name":"Phool Studio"}`, outsider, 404)
	post(path+"/vendors/new", `{"category":"Decor","name":" "}`, staff, 422)
	post(path+"/vendors/new", `{"category":"Decor","name":"Phool Studio"}`, staff, 200)
	post(path+"/vendors/new", `{"category":"decor","name":"phool studio"}`, owner, 409)
	phool := list(owner)[0]
	post(path+"/vendors/"+phool.ID, `{"category":"Decor","name":"Phool Studio","notes":"Books early","revision":9}`, staff, 409)
	post(path+"/vendors/"+phool.ID, `{"category":"Decor","name":"Phool Studio","notes":"Books early","revision":1}`, staff, 200)
	post(otherPath+"/vendors/"+phool.ID, `{"category":"Decor","name":"Taken","revision":2}`, owner, 409)
	// Adding a vendor to a wedding can also add it to that list, without its prices.
	vendorBody := func(category, name, phone string, revision int) string {
		return fmt.Sprintf(`{"values":[%q,%q,"90000","","","","","","80000","Secret margin"],"phone":%q,"share":true,"revision":%d}`, category, name, phone, revision)
	}
	post(weddingRoot+source+"/finance/vendors/new", vendorBody("Catering", "Saffron Table", "98200 55501", 0), owner, 200)
	post(weddingRoot+source+"/finance/vendors/new", vendorBody("Decor", "Phool Studio", "98200 55502", 0), owner, 200)
	post(weddingRoot+source+"/finance/vendors/new", vendorBody("Decor", "Phool Studio", "11111 11111", 0), owner, 200)
	post(weddingRoot+personal+"/finance/vendors/new", vendorBody("Decor", "Personal vendor", "98200 55503", 0), owner, 200)
	var names []string
	for _, v := range list(staff) {
		names = append(names, v.Name+" "+v.Phone+" "+v.Notes)
	}
	if got := strings.Join(names, "; "); got != "Saffron Table 98200 55501 ; Phool Studio 98200 55502 Books early" {
		t.Fatalf("agency vendors: %s", got)
	}
	// Saving a vendor without a phone field keeps its number.
	var savedVendor string
	if err := db.QueryRowContext(ctx, "SELECT id FROM wedding_vendors WHERE wedding_id=$1 AND fields->>1='Saffron Table'", source).Scan(&savedVendor); err != nil {
		t.Fatal(err)
	}
	post(weddingRoot+source+"/finance/vendors/"+savedVendor, `{"values":["Catering","Saffron Table","95000","","","","","","",""],"revision":1}`, owner, 200)
	exec("INSERT INTO wedding_contracts (wedding_id,vendor_id,fields,value_paise) VALUES ($1,$2,'[\"\",\"\",\"\",\"\",\"\",\"\",\"\",\"\",\"\",\"\"]',9500000)", source, savedVendor)
	// Assigned staff without finance access see who the vendors are, never an amount.
	get(weddingRoot+source+"/finance", staff, 404)
	// Without the ids: a random one can hold the same digits as an amount.
	seen := regexp.MustCompile(`"id":"[0-9a-f-]{36}",`).ReplaceAllString(get(weddingRoot+source+"/vendor-contacts", staff, 200).Body.String(), "")
	if !strings.Contains(seen, `"name":"Saffron Table","phone":"98200 55501","booked":true`) || strings.Contains(seen, "9500") || strings.Contains(seen, "90000") || strings.Contains(seen, "margin") {
		t.Fatalf("vendor contacts for staff: %s", seen)
	}
	get(weddingRoot+source+"/vendor-contacts", outsider, 404)
	// A co-organizer who doesn't work for the agency on this wedding learns nothing new.
	exec("UPDATE wedding_memberships SET role='co-organizer',finance_access='none' WHERE wedding_id=$1 AND account_id=$2", unassigned, staff.id)
	exec("INSERT INTO wedding_vendors (wedding_id,fields) VALUES ($1,'[\"Decor\",\"Hidden vendor\"]')", unassigned)
	if got := strings.TrimSpace(get(weddingRoot+unassigned+"/vendor-contacts", staff, 200).Body.String()); got != "[]" {
		t.Fatalf("vendors shown without an assignment: %s", got)
	}
	exec("UPDATE wedding_memberships SET role='family' WHERE wedding_id=$1 AND account_id=$2", source, staff.id)
	get(weddingRoot+source+"/vendor-contacts", staff, 404)
	exec("UPDATE wedding_memberships SET role='co-organizer' WHERE wedding_id=$1 AND account_id=$2", source, staff.id)
	post(path+"/vendors/"+phool.ID+"/remove", `{"revision":3}`, staff, 404)
	post(path+"/vendors/"+phool.ID+"/remove", `{"revision":2}`, owner, 409)
	post(path+"/vendors/"+phool.ID+"/remove", `{"revision":3}`, owner, 204)
	if got := list(owner); len(got) != 1 {
		t.Fatalf("vendor not removed: %+v", got)
	}
	// A call sheet: staff without finance access make one, and its link tells the vendor nothing else.
	sheets := func(wedding string, who user) []callSheet {
		t.Helper()
		var list []callSheet
		decode(get(weddingRoot+wedding+"/call-sheets", who, 200), &list)
		return list
	}
	openSheet := func(url string, want int) string {
		t.Helper()
		_, token, _ := strings.Cut(url, "/call-sheet#")
		return post("/api/call-sheet", fmt.Sprintf(`{"token":%q}`, token), outsider, want).Body.String()
	}
	sheetPath := weddingRoot + source + "/call-sheets/" + savedVendor
	sheetBody := func(function, arrive string, revision int) string {
		return fmt.Sprintf(`{"functions":[{"id":%q,"arrive":%q}],"contactName":"Asha","contactPhone":"98200 55509","notes":"Use the service gate","revision":%d}`, function, arrive, revision)
	}
	exec(`INSERT INTO wedding_run_sheet (wedding_id,fields) VALUES
		($1,jsonb_build_array('2027-02-14','19:00','Lawn','Second course','','saffron table ','','','30 min','Internal remark')),
		($1,jsonb_build_array('2027-02-14','9:00 AM','Kitchen','Unload','','Saffron Table','','','','')),
		($1,jsonb_build_array('2027-02-14','20:00','Stage','Someone else','','Phool Studio','','','','')),
		($1,jsonb_build_array('2027-02-14','21:00','Stage','Nobody named','','','','','',''))`, source)
	post(sheetPath, sheetBody(event, "16:00", 0), outsider, 404)
	post(weddingRoot+unassigned+"/call-sheets/"+savedVendor, sheetBody(event, "16:00", 0), owner, 404)
	post(sheetPath, sheetBody(event, "4 pm", 0), staff, 422)
	post(sheetPath, sheetBody(savedVendor, "16:00", 0), staff, 409)
	if len(sheets(source, staff)) != 0 {
		t.Fatal("a refused call sheet was kept")
	}
	post(sheetPath, sheetBody(event, "16:00", 0), staff, 200)
	post(sheetPath, sheetBody(event, "17:00", 0), owner, 409)
	sheet := sheets(source, staff)
	if len(sheet) != 1 || sheet[0].VendorID != savedVendor || sheet[0].Revision != 1 || len(sheet[0].Functions) != 1 || sheet[0].Functions[0] != (callSheetFunction{event, "16:00"}) {
		t.Fatalf("saved call sheet: %+v", sheet)
	}
	page := openSheet(sheet[0].URL, 200)
	for _, want := range []string{`"wedding":"Source client"`, `"vendor":"Saffron Table"`, `"agency":{"name":"Agency One"}`, `"name":"Sangeet"`, `"arrive":"16:00"`, `"contactPhone":"98200 55509"`, "Use the service gate",
		`"activities":[{"date":"2027-02-14","time":"09:00","location":"Kitchen","activity":"Unload","duration":""},{"date":"2027-02-14","time":"19:00","location":"Lawn","activity":"Second course","duration":"30 min"}]`} {
		if !strings.Contains(page, want) {
			t.Fatalf("call sheet lacks %s: %s", want, page)
		}
	}
	for _, secret := range []string{"9500", "90000", "98200 55501", "Phool", "Someone else", "Internal remark", "Nobody named", "Review checklist", source, savedVendor} {
		if strings.Contains(page, secret) {
			t.Fatalf("call sheet shows %s: %s", secret, page)
		}
	}
	// An activity of a family-only function shows only when that function is on the sheet.
	puja := id(`INSERT INTO wedding_functions (wedding_id,name,starts_at,family_only) VALUES ($1,'Private puja',$2::timestamptz,true) RETURNING id`, source, start)
	exec(`INSERT INTO wedding_run_sheet (wedding_id,function_id,fields) VALUES
		($1,$2,jsonb_build_array('2027-02-14','01:00','Temple','Family prasad','','Saffron Table','','','','')),
		($1,$3,jsonb_build_array('2027-02-14','18:00','Hall','Chosen canapes','','Saffron Table','','','',''))`, source, puja, event)
	if page := openSheet(sheet[0].URL, 200); strings.Contains(page, "Temple") || strings.Contains(page, "Family prasad") || !strings.Contains(page, "Chosen canapes") {
		t.Fatalf("family-only activities on the call sheet: %s", page)
	}
	exec("DELETE FROM wedding_run_sheet WHERE wedding_id=$1 AND function_id IS NOT NULL", source)
	exec("DELETE FROM wedding_functions WHERE id=$1", puja)
	// Editing keeps the link. Stopping ends it, and sharing again makes a new one.
	post(sheetPath, sheetBody(event, "", 1), owner, 200)
	if next := sheets(source, owner); next[0].URL != sheet[0].URL || next[0].Functions[0].Arrive != "" {
		t.Fatalf("edited call sheet: %+v", next)
	}
	exec("UPDATE wedding_call_sheets SET updated_at=now()-interval '40 days' WHERE wedding_id=$1", source)
	openSheet(sheet[0].URL, 200)
	exec("UPDATE weddings SET wedding_date=wedding_date-30 WHERE id=$1", source)
	exec("UPDATE wedding_functions SET starts_at=starts_at-interval '30 days' WHERE wedding_id=$1", source)
	openSheet(sheet[0].URL, 404)
	if ended := sheets(source, owner); ended[0].URL != "" {
		t.Fatalf("expired call sheet still offers its link: %+v", ended)
	}
	exec("UPDATE weddings SET wedding_date=wedding_date+30 WHERE id=$1", source)
	exec("UPDATE wedding_functions SET starts_at=starts_at+interval '30 days' WHERE wedding_id=$1", source)
	openSheet(sheet[0].URL, 200)
	post(sheetPath+"/stop", `{}`, outsider, 404)
	post(sheetPath+"/stop", `{}`, staff, 204)
	openSheet(sheet[0].URL, 404)
	post(sheetPath, sheetBody(event, "15:00", 3), staff, 200)
	if again := sheets(source, staff); again[0].URL == sheet[0].URL || again[0].URL == "" {
		t.Fatalf("shared again: %+v", again)
	}
	openSheet(sheet[0].URL, 404)
	exec("UPDATE wedding_memberships SET role='family' WHERE wedding_id=$1 AND account_id=$2", source, staff.id)
	get(weddingRoot+source+"/call-sheets", staff, 404)
	post(sheetPath, sheetBody(event, "15:00", 4), staff, 404)
	exec("UPDATE wedding_memberships SET role='co-organizer' WHERE wedding_id=$1 AND account_id=$2", source, staff.id)
	exec("DELETE FROM wedding_run_sheet WHERE wedding_id=$1", source)
	// The agency's brand: the owner sets it, and guests see it only when the owner says so.
	logo := func(side int, shade uint8) string {
		t.Helper()
		picture := image.NewNRGBA(image.Rect(0, 0, side, 40))
		for i := range picture.Pix {
			picture.Pix[i] = shade
		}
		var file bytes.Buffer
		if err := png.Encode(&file, picture); err != nil {
			t.Fatal(err)
		}
		return base64.StdEncoding.EncodeToString(file.Bytes())
	}
	exec(`UPDATE wedding_functions SET family_only=false WHERE id=$1`, event)
	var schedule struct{ URL string }
	decode(post(weddingRoot+source+"/guest-rsvp/schedule", `{}`, owner, 201), &schedule)
	guestPage := func() string {
		t.Helper()
		_, token, _ := strings.Cut(schedule.URL, "/wedding-schedule#")
		return post("/api/guest-schedule", fmt.Sprintf(`{"token":%q}`, token), outsider, 200).Body.String()
	}
	post(path+"/brand", `{"color":"#7B2346","revision":0}`, staff, 404)
	post(path+"/brand", `{"color":"red","revision":0}`, owner, 422)
	post(path+"/brand", fmt.Sprintf(`{"logo":%q,"revision":0}`, base64.StdEncoding.EncodeToString([]byte("<svg onload=alert(1)>"))), owner, 422)
	post(path+"/brand", fmt.Sprintf(`{"logo":%q,"revision":0}`, logo(maxLogoSide+1, 9)), owner, 422)
	var brand professionalBrand
	decode(post(path+"/brand", fmt.Sprintf(`{"color":"#7B2346","logo":%q,"revision":0}`, logo(80, 200)), owner, 200), &brand)
	if brand.Color != "#7b2346" || !strings.HasPrefix(brand.LogoURL, "/media/logos/") || brand.Revision != 1 || brand.GuestPages {
		t.Fatalf("saved brand: %+v", brand)
	}
	if file := get(brand.LogoURL, outsider, 200); file.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("logo type: %v", file.Header())
	}
	if page := guestPage(); strings.Contains(page, "Agency One") || strings.Contains(page, brand.LogoURL) {
		t.Fatalf("guests see an agency that didn't choose it: %s", page)
	}
	shown := fmt.Sprintf(`"name":"Agency One","logoUrl":%q,"color":"#7b2346"`, brand.LogoURL)
	if page := openSheet(sheets(source, owner)[0].URL, 200); !strings.Contains(page, shown) {
		t.Fatalf("call sheet without the brand: %s", page)
	}
	for _, who := range []user{owner, staff} {
		if view := get(weddingRoot+source, who, 200).Body.String(); !strings.Contains(view, shown) {
			t.Fatalf("wedding without the brand: %s", view)
		}
	}
	post(path+"/brand", `{"color":"#7b2346","guestPages":true,"revision":0}`, owner, 409)
	post(path+"/brand", `{"color":"#7b2346","guestPages":true,"revision":1}`, owner, 200)
	if page := guestPage(); !strings.Contains(page, `"agency":{`+shown+`}`) {
		t.Fatalf("guest page without the brand: %s", page)
	}
	previous := brand.LogoURL
	decode(post(path+"/brand", fmt.Sprintf(`{"logo":%q,"guestPages":true,"revision":2}`, logo(80, 100)), owner, 200), &brand)
	if brand.LogoURL == previous || brand.Color != "" {
		t.Fatalf("replaced logo: %+v", brand)
	}
	get(previous, outsider, 404)
	decode(post(path+"/brand", `{"removeLogo":true,"revision":3}`, owner, 200), &brand)
	if brand.LogoURL != "" {
		t.Fatalf("removed logo: %+v", brand)
	}
	var staffDetail, ownerDetail professionalDetail
	decode(get(path, staff, 200), &staffDetail)
	decode(get(path, owner, 200), &ownerDetail)
	if staffDetail.Brand != nil || ownerDetail.Brand == nil || ownerDetail.Brand.Revision != 4 {
		t.Fatalf("brand settings: %+v %+v", staffDetail.Brand, ownerDetail.Brand)
	}
	exec("DELETE FROM professional_brands WHERE organization_id=$1", org)
	exec("DELETE FROM wedding_guest_schedule_links WHERE wedding_id=$1", source)
	exec(`UPDATE wedding_functions SET family_only=true WHERE id=$1`, event)
	exec("DELETE FROM wedding_contracts WHERE wedding_id=$1", source)
	exec("DELETE FROM wedding_vendors WHERE wedding_id=ANY(ARRAY[$1,$2,$3]::uuid[])", source, unassigned, personal)
	assignees := map[string]string{}
	for _, task := range ops(path, staff).Tasks {
		assignees[task.Title] = task.Assignee
		if task.Revision < 1 {
			t.Fatalf("task cannot be marked done without its revision: %+v", task)
		}
		if task.DueToday {
			t.Fatalf("task is not due today: %+v", task)
		}
	}
	if assignees["Review checklist"] != "Staff person" || assignees["Upcoming task"] != "" {
		t.Fatalf("task assignees: %v", assignees)
	}
	// Someone given a task before they can open the wedding is named, apart from those who can.
	waiting := id("INSERT INTO wedding_people (wedding_id,name) VALUES ($1,'Not here yet') RETURNING id", source)
	exec("UPDATE wedding_tasks SET assignee_id=$2 WHERE wedding_id=$1 AND title='Upcoming task'", source, waiting)
	for _, task := range ops(path, staff).Tasks {
		if want := map[string]string{"Upcoming task": "Not here yet"}[task.Title]; task.NotJoined != want || (want != "" && task.Assignee != "") {
			t.Fatalf("task waiting for someone to join: %+v", task)
		}
	}
	exec("UPDATE wedding_tasks SET assignee_id=NULL WHERE wedding_id=$1 AND title='Upcoming task'", source)
	exec("DELETE FROM wedding_people WHERE id=$1", waiting)
	exec("UPDATE wedding_tasks SET due_date=$2::date WHERE wedding_id=$1 AND title='Upcoming task'", source, today.Format(time.DateOnly))
	if d := ops(path, staff); len(d.Tasks) != 2 || !d.Tasks[1].DueToday || d.Tasks[1].Overdue {
		t.Fatalf("task due today: %+v", d.Tasks)
	}
	exec("UPDATE wedding_tasks SET due_date=$2::date WHERE wedding_id=$1 AND title='Upcoming task'", source, future)
	// A wedding is past once its date and everything scheduled are over; its overdue work stays listed.
	pastDate := func(date string) {
		t.Helper()
		exec("UPDATE weddings SET wedding_date=$2::date WHERE id=$1", source, date)
	}
	weddingDate := ops(path, staff).Projects[0].Date
	if ops(path, staff).Projects[0].Past {
		t.Fatal("upcoming wedding listed as past")
	}
	pastDate(today.AddDate(0, 0, -5).Format(time.DateOnly))
	if d := ops(path, staff); d.Projects[0].Past || len(d.Tasks) != 2 {
		t.Fatalf("wedding with an event still to come: %+v", d)
	}
	exec("UPDATE wedding_functions SET starts_at=starts_at-interval '60 days' WHERE wedding_id=$1", source)
	if d := ops(path, staff); !d.Projects[0].Past || len(d.Tasks) != 2 {
		t.Fatalf("past wedding: %+v", d)
	}
	exec("UPDATE wedding_functions SET starts_at=starts_at+interval '60 days' WHERE wedding_id=$1", source)
	pastDate(weddingDate)
	if d := ops(otherPath, owner); len(d.Projects) != 1 || d.Projects[0].ID != other {
		t.Fatalf("cross org operations: %+v", d)
	}
	var filtered professionalOperationsData
	decode(get(path+"/operations?project="+unassigned, staff, 200), &filtered)
	if len(filtered.Tasks) != 0 || len(filtered.Events) != 0 || len(filtered.Projects) != 1 {
		t.Fatal("project filter bypassed assignment")
	}

	draftPath := path + "/weddings/" + source + "/template-draft"
	get(draftPath, staff, 404)
	get(draftPath, outsider, 404)
	get(otherPath+"/weddings/"+source+"/template-draft", owner, 404)
	get(path+"/weddings/"+personal+"/template-draft", owner, 404)
	var draft professionalTemplateBody
	rec := get(draftPath, owner, 200)
	for _, secret := range []string{source, event, person, "Client venue confidential", "Source client", "Staff person", "assignee", "done"} {
		if strings.Contains(rec.Body.String(), secret) {
			t.Fatalf("template draft copied excluded data: %s", secret)
		}
	}
	decode(rec, &draft)
	if len(draft.Functions) != 1 || draft.Functions[0].DayOffset != -1 || draft.Functions[0].Time != "18:30" || !draft.Functions[0].FamilyOnly ||
		draft.Functions[0].Duration == nil || *draft.Functions[0].Duration != 90 || len(draft.Tasks) != 3 {
		t.Fatalf("unexpected template draft: %+v", draft)
	}
	for _, task := range draft.Tasks {
		if task.Title == "Review checklist" && (task.FunctionIndex == nil || *task.FunctionIndex != 0 || task.DueOffset == nil || *task.DueOffset != -3) {
			t.Fatalf("template task not remapped: %+v", task)
		}
	}
	payload := func(name string, revision int, body professionalTemplateBody, reviewed bool) string {
		t.Helper()
		data, err := json.Marshal(map[string]any{"name": name, "revision": revision, "contents": body, "reviewed": reviewed})
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	templates := path + "/templates"
	post(templates, payload("Standard", 0, draft, false), owner, 422)
	invalid := draft
	invalid.Tasks = append([]professionalTemplateTask{}, draft.Tasks...)
	badIndex := 99
	invalid.Tasks[0].FunctionIndex = &badIndex
	post(templates, payload("Invalid", 0, invalid, true), owner, 422)
	post(templates, payload("Standard", 0, draft, true), staff, 404)
	post(templates, payload("Standard", 0, draft, true), outsider, 404)
	var summary professionalTemplateSummary
	decode(post(templates, payload("Standard", 0, draft, true), owner, 201), &summary)
	if summary.ID == "" || summary.Revision != 1 || summary.TaskCount != 3 {
		t.Fatalf("template save failed: %+v", summary)
	}
	post(templates, payload("standard", 0, draft, true), owner, 409)
	get(templates+"/"+summary.ID, staff, 404)
	get(otherPath+"/templates/"+summary.ID, owner, 404)
	var detail professionalDetail
	decode(get(path, staff, 200), &detail)
	if len(detail.Templates) != 0 {
		t.Fatal("staff received owner template library")
	}
	decode(get(path, owner, 200), &detail)
	if len(detail.Templates) != 1 || detail.Templates[0].ID != summary.ID {
		t.Fatal("owner template library missing")
	}
	decode(post(templates+"/"+summary.ID, payload("Updated standard", 1, draft, true), owner, 200), &summary)
	if summary.Revision != 2 {
		t.Fatal("template revision not advanced")
	}
	post(templates+"/"+summary.ID, payload("Stale", 1, draft, true), owner, 409)
	post(templates+"/"+summary.ID+"/remove", `{"revision":1}`, owner, 409)
	post(otherPath+"/templates/"+summary.ID+"/remove", `{"revision":2}`, owner, 404)

	// Use only the existing test-mode pass and confirm all failed uses leave it untouched.
	exec("INSERT INTO family_passes (account_id,source,mode) VALUES ($1,$2,'test')", owner.id, prefix+"-pass")
	newDate := today.AddDate(0, 0, 40).Format(time.DateOnly)
	const key = "12345678-1234-4234-8234-123456789abc"
	create := func(rev int, confirmed bool) string {
		return fmt.Sprintf(`{"name":"New client","date":%q,"timeZone":"Asia/Calcutta","creationKey":%q,"templateId":%q,"templateRevision":%d,"useFamilyPass":%t}`, newDate, key, summary.ID, rev, confirmed)
	}
	post(path+"/weddings", create(2, false), owner, 422)
	post(path+"/weddings", create(1, true), owner, 409)
	post(otherPath+"/weddings", create(2, true), owner, 404)
	if count("SELECT count(*) FROM family_passes WHERE account_id=$1 AND consumed_at IS NOT NULL", owner.id) != 0 {
		t.Fatal("failed template use consumed pass")
	}
	var result map[string]string
	decode(post(path+"/weddings", create(2, true), owner, 201), &result)
	created := result["id"]
	if created == "" || created == source {
		t.Fatal("no new independent wedding")
	}
	if got := id("SELECT time_zone FROM weddings WHERE id=$1", created); got != "Asia/Kolkata" {
		t.Fatalf("template wedding timezone was not normalized: %s", got)
	}
	newEvent := id(`SELECT id FROM wedding_functions WHERE wedding_id=$1 AND name='Sangeet' AND family_only AND duration_minutes=90
		AND venue='' AND place_id IS NULL AND to_char(starts_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD HH24:MI')=$2`, created, today.AddDate(0, 0, 39).Format(time.DateOnly)+" 18:30")
	if newEvent == event {
		t.Fatal("source event ID reused")
	}
	if count("SELECT count(*) FROM wedding_tasks WHERE wedding_id=$1 AND NOT done AND assignee_id IS NULL AND claimed_by IS NULL AND NOT claimable", created) != 3 ||
		count("SELECT count(*) FROM wedding_tasks WHERE wedding_id=$1 AND function_id=$2 AND due_date=$3::date AND title='Review checklist'", created, newEvent, today.AddDate(0, 0, 37).Format(time.DateOnly)) != 1 {
		t.Fatal("task copy retained client state or wrong dates")
	}
	if count("SELECT count(*) FROM wedding_memberships WHERE wedding_id=$1", created) != 1 || count("SELECT count(*) FROM wedding_people WHERE wedding_id=$1", created) != 1 {
		t.Fatal("copied client memberships")
	}
	if count("SELECT count(*) FROM wedding_tasks WHERE wedding_id=$1 AND done", source) != 1 {
		t.Fatal("source client data changed")
	}
	post(templates+"/"+summary.ID+"/remove", `{"revision":2}`, owner, 204)
	get(templates+"/"+summary.ID, owner, 404)
	decode(post(path+"/weddings", create(2, true), owner, 200), &result)
	if result["id"] != created || count("SELECT count(*) FROM family_passes WHERE account_id=$1 AND consumed_at IS NOT NULL", owner.id) != 1 ||
		count("SELECT count(*) FROM wedding_tasks WHERE wedding_id=$1", created) != 3 {
		t.Fatal("retry after template deletion re-created data or redeemed pass")
	}
	// Refunded source is export-only, not available to the operational dashboard or template draft.
	exec("INSERT INTO family_passes (account_id,source,mode,wedding_id,consumed_at,revoked_at) VALUES ($1,$2,'test',$3,now(),now())", owner.id, prefix+"-refund", source)
	get(draftPath, owner, 404)
	if d := ops(path, staff); len(d.Projects) != 0 || len(d.Tasks) != 0 || len(d.Events) != 0 {
		t.Fatal("refunded wedding leaked in staff dashboard")
	}
	for _, p := range ops(path, owner).Projects {
		if p.ID == source {
			t.Fatal("export-only wedding leaked into live operations")
		}
	}
	post(path+"/staff/"+staff.id+"/remove", "{}", owner, 204)
	get(path+"/operations", staff, 404)
}
