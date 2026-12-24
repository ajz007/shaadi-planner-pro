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
	"slices"
	"strings"
	"testing"
	"time"
)

// CI prepares a disposable database using the actual merged invitation-reminder binary.
func TestProfessionalClientPortal(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_CLIENT_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_PROFESSIONAL_CLIENT_UPGRADE_DATABASE_URL to a dedicated version 48 test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var version int
	if err := db.QueryRowContext(ctx, "SELECT max(version) FROM workspace_migrations").Scan(&version); err != nil || version != 48 {
		t.Fatalf("expected v48 baseline: %d %v", version, err)
	}
	const origin = "https://planner.example.test"
	const root = "/api/workspace/professional/organizations/"
	const clientRoot = "/api/workspace/client-portals"
	const weddingRoot = "/api/workspace/weddings/"
	prefix := googleSubjectPrefix + "client-portal-test-" + workspaceSecret()[:8] + "-"
	legacy := &workspaceStore{db: db}
	type user struct {
		id, email string
		cookie    *http.Cookie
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
	newUser := func(name string, verified bool) user {
		t.Helper()
		subject := prefix + name
		if !verified {
			subject = "local:" + prefix + name
		}
		account, err := legacy.syncAccount(ctx, subject, name)
		account = requireWorkspaceID(t, account, err)
		email := strings.ToLower(name) + "-" + strings.ToLower(workspaceSecret()[:8]) + "@example.test"
		token := workspaceSecret()
		exec("UPDATE workspace_accounts SET google_email=$1 WHERE id=$2", email, account)
		exec("INSERT INTO workspace_sessions (token_hash,account_id,expires_at) VALUES ($1,$2,$3)", inviteHash(token), account, time.Now().Add(time.Hour))
		return user{account, email, &http.Cookie{Name: workspaceSessionCookie, Value: token}}
	}
	owner, staff, client, otherClient, outsider, local := newUser("Owner", true), newUser("Staff", true), newUser("Client", true), newUser("OtherClient", true), newUser("Outsider", true), newUser("Local", false)
	org := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Wedding company') RETURNING id", owner.id)
	otherOrg := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Other company') RETURNING id", owner.id)
	exec("INSERT INTO professional_organization_staff (organization_id,account_id) VALUES ($1,$2)", org, staff.id)
	zone, err := time.LoadLocation("Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	today := time.Now().In(zone)
	date := today.AddDate(0, 1, 0).Format(time.DateOnly)
	due := today.AddDate(0, 0, 2).Format(time.DateOnly)
	hiddenDue := today.AddDate(0, 0, 5).Format(time.DateOnly)
	wedding := func(name, organization, account string) string {
		t.Helper()
		w, err := createWorkspaceWedding(ctx, db, account, name, date, "Asia/Kolkata")
		w = requireWorkspaceID(t, w, err)
		if organization != "" {
			exec("INSERT INTO professional_organization_weddings (organization_id,wedding_id,creation_key) VALUES ($1,$2,gen_random_uuid())", organization, w)
		}
		return w
	}
	project := wedding("Internal client contract secret", org, owner.id)
	otherProject := wedding("Other confidential wedding", otherOrg, owner.id)
	personal := wedding("Personal family wedding", "", owner.id)
	clientPersonal := wedding("Client own wedding", "", client.id)
	// Seed a real invitation and reminder record using the already-applied
	// migration 048. Migration 049 must preserve the reminder, including
	// its delivery state and opt-out token hash, byte for byte.
	reminderOwner := newUser("ReminderOwner", true)
	legacy.invitationPack = true
	reminderWedding, err := legacy.createPlannedWedding(ctx, reminderOwner.id, "Reminder test wedding", date, "Asia/Kolkata",
		&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30", Template: "royal-scroll"}, true)
	reminderWedding = requireWorkspaceID(t, reminderWedding, err)
	legacy.invitationPack = false
	exec(`INSERT INTO invitation_reminders (wedding_id,account_id,asked_at,attempts,sent_at,stop_hash)
		VALUES ($1,$2,now()-interval '4 days',1,now()-interval '1 day',$3)`, reminderWedding, reminderOwner.id, inviteHash(prefix+"-reminder"))
	reminderBefore := id("SELECT row_to_json(r)::text FROM invitation_reminders r WHERE wedding_id=$1", reminderWedding)
	person := id("INSERT INTO wedding_people (wedding_id,name) VALUES ($1,'Internal staff person') RETURNING id", project)
	exec("INSERT INTO wedding_memberships (wedding_id,account_id,person_id,role) VALUES ($1,$2,$3,'co-organizer')", project, staff.id, person)
	exec("INSERT INTO professional_wedding_assignments (organization_id,wedding_id,account_id) VALUES ($1,$2,$3)", org, project, staff.id)
	task := id("INSERT INTO wedding_tasks (wedding_id,title,due_date,assignee_id) VALUES ($1,'Internal vendor price negotiation',$2::date,$3) RETURNING id", project, due, person)
	hiddenTask := id("INSERT INTO wedding_tasks (wedding_id,title,due_date,done) VALUES ($1,'Internal completed finance task',$2::date,true) RETURNING id", project, hiddenDue)
	unshared := id("INSERT INTO wedding_tasks (wedding_id,title) VALUES ($1,'Completely private task') RETURNING id", project)
	otherTask := id("INSERT INTO wedding_tasks (wedding_id,title) VALUES ($1,'Other agency task') RETURNING id", otherProject)
	event := id(`INSERT INTO wedding_functions (wedding_id,name,starts_at,venue,duration_minutes,family_only)
		VALUES ($1,'Internal private event',$2::timestamptz,'Secret venue address',90,true) RETURNING id`, project, date+" 18:00:00+05:30")
	otherEvent := id("INSERT INTO wedding_functions (wedding_id,name,starts_at) VALUES ($1,'Other event',now()) RETURNING id", otherProject)
	path := root + org + "/weddings/" + project + "/client-portal"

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
			t.Fatalf("%s %s got %d want %d: %s", method, path, rec.Code, want, rec.Body)
		}
		return rec
	}
	legacyMux := http.NewServeMux()
	(&workspaceHTTP{store: legacy, origin: origin}).Register(legacyMux)
	before := request(legacyMux, "GET", strings.TrimSuffix(weddingRoot, "/"), "", "", client.cookie, 200).Body.String()
	beforeOwner := request(legacyMux, "GET", weddingRoot+project, "", "", owner.cookie, 200).Body.String()
	request(legacyMux, "GET", weddingRoot+project, "", "", client.cookie, 404)
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	if err := db.QueryRowContext(ctx, "SELECT max(version) FROM workspace_migrations").Scan(&version); err != nil || version != 59 {
		t.Fatalf("expected v56 schema: %d %v", version, err)
	}
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	disabled := http.NewServeMux()
	(&workspaceHTTP{store: store, origin: origin, login: testWorkspaceLogin{prefix: prefix}}).Register(disabled)
	if reminderAfter := id("SELECT row_to_json(r)::text FROM invitation_reminders r WHERE wedding_id=$1", reminderWedding); reminderAfter != reminderBefore {
		t.Fatal("client portal migration changed existing invitation reminder record")
	}
	if after := request(disabled, "GET", strings.TrimSuffix(weddingRoot, "/"), "", "", client.cookie, 200).Body.String(); after != before {
		t.Fatal("migration changed legacy client wedding list")
	}
	if after := request(disabled, "GET", weddingRoot+project, "", "", owner.cookie, 200).Body.String(); after != beforeOwner {
		t.Fatal("migration changed existing wedding")
	}
	request(disabled, "GET", clientRoot, "", "", client.cookie, 404)

	mux := http.NewServeMux()
	(&workspaceHTTP{store: store, origin: origin, professionalPilot: true, login: testWorkspaceLogin{prefix: prefix}}).Register(mux)
	get := func(path string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		return request(mux, "GET", path, "", "", who.cookie, want)
	}
	post := func(path, body string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		return request(mux, "POST", path, body, origin, who.cookie, want)
	}
	decode := func(rec *httptest.ResponseRecorder, target any) {
		t.Helper()
		if err := json.Unmarshal(rec.Body.Bytes(), target); err != nil {
			t.Fatalf("invalid JSON: %v %s", err, rec.Body)
		}
	}
	home := func(who user) []clientPortalListItem {
		t.Helper()
		var items []clientPortalListItem
		decode(get(clientRoot, who, 200), &items)
		return items
	}
	settings := func() clientPortalSettings {
		t.Helper()
		var s clientPortalSettings
		decode(get(path, owner, 200), &s)
		return s
	}
	clientView := func(portal string, who user) clientPortalViewData {
		t.Helper()
		var v clientPortalViewData
		decode(get(clientRoot+"/"+portal, who, 200), &v)
		return v
	}

	// Sign-in return target is a fixed, pilot-only route, not an arbitrary redirect.
	loginReturn := func(mux *http.ServeMux, query, want string) {
		t.Helper()
		start := request(mux, "GET", "/auth/google/start"+query, "", "", nil, 303)
		var flow *http.Cookie
		for _, cookie := range start.Result().Cookies() {
			if cookie.Name == workspaceFlowCookie {
				flow = cookie
			}
		}
		if flow == nil {
			t.Fatal("missing login flow cookie")
		}
		u, err := url.Parse(start.Header().Get("Location"))
		if err != nil {
			t.Fatal(err)
		}
		callback := request(mux, "GET", "/auth/google/callback?state="+u.Query().Get("state")+"&code=PortalLoginTest", "", "", flow, 303)
		if callback.Header().Get("Location") != want {
			t.Fatalf("unexpected login return: %s", callback.Header().Get("Location"))
		}
	}
	loginReturn(mux, "?clientPortal=1", "/#client-portal")
	loginReturn(disabled, "?clientPortal=1", "/#workspace")
	loginReturn(mux, "?setup=1&clientPortal=1", "/#workspace/setup")

	request(mux, "GET", clientRoot, "", "", nil, 401)
	if s := settings(); s.Revision != 0 || s.Published || len(s.Tasks) != 3 || len(s.Events) != 1 {
		t.Fatalf("initial settings: %+v", s)
	}
	get(path, staff, 404)
	get(path, client, 404)
	get(root+otherOrg+"/weddings/"+project+"/client-portal", owner, 404)
	get(root+org+"/weddings/"+personal+"/client-portal", owner, 404)
	body := clientPortalContents{Milestones: []clientPortalMilestoneSelection{{TaskID: task, Label: "Confirm vendors", ShowDue: true}, {TaskID: hiddenTask, Label: "Planning kickoff", ShowDue: false}}, Events: []clientPortalEventSelection{{EventID: event, Label: "Sangeet"}}}
	payload := func(revision int, published, reviewed bool, contents clientPortalContents) string {
		t.Helper()
		b, err := json.Marshal(map[string]any{"title": "Our wedding", "update": "Preparations are on track.", "published": published, "reviewed": reviewed, "revision": revision, "contents": contents})
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	post(path, payload(0, true, false, body), owner, 422)
	post(path, payload(0, true, true, body), staff, 404)
	post(path, payload(0, true, true, body), outsider, 404)
	request(mux, "POST", path, payload(0, true, true, body), "https://different.example", owner.cookie, 403)
	bad := clientPortalContents{Milestones: []clientPortalMilestoneSelection{{TaskID: otherTask, Label: "Other task"}}, Events: []clientPortalEventSelection{{EventID: event, Label: "Event"}}}
	post(path, payload(0, true, true, bad), owner, 422)
	bad = clientPortalContents{Milestones: body.Milestones, Events: []clientPortalEventSelection{{EventID: otherEvent, Label: "Other event"}}}
	post(path, payload(0, true, true, bad), owner, 422)
	post(path, payload(0, false, false, body), owner, 200)
	post(path+"/invitations", fmt.Sprintf(`{"email":%q}`, client.email), owner, 422)
	if s := settings(); s.Revision != 1 || s.Published {
		t.Fatalf("draft not saved: %+v", s)
	}
	post(path, payload(1, true, true, body), owner, 200)
	post(path, payload(1, true, true, body), owner, 409)
	// The team sees which tasks the client's page shows; someone with the family role doesn't.
	sharedTasks := func() []string {
		t.Helper()
		var plan struct{ Tasks []workspaceTask }
		decode(get(weddingRoot+project, staff, 200), &plan)
		if len(plan.Tasks) == 0 {
			t.Fatal("staff see no tasks")
		}
		ids := []string{}
		for _, item := range plan.Tasks {
			if item.Shared {
				ids = append(ids, item.ID)
			}
		}
		return ids
	}
	if got := sharedTasks(); !slices.Equal(got, []string{task, hiddenTask}) {
		t.Fatalf("shared tasks: %v", got)
	}
	exec("UPDATE wedding_memberships SET role='family' WHERE wedding_id=$1 AND account_id=$2", project, staff.id)
	if got := sharedTasks(); len(got) != 0 {
		t.Fatalf("family member was told what the client sees: %v", got)
	}
	exec("UPDATE wedding_memberships SET role='co-organizer' WHERE wedding_id=$1 AND account_id=$2", project, staff.id)
	invite := func(who user) clientPortalInvite {
		t.Helper()
		var i clientPortalInvite
		decode(post(path+"/invitations", fmt.Sprintf(`{"email":%q}`, strings.ToUpper(who.email)), owner, 200), &i)
		return i
	}
	i := invite(client)
	if again := invite(client); again.ID != i.ID || again.State != "pending" {
		t.Fatal("pending invite was duplicated")
	}
	second := invite(otherClient)
	expired := id("SELECT id FROM professional_client_portal_invites WHERE id=$1", second.ID)
	exec("UPDATE professional_client_portal_invites SET expires_at=now()-interval '1 second' WHERE id=$1", expired)
	if len(home(otherClient)) != 0 {
		t.Fatal("expired invite surfaced")
	}
	post(clientRoot+"/invitations/"+expired+"/accept", "{}", otherClient, 404)
	if again := invite(otherClient); again.ID != second.ID || !again.ExpiresAt.After(time.Now()) {
		t.Fatal("expired invite not renewed")
	}
	localInvite := invite(local)
	if len(home(local)) != 0 {
		t.Fatal("unverified local identity received Google portal")
	}
	post(clientRoot+"/invitations/"+localInvite.ID+"/accept", "{}", local, 404)
	if len(home(outsider)) != 0 || len(home(staff)) != 0 {
		t.Fatal("uninvited party received a portal")
	}
	post(clientRoot+"/invitations/"+i.ID+"/accept", "{}", outsider, 404)
	list := home(client)
	if len(list) != 1 || list[0].Accepted || list[0].Title != "Our wedding" || list[0].InviteID != i.ID {
		t.Fatalf("unexpected pending portal: %+v", list)
	}
	portal := list[0].ID
	get(clientRoot+"/"+portal, client, 404)
	post(clientRoot+"/invitations/"+i.ID+"/accept", "{}", client, 200)
	post(clientRoot+"/invitations/"+i.ID+"/accept", "{}", client, 200)
	if again := invite(client); again.ID != i.ID || again.State != "accepted" {
		t.Fatal("repeat invitation reset accepted binding")
	}
	if list := home(client); len(list) != 1 || !list[0].Accepted {
		t.Fatal("accepted portal missing")
	}
	get(clientRoot+"/"+portal, outsider, 404)
	get(clientRoot+"/"+portal, staff, 404)
	get(clientRoot+"/"+portal, otherClient, 404)
	// Client-only access must never create any legacy wedding membership.
	get(weddingRoot+project, client, 404)
	get(weddingRoot+project+"/finance", client, 404)
	get(weddingRoot+project+"/guests", client, 404)
	get(root+org+"/operations", client, 404)
	get(weddingRoot+clientPersonal, client, 200)
	if count("SELECT count(*) FROM wedding_memberships WHERE wedding_id=$1 AND account_id=$2", project, client.id) != 0 {
		t.Fatal("client portal created wedding membership")
	}

	raw := get(clientRoot+"/"+portal, client, 200).Body.String()
	for _, secret := range []string{project, person, task, hiddenTask, unshared, event, otherTask, hiddenDue, "Internal client contract secret", "Internal vendor price negotiation", "Internal completed finance task", "Completely private task", "Internal private event", "Secret venue address", "Internal staff person", staff.email, client.email} {
		if strings.Contains(raw, secret) {
			t.Fatalf("client response leaked excluded value: %s", secret)
		}
	}
	v := clientView(portal, client)
	if v.Title != "Our wedding" || v.Update != "Preparations are on track." || len(v.Milestones) != 2 || v.Milestones[0].Done || v.Milestones[0].Due == nil || *v.Milestones[0].Due != due ||
		!v.Milestones[1].Done || v.Milestones[1].Due != nil || len(v.Events) != 1 || v.Events[0].Label != "Sangeet" || v.Events[0].LocalStart != date+" 18:00" {
		t.Fatalf("unexpected client portal: %+v", v)
	}
	exec("UPDATE wedding_tasks SET title='New confidential internal title',done=true WHERE id=$1", task)
	exec("UPDATE wedding_functions SET name='New internal event name',starts_at=$2::timestamptz WHERE id=$1", event, date+" 19:00:00+05:30")
	v = clientView(portal, client)
	if v.Milestones[0].Label != "Confirm vendors" || !v.Milestones[0].Done || v.Events[0].Label != "Sangeet" || v.Events[0].LocalStart != date+" 19:00" {
		t.Fatal("live status/timing not isolated from internal labels")
	}

	// The client gets the message's own date and the contact the owner entered. The owner can tell
	// which milestones changed since the message was checked, and checking it alters nothing the client sees.
	if v.MessageAt == nil || v.Contact != (clientPortalContact{}) {
		t.Fatalf("message date or contact: %v %+v", v.MessageAt, v.Contact)
	}
	messageAt := *v.MessageAt
	for _, bad := range []clientPortalContact{{Phone: "98100 00123"}, {Phone: "+91 javascript"}, {Email: "not-an-email"}} {
		contents := body
		contents.Contact = bad
		post(path, payload(2, true, true, contents), owner, 422)
	}
	post(path+"/message-checked", fmt.Sprintf(`{"done":[%q,%q]}`, task, hiddenTask), staff, 404)
	post(path+"/message-checked", `{"done":["nonsense"]}`, owner, 422)
	post(path+"/message-checked", `{}`, owner, 422)
	if s := settings(); s.MessageDone != nil {
		t.Fatalf("unchecked message: %v", s.MessageDone)
	}
	post(path+"/message-checked", fmt.Sprintf(`{"done":[%q,%q]}`, task, hiddenTask), owner, 204)
	if s := settings(); s.Revision != 2 || !slices.Equal(s.MessageDone, []string{task, hiddenTask}) || s.UpdatedAt == nil || !s.UpdatedAt.Equal(v.UpdatedAt) {
		t.Fatalf("message check: %+v", s)
	}
	exec("UPDATE professional_client_portals SET contents=jsonb_set(contents,'{contact}',$2) WHERE wedding_id=$1", project, `{"phone":"+91 98100 00123","email":"hello@example.test"}`)
	if v = clientView(portal, client); v.Contact.Phone != "+91 98100 00123" || v.Contact.Email != "hello@example.test" || !v.MessageAt.Equal(messageAt) {
		t.Fatalf("contact not shown: %+v", v)
	}
	if raw := get(clientRoot+"/"+portal, client, 200).Body.String(); strings.Contains(raw, task) || strings.Contains(raw, "messageDone") {
		t.Fatal("client response leaked the message check")
	}

	// Simulate an email address being reassigned to another Google subject.
	exec("UPDATE workspace_accounts SET google_email=$1 WHERE id=$2", client.email, outsider.id)
	if len(home(outsider)) != 0 {
		t.Fatal("recycled address inherited accepted invitation")
	}
	get(clientRoot+"/"+portal, outsider, 404)
	post(clientRoot+"/invitations/"+i.ID+"/accept", "{}", outsider, 404)
	exec("UPDATE workspace_accounts SET google_email='changed@example.test' WHERE id=$1", client.id)
	get(clientRoot+"/"+portal, client, 404)
	if len(home(client)) != 0 {
		t.Fatal("changed email retained portal")
	}
	exec("UPDATE workspace_accounts SET google_email=$1 WHERE id=$2", client.email, client.id)
	get(clientRoot+"/"+portal, client, 200)
	exec("DELETE FROM wedding_tasks WHERE id=$1", hiddenTask)
	if v := clientView(portal, client); len(v.Milestones) != 1 {
		t.Fatal("deleted task still visible")
	}
	post(path+"/unpublish", "{}", owner, 200)
	if got := sharedTasks(); len(got) != 0 {
		t.Fatalf("tasks still shared after unpublishing: %v", got)
	}
	get(clientRoot+"/"+portal, client, 404)
	if len(home(client)) != 0 {
		t.Fatal("unpublished portal still listed")
	}
	post(clientRoot+"/invitations/"+second.ID+"/accept", "{}", otherClient, 404)
	if s := settings(); s.Published || s.Revision != 3 {
		t.Fatal("unpublish failed with stale selection")
	}
	post(path, payload(3, true, true, body), owner, 422)
	body.Milestones = body.Milestones[:1]
	post(path, payload(3, true, true, body), owner, 200)
	// Saving the same words keeps their date; the page's own date moves on.
	if v = clientView(portal, client); !v.MessageAt.Equal(messageAt) || !v.UpdatedAt.After(messageAt) {
		t.Fatalf("message date after an unrelated save: %+v", v)
	}
	post(path+"/invitations/"+i.ID+"/revoke", "{}", staff, 404)
	post(path+"/invitations/"+i.ID+"/revoke", "{}", owner, 204)
	get(clientRoot+"/"+portal, client, 404)
	post(clientRoot+"/invitations/"+i.ID+"/accept", "{}", client, 404)
	if again := invite(client); again.ID != i.ID || again.State != "pending" {
		t.Fatal("revoked invitation not safely renewed")
	}
	post(clientRoot+"/invitations/"+i.ID+"/accept", "{}", client, 200)
	get(clientRoot+"/"+portal, client, 200)

	// Existing retention/refund rules immediately stop portal access.
	exec("INSERT INTO family_passes (account_id,source,mode,wedding_id,consumed_at,revoked_at) VALUES ($1,$2,'test',$3,now(),now())", owner.id, prefix+"-refund", project)
	get(clientRoot+"/"+portal, client, 404)
	if len(home(client)) != 0 {
		t.Fatal("refunded portal listed")
	}
	get(path, owner, 404)
	exec("DELETE FROM weddings WHERE id=$1", project)
	if count("SELECT count(*) FROM professional_client_portals WHERE id=$1", portal) != 0 || count("SELECT count(*) FROM professional_client_portal_invites WHERE portal_id=$1", portal) != 0 {
		t.Fatal("retention deletion left client grants")
	}
	get(weddingRoot+personal, owner, 200)
	get(weddingRoot+clientPersonal, client, 200)
}
