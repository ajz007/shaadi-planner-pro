package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestProfessionalPilotReviewUpgrade(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_REVIEW_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("requires disposable v52 database")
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
	if id("SELECT current_database()") != "shaadi_professional_review" || count("SELECT max(version) FROM workspace_migrations") != 52 {
		t.Fatal("expected disposable v52 database")
	}
	type user struct {
		id, email string
		cookie    *http.Cookie
	}
	newUser := func(name string, verified bool) user {
		subject := "local-test:" + name
		if verified {
			subject = googleSubjectPrefix + "review-" + name
		}
		email := name + "@example.test"
		account := id("INSERT INTO workspace_accounts(identity_subject,display_name,google_email) VALUES ($1,$2,$3) RETURNING id", subject, name, email)
		token := workspaceSecret()
		exec("INSERT INTO workspace_sessions (token_hash,account_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')", inviteHash(token), account)
		return user{account, email, &http.Cookie{Name: workspaceSessionCookie, Value: token}}
	}
	old, legacy, admin, applicant, other, local, paused, reconsider := newUser("old", true), newUser("legacy", true), newUser("admin", true), newUser("applicant", true), newUser("other", true), newUser("local", false), newUser("paused", true), newUser("reconsider", true)
	exec("INSERT INTO professional_pilot_requests(account_id,business_name,wedding_volume) VALUES ($1,'Old agency','6-15'),($2,'Legacy agency','1-5')", old.id, legacy.id)
	before := id("SELECT (to_jsonb(r)-'phone')::text FROM professional_pilot_requests r WHERE account_id=$1", old.id)
	exec("UPDATE workspace_sessions SET admin_email=$2 WHERE account_id=$1", admin.id, admin.email)
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	if count("SELECT max(version) FROM workspace_migrations") != 75 {
		t.Fatal("expected v55")
	}
	if err := store.migrate(ctx); err != nil {
		t.Fatal(err)
	}
	if count("SELECT count(*) FROM professional_pilot_requests WHERE phone<>''") != 0 {
		t.Fatal("an earlier request has a phone number")
	}
	if id("SELECT (to_jsonb(r)-'phone')::text FROM professional_pilot_requests r WHERE account_id=$1", old.id) != before ||
		count("SELECT count(*) FROM professional_pilot_mail") != 0 || count("SELECT count(*) FROM professional_pilot_decisions") != 0 {
		t.Fatal("migration altered requests or backfilled emails")
	}
	const origin = "https://planner.example.test"
	const root = "/api/workspace/professional"
	app := &workspaceHTTP{store: store, origin: origin, professionalPilot: true, professionalOnboarding: true, professionalPilotNotifications: true,
		professionalCreators: legacy.email, login: analyticsTestLogin{testWorkspaceLogin{prefix: googleSubjectPrefix + "review-login-"}}, adminEmail: admin.email}
	app.OfferPlannerKit(func(account string) string { return origin + "/planner-kit/" + account })
	mux := http.NewServeMux()
	app.Register(mux)
	app.RegisterAdmin(mux, nil)
	off := http.NewServeMux()
	oldApp := &workspaceHTTP{store: store, origin: origin, professionalPilot: true, professionalCreators: legacy.email, login: app.login, adminEmail: admin.email}
	oldApp.Register(off)
	oldApp.RegisterAdmin(off, nil)
	call := func(handler *http.ServeMux, method, path, body, from, contentType string, who user, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, origin+path, strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Origin", from)
		req.Header.Set("Content-Type", contentType)
		if who.cookie != nil {
			req.AddCookie(who.cookie)
		}
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s %s got %d want %d: %s", method, path, w.Code, want, w.Body)
		}
		return w
	}
	get := func(handler *http.ServeMux, path string, who user, want int) *httptest.ResponseRecorder {
		return call(handler, "GET", path, "", "", "", who, want)
	}
	post := func(handler *http.ServeMux, path, body string, who user, want int) *httptest.ResponseRecorder {
		return call(handler, "POST", path, body, origin, "application/json", who, want)
	}
	review := func(handler *http.ServeMux, target user, action, version, from string, who user, want int) *httptest.ResponseRecorder {
		return call(handler, "POST", "/admin/professional-pilot/"+target.id, url.Values{"action": {action}, "version": {version}}.Encode(), from, "application/x-www-form-urlencoded", who, want)
	}
	home := func(handler *http.ServeMux, who user) professionalHome {
		t.Helper()
		var h professionalHome
		if err := json.Unmarshal(get(handler, root, who, 200).Body.Bytes(), &h); err != nil {
			t.Fatal(err)
		}
		return h
	}
	status := func(who user, kind string) string {
		return id("SELECT status FROM professional_pilot_mail WHERE account_id=$1 AND kind=$2", who.id, kind)
	}
	request := `{"businessName":"Agency","weddingVolume":"6-15","contactConsent":true}`
	review(off, old, "approved", "0", origin, admin, 404)
	review(mux, old, "approved", "0", origin, user{}, 403)
	review(mux, old, "approved", "0", origin, other, 403)
	review(mux, old, "approved", "0", "https://other.example.test", admin, 403)
	review(mux, legacy, "rejected", "0", origin, admin, 409)
	post(mux, root+"/pilot-request", request, local, 403)
	if count("SELECT count(*) FROM professional_pilot_decisions") != 0 || count("SELECT count(*) FROM professional_pilot_mail") != 0 {
		t.Fatal("unauthorized action created data")
	}
	post(mux, root+"/pilot-request", request, applicant, 200)
	post(mux, root+"/pilot-request", request, applicant, 200)
	post(mux, root+"/pilot-request", `{"businessName":"Updated agency","weddingVolume":"16-30","contactConsent":true}`, applicant, 200)
	if count("SELECT count(*) FROM professional_pilot_mail WHERE account_id=$1", applicant.id) != 2 {
		t.Fatal("duplicate submission or edit duplicated notices")
	}
	if h := home(mux, applicant); h.CanCreate || h.PilotRequest == nil || h.PilotRequest.Status != "pending" {
		t.Fatalf("request granted access or missing state: %+v", h)
	}
	if home(mux, other).PilotRequest != nil {
		t.Fatal("other account saw request")
	}
	post(mux, root+"/organizations", `{"name":"No access"}`, applicant, 403)
	review(mux, old, "notify", "0", origin, admin, 303)
	review(mux, old, "notify", "0", origin, admin, 303)
	if count("SELECT count(*) FROM professional_pilot_mail") != 4 {
		t.Fatal("existing request manual queue not idempotent")
	}
	var sent []string
	fake := func(ctx context.Context, address, subject, body, html string) (bool, error) {
		if !strings.Contains(body, origin) || strings.Contains(body, "razorpay_order") {
			t.Fatalf("invalid notification body: %s", body)
		}
		if approval := strings.Contains(subject, "approved"); approval != strings.Contains(html, origin+"/#professional") {
			t.Fatalf("only the approval has a formatted page: %s", subject)
		}
		sent = append(sent, address+"|"+subject+"|"+body)
		return false, nil
	}
	drain := func() {
		t.Helper()
		for range 30 {
			worked, err := app.sendProfessionalPilotMail(ctx, fake)
			if err != nil {
				t.Fatal(err)
			}
			if !worked {
				return
			}
		}
		t.Fatal("queue did not drain")
	}
	drain()
	if len(sent) != 4 || status(old, "admin_request") != "sent" || status(applicant, "applicant_received") != "sent" {
		t.Fatalf("expected original notifications: %d", len(sent))
	}
	adminMails := 0
	for _, body := range sent {
		if strings.HasPrefix(body, admin.email+"|") {
			adminMails++
			if !strings.Contains(body, "/admin/requests") {
				t.Fatal("admin notification missing review link")
			}
		}
	}
	if adminMails != 2 {
		t.Fatalf("expected two admin notices, got %d", adminMails)
	}
	review(mux, old, "notify", "0", origin, admin, 303)
	drain()
	if len(sent) != 4 {
		t.Fatal("sent notifications were resent")
	}
	review(mux, applicant, "approved", "0", origin, admin, 303)
	review(mux, applicant, "approved", "0", origin, admin, 303)
	if count("SELECT count(*) FROM professional_pilot_decisions WHERE account_id=$1", applicant.id) != 1 {
		t.Fatal("duplicate approval")
	}
	if h := home(mux, applicant); !h.CanCreate || h.PilotRequest.Status != "approved" {
		t.Fatalf("approved applicant %+v", h)
	}
	for _, who := range []user{applicant, other, old} {
		if got, want := home(mux, who).KitLink != "", who.id == applicant.id; got != want {
			t.Fatalf("Excel download offered to %s: %t", who.email, got)
		}
	}
	approvedVersion := id("SELECT id::text FROM professional_pilot_decisions WHERE account_id=$1", applicant.id)
	review(mux, applicant, "rejected", approvedVersion, origin, admin, 409)
	post(mux, root+"/organizations", `{"name":"Approved agency"}`, applicant, 200)
	// Pausing new onboarding does not revoke prior creators or existing access.
	post(off, root+"/organizations", `{"name":"Second approved agency"}`, applicant, 200)
	if home(off, applicant).KitLink != "" || home(mux, applicant).KitLink == "" {
		t.Fatal("an owner's Excel download needs the shop's files")
	}
	if !home(off, legacy).CanCreate || !home(off, applicant).CanCreate {
		t.Fatal("flag pause revoked creator permission")
	}
	if count("SELECT count(*) FROM professional_credit_grants") != 0 {
		t.Fatal("approval granted credit")
	}
	drain()
	if status(applicant, "applicant_approved") != "sent" || len(sent) != 5 {
		t.Fatal("approval mail not sent exactly once")
	}
	if !strings.HasPrefix(sent[4], applicant.email+"|") || !strings.Contains(sent[4], "/#professional") {
		t.Fatal("approval notification wrong recipient/link")
	}

	review(mux, old, "rejected", "0", origin, admin, 303)
	rejectedVersion := id("SELECT id::text FROM professional_pilot_decisions WHERE account_id=$1", old.id)
	if h := home(mux, old); h.CanCreate || h.PilotRequest.Status != "rejected" {
		t.Fatalf("rejected applicant %+v", h)
	}
	post(mux, root+"/organizations", `{"name":"Rejected agency"}`, old, 403)
	review(mux, old, "approved", "0", origin, admin, 409)
	drain()
	if status(old, "applicant_rejected") != "sent" {
		t.Fatal("rejection update not sent")
	}
	review(mux, old, "approved", rejectedVersion, origin, admin, 303)
	if count("SELECT count(*) FROM professional_pilot_decisions WHERE account_id=$1", old.id) != 2 || !home(mux, old).CanCreate {
		t.Fatal("reconsideration lost history or access")
	}
	drain()
	if status(old, "applicant_approved") != "sent" {
		t.Fatal("reconsideration approval missing")
	}
	// If reconsidered before a rejection email is claimed, never send stale rejection.
	post(mux, root+"/pilot-request", request, reconsider, 200)
	review(mux, reconsider, "rejected", "0", origin, admin, 303)
	v := id("SELECT id::text FROM professional_pilot_decisions WHERE account_id=$1", reconsider.id)
	review(mux, reconsider, "approved", v, origin, admin, 303)
	drain()
	if status(reconsider, "applicant_rejected") != "cancelled" {
		t.Fatal("stale rejection was not cancelled")
	}

	app.professionalPilotNotifications = false
	post(mux, root+"/pilot-request", request, paused, 200)
	if count("SELECT count(*) FROM professional_pilot_mail WHERE account_id=$1", paused.id) != 0 {
		t.Fatal("disabled notifications queued email")
	}
	review(mux, paused, "notify", "0", origin, admin, 409)
	app.professionalPilotNotifications = true
	review(mux, paused, "notify", "0", origin, admin, 303)
	// Known SES refusal: retry safely after delay. Unknown transport failure:
	// never automatically retry. A manual notify does not reset it either.
	worked, err := app.sendProfessionalPilotMail(ctx, func(context.Context, string, string, string, string) (bool, error) {
		return true, errors.New("refused")
	})
	if !worked || err == nil || status(paused, "admin_request") != "pending" || count("SELECT attempts FROM professional_pilot_mail WHERE account_id=$1 AND kind='admin_request'", paused.id) != 1 {
		t.Fatal("known refusal was not requeued")
	}
	worked, err = app.sendProfessionalPilotMail(ctx, func(context.Context, string, string, string, string) (bool, error) {
		return false, errors.New("ambiguous")
	})
	if !worked || err == nil || status(paused, "applicant_received") != "uncertain" {
		t.Fatal("ambiguous delivery retried")
	}
	review(mux, paused, "notify", "0", origin, admin, 303)
	if status(paused, "applicant_received") != "uncertain" {
		t.Fatal("admin retry reset uncertain delivery")
	}
	exec("UPDATE professional_pilot_mail SET due_at=now()-interval '1 second' WHERE account_id=$1 AND kind='admin_request'", paused.id)
	// Exhaust known refusals, then explicitly retry the definitive failure.
	for attempt := 2; attempt <= 3; attempt++ {
		worked, err = app.sendProfessionalPilotMail(ctx, func(context.Context, string, string, string, string) (bool, error) {
			return true, errors.New("refused")
		})
		if !worked || err == nil {
			t.Fatal("missing retry")
		}
		if attempt == 2 {
			exec("UPDATE professional_pilot_mail SET due_at=now()-interval '1 second' WHERE account_id=$1 AND kind='admin_request'", paused.id)
		}
	}
	if status(paused, "admin_request") != "failed" {
		t.Fatal("definite failure did not stop at retry limit")
	}
	review(mux, paused, "notify", "0", origin, admin, 303)
	if status(paused, "admin_request") != "pending" || count("SELECT attempts FROM professional_pilot_mail WHERE account_id=$1 AND kind='admin_request'", paused.id) != 0 {
		t.Fatal("manual retry did not reset definitive failure")
	}
	// Two workers cannot claim the same logical item.
	started, release := make(chan struct{}), make(chan struct{})
	var wg sync.WaitGroup
	wg.Add(1)
	var firstErr error
	go func() {
		defer wg.Done()
		_, firstErr = app.sendProfessionalPilotMail(ctx, func(context.Context, string, string, string, string) (bool, error) {
			close(started)
			<-release
			return false, nil
		})
	}()
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		close(release)
		wg.Wait()
		t.Fatal("worker did not claim")
	}
	worked2, err2 := app.sendProfessionalPilotMail(ctx, func(context.Context, string, string, string, string) (bool, error) {
		return false, errors.New("duplicate claim")
	})
	close(release)
	wg.Wait()
	if worked2 || err2 != nil || firstErr != nil || status(paused, "admin_request") != "sent" {
		t.Fatalf("concurrent send duplicate: %t %v %v", worked2, err2, firstErr)
	}
	// Model a crash after a claim, where SES may have accepted the message.
	exec("UPDATE professional_pilot_mail SET status='sending',claimed_at=now()-interval '11 minutes' WHERE account_id=$1 AND kind='applicant_received'", paused.id)
	if err := app.recoverProfessionalPilotMail(ctx); err != nil {
		t.Fatal(err)
	}
	if status(paused, "applicant_received") != "uncertain" {
		t.Fatal("stale send was not marked uncertain")
	}
	// One free wedding for each planner, once they have an agency.
	freeCredits := func(who user) int {
		return count(`SELECT count(*) FROM professional_wedding_credits c JOIN professional_credit_grants g ON g.id=c.grant_id
   JOIN professional_organizations o ON o.id=g.organization_id WHERE o.owner_account_id=$1 AND g.mode='live' AND g.kind='complimentary' AND g.quantity=1`, who.id)
	}
	const giveButton = "Give a free wedding</button>"
	review(mux, applicant, "free-wedding", approvedVersion, origin, admin, 409)
	if strings.Contains(get(mux, "/admin/requests", admin, 200).Body.String(), giveButton) {
		t.Fatal("free wedding offered while credits are off")
	}
	app.professionalCreditMode = "live"
	if strings.Count(get(mux, "/admin/requests", admin, 200).Body.String(), giveButton) != 1 {
		t.Fatal("free wedding must be offered only to the planner with an agency")
	}
	review(mux, applicant, "free-wedding", approvedVersion, origin, user{}, 403)
	review(mux, applicant, "free-wedding", approvedVersion, origin, applicant, 403)
	review(mux, applicant, "free-wedding", approvedVersion, "https://other.example.test", admin, 403)
	review(mux, paused, "free-wedding", "0", origin, admin, 409)
	if count("SELECT count(*) FROM professional_credit_grants") != 0 {
		t.Fatal("refused request gave a free wedding")
	}
	var gifts sync.WaitGroup
	for range 5 {
		gifts.Add(1)
		go func() {
			defer gifts.Done()
			req := httptest.NewRequest("POST", origin+"/admin/professional-pilot/"+applicant.id, strings.NewReader("action=free-wedding&version="+approvedVersion)).WithContext(ctx)
			req.Header.Set("Origin", origin)
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
			req.AddCookie(admin.cookie)
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, req)
			if w.Code != 303 {
				t.Errorf("free wedding got %d: %s", w.Code, w.Body)
			}
		}()
	}
	gifts.Wait()
	if freeCredits(applicant) != 1 || count("SELECT count(*) FROM professional_credit_grants") != 1 {
		t.Fatal("repeated taps must give exactly one free wedding")
	}
	given := get(mux, "/admin/requests?pilot=free-wedding", admin, 200).Body.String()
	if strings.Contains(given, giveButton) || !strings.Contains(given, "Free weddings: 1 given, 0 used") || !strings.Contains(given, "Free wedding given.") {
		t.Fatal("admin page doesn't show the free wedding")
	}
	// The operator's command still works beside it.
	org := id("SELECT organization_id FROM professional_credit_grants")
	if _, created, err := GrantProfessionalCredits(ctx, connection, "live", org, "PILOT-9", 2); err != nil || !created {
		t.Fatalf("operator grant: %t %v", created, err)
	}
	if !strings.Contains(get(mux, "/admin/requests", admin, 200).Body.String(), "Free weddings: 3 given, 0 used") {
		t.Fatal("operator credits missing from the count")
	}
	// A planner's first organization comes with the free wedding, once.
	exec("INSERT INTO professional_pilot_decisions(account_id,decision,reviewed_by) VALUES ($1,'approved',$2)", paused.id, admin.id)
	var opening sync.WaitGroup
	for n := range 6 {
		opening.Add(1)
		go func() {
			defer opening.Done()
			req := httptest.NewRequest("POST", origin+root+"/organizations", strings.NewReader(fmt.Sprintf(`{"name":"New agency %d"}`, n%3))).WithContext(ctx)
			req.Header.Set("Origin", origin)
			req.Header.Set("Content-Type", "application/json")
			req.AddCookie(paused.cookie)
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, req)
			if w.Code != 200 {
				t.Errorf("organization got %d: %s", w.Code, w.Body)
			}
		}()
	}
	opening.Wait()
	if count("SELECT count(*) FROM professional_organizations WHERE owner_account_id=$1", paused.id) != 3 || freeCredits(paused) != 1 {
		t.Fatal("a planner must get exactly one free wedding with their first organization")
	}
	review(mux, paused, "free-wedding", id("SELECT max(id)::text FROM professional_pilot_decisions WHERE account_id=$1", paused.id), origin, admin, 303)
	if freeCredits(paused) != 1 {
		t.Fatal("the button gave a second free wedding")
	}
	// An owner from before this gets no automatic credit with another organization.
	exec("INSERT INTO professional_organizations(owner_account_id,name) VALUES ($1,'Earlier agency')", reconsider.id)
	post(mux, root+"/organizations", `{"name":"Later agency"}`, reconsider, 200)
	if freeCredits(reconsider) != 0 {
		t.Fatal("a later organization got the first-organization credit")
	}
	app.professionalCreditMode = ""
	post(mux, root+"/organizations", `{"name":"Credits off agency"}`, old, 200)
	if freeCredits(old) != 0 {
		t.Fatal("free wedding added while credits are off")
	}
	app.professionalCreditMode = "live"
	// Their owner adds it from the agency page instead, once across all their agencies.
	credits := func(who user, org string) professionalCreditStatus {
		t.Helper()
		var detail professionalDetail
		if err := json.Unmarshal(get(mux, root+"/organizations/"+org, who, 200).Body.Bytes(), &detail); err != nil || detail.Credits == nil {
			t.Fatalf("no credits: %v", err)
		}
		return *detail.Credits
	}
	claim := func(org string) string { return root + "/organizations/" + org + "/free-wedding" }
	agency := func(who user, name string) string {
		return id("SELECT id FROM professional_organizations WHERE owner_account_id=$1 AND name=$2", who.id, name)
	}
	earlier, later := agency(reconsider, "Earlier agency"), agency(reconsider, "Later agency")
	if !credits(reconsider, earlier).FreeWedding || !credits(reconsider, later).FreeWedding {
		t.Fatal("free wedding not offered to an earlier agency")
	}
	post(mux, claim(earlier), "{}", other, 403)
	post(mux, claim(earlier), "{}", paused, 404)
	call(mux, "POST", claim(earlier), "{}", "https://other.example.test", "application/json", reconsider, 403)
	post(mux, claim(agency(paused, "New agency 1")), "{}", paused, 409)
	post(mux, claim(org), "{}", applicant, 409)
	if freeCredits(reconsider) != 0 || freeCredits(paused) != 1 {
		t.Fatal("refused claim gave a free wedding")
	}
	var claims sync.WaitGroup
	for n := range 6 {
		claims.Add(1)
		go func() {
			defer claims.Done()
			req := httptest.NewRequest("POST", origin+claim([]string{earlier, later}[n%2]), strings.NewReader("{}")).WithContext(ctx)
			req.Header.Set("Origin", origin)
			req.Header.Set("Content-Type", "application/json")
			req.AddCookie(reconsider.cookie)
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, req)
			if w.Code != 204 && w.Code != 409 {
				t.Errorf("claim got %d: %s", w.Code, w.Body)
			}
		}()
	}
	claims.Wait()
	if freeCredits(reconsider) != 1 {
		t.Fatal("claims must give exactly one free wedding")
	}
	holds, waits, held := earlier, later, "Earlier agency"
	if credits(reconsider, earlier).Available == 0 {
		holds, waits, held = later, earlier, "Later agency"
	}
	if got := credits(reconsider, holds); got.Available != 1 || got.FreeWedding || got.FreeWeddingIn != "" {
		t.Fatalf("claimed credit: %+v", got)
	}
	if got := credits(reconsider, waits); got.Available != 0 || got.FreeWedding || got.FreeWeddingIn != held {
		t.Fatalf("other agency: %+v", got)
	}
	app.professionalCreditMode = ""
	post(mux, claim(agency(old, "Credits off agency")), "{}", old, 404)
	app.professionalCreditMode = "live"
	// Existing user/admin isolation and review history are visible only to admin.
	denied := get(mux, "/admin/requests", other, 403)
	if strings.Contains(denied.Body.String(), old.email) {
		t.Fatal("application email leaked")
	}
	page := get(mux, "/admin/requests?pilot=reviewed", admin, 200).Body.String()
	for _, text := range []string{"Professional pilot requests", "Pilot decision saved.", "Old agency", "approved", "rejected", "uncertain", "Queue missing / retry failed email", fmt.Sprintf("/admin/professional-pilot/%s", paused.id)} {
		if !strings.Contains(page, text) {
			t.Fatalf("admin queue missing %q", text)
		}
	}
}
