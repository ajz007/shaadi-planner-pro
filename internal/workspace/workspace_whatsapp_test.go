package workspace

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestWhatsAppDigits(t *testing.T) {
	// The same answers as whatsappDigits in web/scripts/guest-search.test.mjs.
	for phone, want := range map[string]string{
		"98765 43210": "919876543210", "+91 98765-43210": "919876543210", "09876543210": "919876543210", "919876543210": "919876543210",
		"0091 98765 43210": "919876543210", "+91 098765 43210": "919876543210", "+91 (0) 98765 43210": "919876543210",
		"+44 (0)20 7946 0958": "442079460958", "+1 415 555 0123": "14155550123", "0044 7700 900123": "447700900123",
		"": "", "12345": "", "4155550123": "", "+123": "", "044 2345 6789": "", "+1234567890123456": "",
	} {
		if got := whatsappDigits(phone); got != want {
			t.Errorf("%q: got %q, want %q", phone, got, want)
		}
	}
}

func TestWhatsAppSettings(t *testing.T) {
	settings := map[string]string{"PHONE_NUMBER_ID": "106540352242922", "ACCESS_TOKEN": "token", "APP_SECRET": "secret", "VERIFY_TOKEN": "0123456789abcdef"}
	read := func(name string) string { return settings[strings.TrimPrefix(name, "SHAADI_WHATSAPP_")] }
	got, err := configureWhatsApp(read)
	if err != nil || got.dailyLimit != 250 || got.invite != "wedding_rsvp_invite" || got.language != "en" || len(got.senders) != 0 {
		t.Fatalf("defaults: %+v, %v", got, err)
	}
	settings["SENDERS"] = " Planner@Example.com, nonsense ,"
	if got, err = configureWhatsApp(read); err != nil || len(got.senders) != 1 || !got.senders["planner@example.com"] {
		t.Fatalf("senders: %+v, %v", got, err)
	}
	for name, bad := range map[string]string{"PHONE_NUMBER_ID": "+91 96531", "ACCESS_TOKEN": "", "APP_SECRET": "", "VERIFY_TOKEN": "short",
		"API_VERSION": "../v1", "INVITE_TEMPLATE": "Has Spaces", "TEMPLATE_LANGUAGE": "english", "DAILY_LIMIT": "0"} {
		was := settings[name]
		settings[name] = bad
		if _, err := configureWhatsApp(read); err == nil {
			t.Errorf("%s=%q was accepted", name, bad)
		} else if strings.Contains(err.Error(), "secret") && !strings.Contains(err.Error(), "SECRET") {
			t.Errorf("%s: the error shows a value: %v", name, err)
		}
		settings[name] = was
	}
}

type fakeMeta struct {
	sent   []map[string]any
	status int
	answer string
}

func (m *fakeMeta) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	var payload map[string]any
	_ = json.NewDecoder(r.Body).Decode(&payload)
	if r.URL.Path != "/v26.0/1234567/messages" || r.Header.Get("Authorization") != "Bearer token" {
		w.WriteHeader(http.StatusTeapot)
		return
	}
	if m.status != 0 {
		w.WriteHeader(m.status)
		_, _ = io.WriteString(w, m.answer)
		return
	}
	m.sent = append(m.sent, payload)
	fmt.Fprintf(w, `{"messages":[{"id":"wamid.%s"}]}`, payload["biz_opaque_callback_data"])
}

func TestWhatsAppRSVP(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := store.db.ExecContext(ctx, query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	value := func(query string, args ...any) string {
		t.Helper()
		var value string
		if err := store.db.QueryRowContext(ctx, query, args...).Scan(&value); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
		return value
	}
	prefix := "whatsapp-test:" + workspaceSecret() + ":"
	account := func(name, email string) string {
		return value("INSERT INTO workspace_accounts (identity_subject,display_name,google_email) VALUES ($1,$2,$3) RETURNING id", prefix+name, name, email)
	}
	exec("DELETE FROM whatsapp_messages")
	exec("DELETE FROM whatsapp_opt_outs")
	owner, stranger := account("owner", "Planner@example.com"), account("stranger", "stranger@example.com")
	wedding, err := store.createWedding(ctx, owner, "Aarav\nweds   Meera", time.Now().AddDate(0, 6, 0).Format(time.DateOnly), "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, query := range []string{"DELETE FROM weddings WHERE id::text=$1", "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1||'%'"} {
			argument := wedding
			if strings.Contains(query, "accounts") {
				argument = prefix
			}
			if _, err := store.db.ExecContext(cleanup, query, argument); err != nil {
				t.Error(err)
			}
		}
	}()
	function := func(name string, day int, family bool) string {
		return value("INSERT INTO wedding_functions (wedding_id,name,venue,starts_at,family_only) VALUES ($1,$2,'',now()+make_interval(days=>$3),$4) RETURNING id", wedding, name, day, family)
	}
	haldi, reception, private := function("Haldi", 180, false), function("Reception", 181, false), function("Family lunch", 179, true)
	number := 0
	household := func(label, phone string) (link, first, second string) {
		number++
		link = value("INSERT INTO wedding_rsvp_links (wedding_id,label,token_hash,expires_at) VALUES ($1,$2,$3,now()+interval '200 days') RETURNING id",
			wedding, label, inviteHash(workspaceSecret()))
		guests := []string{}
		for index, name := range []string{"A " + label, "B " + label} {
			guest := value("INSERT INTO wedding_guests (wedding_id,workbook_id,name,household,phone) VALUES ($1,$2,$3,$4,$5) RETURNING id",
				wedding, fmt.Sprintf("G%d-%d", number, index), name, label, map[bool]string{true: phone}[index == 0])
			guests = append(guests, guest)
			for _, fn := range []string{haldi, reception, private} {
				exec("INSERT INTO wedding_rsvp_invitations (wedding_id,link_id,guest_id,function_id) VALUES ($1,$2,$3,$4)", wedding, link, guest, fn)
			}
		}
		return link, guests[0], guests[1]
	}
	meta := &fakeMeta{}
	server := httptest.NewServer(meta)
	defer server.Close()
	settings := &whatsappRSVP{graph: server.URL, version: "v26.0", phoneID: "1234567", token: "token", appSecret: "secret", verifyToken: "0123456789abcdef",
		invite: "wedding_rsvp_invite", reminder: "wedding_rsvp_reminder", language: "en", senders: map[string]bool{"planner@example.com": true},
		dailyLimit: 250, client: server.Client(), anyHour: true}
	app := &workspaceHTTP{store: store, origin: "https://planner.example", whatsapp: settings}

	call := func(handler workspaceRequest, actor, method, body string, status int) map[string]any {
		t.Helper()
		r := httptest.NewRequest(method, "/", strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		r.SetPathValue("wedding", wedding)
		w := httptest.NewRecorder()
		handler(w, r, actor)
		if w.Code != status {
			t.Fatalf("%s: got %d, want %d: %s", body, w.Code, status, w.Body)
		}
		var answer map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &answer)
		return answer
	}
	send := func(remind bool, links ...string) map[string]any {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"links": links, "consent": true, "remind": remind})
		return call(app.sendWhatsAppInvites, owner, http.MethodPost, string(body), http.StatusAccepted)
	}
	work := func() (count int) {
		t.Helper()
		for {
			worked, err := app.sendWhatsAppMessage(ctx)
			if err != nil {
				t.Fatal(err)
			}
			if !worked {
				return count
			}
			count++
		}
	}
	webhook := func(secret, value string, status int) {
		t.Helper()
		body := `{"object":"whatsapp_business_account","entry":[{"id":"1","changes":[{"field":"messages","value":` + value + `}]}]}`
		sum := hmac.New(sha256.New, []byte(secret))
		sum.Write([]byte(body))
		r := httptest.NewRequest(http.MethodPost, "/api/whatsapp/webhook", strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("X-Hub-Signature-256", "sha256="+hex.EncodeToString(sum.Sum(nil)))
		w := httptest.NewRecorder()
		app.whatsappWebhook(w, r)
		if w.Code != status {
			t.Fatalf("webhook: got %d, want %d: %s", w.Code, status, w.Body)
		}
	}
	inbound := 0
	from := func(phone, content string, at time.Time) string {
		inbound++
		return fmt.Sprintf(`{"metadata":{"phone_number_id":"1234567"},"messages":[{"id":"in.%s.%d","from":"%s","timestamp":"%d",%s}]}`, prefix, inbound, phone, at.Unix(), content)
	}
	press := func(answer, message string) string {
		return `"type":"button","button":{"text":"x","payload":"rsvp:` + answer + `:` + message + `"}`
	}
	text := func(words string) string { return `"type":"text","text":{"body":"` + words + `"}` }
	update := func(message, status string, code int) {
		t.Helper()
		webhook("secret", fmt.Sprintf(`{"metadata":{"phone_number_id":"1234567"},"statuses":[{"id":"wamid.%s","status":"%s","timestamp":"%d","biz_opaque_callback_data":"%s","errors":[{"code":%d}]}]}`,
			message, status, time.Now().Unix(), message, code), http.StatusOK)
	}
	latest := func(link, kind string) string {
		return value("SELECT id FROM whatsapp_messages WHERE link_id=$1 AND kind=$2 ORDER BY created_at DESC LIMIT 1", link, kind)
	}
	state := func(message string) string {
		return value("SELECT status FROM whatsapp_messages WHERE id=$1", message)
	}
	replies := func(link string) string {
		return value(`SELECT string_agg(f.name||'='||i.status,',' ORDER BY f.name,g.name) FROM wedding_rsvp_invitations i
			JOIN wedding_functions f ON f.id=i.function_id JOIN wedding_guests g ON g.id=i.guest_id WHERE i.link_id=$1`, link)
	}
	sentText := func() string {
		t.Helper()
		if len(meta.sent) == 0 {
			t.Fatal("nothing was sent")
		}
		body, _ := meta.sent[len(meta.sent)-1]["text"].(map[string]any)
		words, _ := body["body"].(string)
		return words
	}

	sharma, rajiv, _ := household("Sharma", "98100 00001")
	verma, _, _ := household("Verma", "+44 7700 900002")
	noPhone, _, _ := household("Zaveri", "12345")

	// Off, or for an account that wasn't named, nothing shows and nothing sends.
	if got := call(app.whatsappStatus, stranger, http.MethodGet, "", http.StatusNotFound); got["enabled"] != nil {
		t.Fatalf("stranger: %v", got)
	}
	settings.senders = map[string]bool{}
	if got := call(app.whatsappStatus, owner, http.MethodGet, "", http.StatusOK); got["enabled"] != false || got["recipients"] != nil {
		t.Fatalf("not named: %v", got)
	}
	call(app.sendWhatsAppInvites, owner, http.MethodPost, `{"links":["`+sharma+`"],"consent":true,"remind":false}`, http.StatusForbidden)
	settings.senders = map[string]bool{"planner@example.com": true}
	app.whatsapp = nil
	if got := call(app.whatsappStatus, owner, http.MethodGet, "", http.StatusOK); got["enabled"] != false {
		t.Fatalf("off: %v", got)
	}
	app.whatsapp = settings
	call(app.sendWhatsAppInvites, owner, http.MethodPost, `{"links":["`+sharma+`"],"consent":false,"remind":false}`, http.StatusUnprocessableEntity)
	if got := call(app.whatsappStatus, owner, http.MethodGet, "", http.StatusOK)["recipients"].([]any); len(got) != 3 ||
		got[0].(map[string]any)["phone"] != "919810000001" || got[2].(map[string]any)["issue"] == nil {
		t.Fatalf("recipients: %v", got)
	}

	// The invitation: one each, no matter how often it is asked for.
	if got := send(true, sharma, noPhone, workspaceFakeID); got["queued"] != 1.0 || got["skipped"] != 2.0 {
		t.Fatalf("queued: %v", got)
	}
	if got := send(true, sharma); got["queued"] != 0.0 {
		t.Fatalf("queued twice: %v", got)
	}
	if work() != 1 || len(meta.sent) != 1 {
		t.Fatalf("sent %d", len(meta.sent))
	}
	invite := latest(sharma, "invite")
	template := meta.sent[0]["template"].(map[string]any)
	encoded, _ := json.Marshal(template)
	if meta.sent[0]["to"] != "919810000001" || template["name"] != "wedding_rsvp_invite" || !strings.Contains(string(encoded), "Aarav weds Meera") ||
		!strings.Contains(string(encoded), "rsvp:choose:"+invite) {
		t.Fatalf("template: %v", meta.sent[0])
	}
	if state(invite) != "sent" || value("SELECT (sent_at IS NOT NULL)::text FROM wedding_rsvp_links WHERE id=$1", sharma) != "true" {
		t.Fatal("the household isn't shown as sent")
	}
	// Updates only move forward.
	update(invite, "read", 0)
	update(invite, "delivered", 0)
	if got := state(invite); got != "read" {
		t.Fatalf("status went back to %s", got)
	}

	// Only Meta, only our number, and only the phone we wrote to.
	now := time.Now()
	webhook("wrong", from("919810000001", press("yes", invite), now), http.StatusForbidden)
	webhook("secret", strings.Replace(from("919810000001", press("yes", invite), now), "1234567", "7654321", 1), http.StatusOK)
	webhook("secret", from("919999999999", press("yes", invite), now), http.StatusOK)
	if got := replies(sharma); strings.Contains(got, "attending") {
		t.Fatalf("saved a forged reply: %s", got)
	}
	// Yes is for everyone and every function the link shows, not the hidden one.
	yes := from("919810000001", press("yes", invite), now)
	webhook("secret", yes, http.StatusOK)
	want := "Family lunch=pending,Family lunch=pending,Haldi=attending,Haldi=attending,Reception=attending,Reception=attending"
	if got := replies(sharma); got != want {
		t.Fatalf("yes: %s", got)
	}
	if got := value("SELECT wedding_rsvp FROM wedding_guests WHERE id=$1", rajiv); got != "Confirmed" {
		t.Fatalf("guest list: %s", got)
	}
	work()
	if got := sentText(); !strings.Contains(got, "you’re all coming to Haldi, Reception") || strings.Contains(got, "Family lunch") || !strings.Contains(got, "https://planner.example/rsvp#") {
		t.Fatalf("confirmation: %s", got)
	}
	// The link in it opens the household's page.
	token := strings.TrimSpace(sentText()[strings.Index(sentText(), "#")+1:])
	if got := value("SELECT l.id FROM wedding_rsvp_links l WHERE "+rsvpAddress, inviteHash(token)); got != sharma {
		t.Fatalf("link opens %s", got)
	}
	// Meta delivers the same press again, and an older one late.
	revision := value("SELECT string_agg(revision::text,',') FROM wedding_rsvp_invitations WHERE link_id=$1", sharma)
	webhook("secret", yes, http.StatusOK)
	webhook("secret", from("919810000001", press("no", invite), now.Add(-time.Hour)), http.StatusOK)
	if got := replies(sharma); got != want {
		t.Fatalf("a late press changed it: %s", got)
	}
	if got := value("SELECT string_agg(revision::text,',') FROM wedding_rsvp_invitations WHERE link_id=$1", sharma); got != revision {
		t.Fatal("a repeat changed the revision")
	}
	// Changing their mind.
	webhook("secret", from("919810000001", press("no", invite), now.Add(time.Second)), http.StatusOK)
	if got := replies(sharma); strings.Contains(got, "attending") {
		t.Fatalf("no: %s", got)
	}
	work()
	if got := sentText(); !strings.Contains(got, "can’t come") {
		t.Fatalf("declined: %s", got)
	}
	webhook("secret", from("919810000001", press("choose", invite), now), http.StatusOK)
	work()
	if got := sentText(); !strings.HasPrefix(got, "Choose who is coming") {
		t.Fatalf("choose: %s", got)
	}
	// Anything typed is pointed to the page, once a day, and never kept.
	webhook("secret", from("919810000001", text("We land at 5"), now), http.StatusOK)
	webhook("secret", from("919810000001", text("Hello?"), now), http.StatusOK)
	if got := work(); got != 1 || !strings.HasPrefix(sentText(), "Nobody reads") {
		t.Fatalf("help: %d, %s", got, sentText())
	}
	// A corrected number can no longer answer or get the link.
	exec("UPDATE wedding_guests SET phone='98100 00009' WHERE id=$1", rajiv)
	webhook("secret", from("919810000001", press("yes", invite), now.Add(2*time.Second)), http.StatusOK)
	work()
	if got := replies(sharma); strings.Contains(got, "attending") || strings.Contains(sentText(), "rsvp#") {
		t.Fatalf("old number: %s, %s", got, sentText())
	}

	// What couldn't be delivered goes back to be shared by hand, and can be sent again.
	send(true, verma)
	work()
	second := latest(verma, "invite")
	update(second, "failed", 131049)
	if state(second) != "failed" || value("SELECT (sent_at IS NULL)::text FROM wedding_rsvp_links WHERE id=$1", verma) != "true" {
		t.Fatal("a failed message still shows as sent")
	}
	if got := send(true, verma); got["queued"] != 1.0 {
		t.Fatalf("retry: %v", got)
	}
	work()
	second = latest(verma, "invite")

	// Reminders: at three days, then four more, then none.
	remind := func(days int) int {
		t.Helper()
		exec("UPDATE whatsapp_messages SET sent_at=sent_at-make_interval(days=>$2),created_at=created_at-make_interval(days=>$2) WHERE link_id=$1", verma, days)
		if err := app.tidyWhatsApp(ctx); err != nil {
			t.Fatal(err)
		}
		return work()
	}
	if remind(2) != 0 || remind(1) != 1 || remind(3) != 0 || remind(1) != 1 || remind(9) != 0 {
		t.Fatalf("reminders: %s", value("SELECT string_agg(kind||sequence,',') FROM whatsapp_messages WHERE link_id=$1", verma))
	}
	if got := meta.sent[len(meta.sent)-1]["template"].(map[string]any)["name"]; got != "wedding_rsvp_reminder" {
		t.Fatalf("reminder template: %v", got)
	}

	// STOP ends every wedding's messages until START.
	webhook("secret", from("447700900002", text(" Stop. "), now), http.StatusOK)
	webhook("secret", from("447700900002", text("STOP"), now), http.StatusOK)
	if got := work(); got != 1 || !strings.HasPrefix(sentText(), "You won’t get any more") {
		t.Fatalf("stop: %d, %s", got, sentText())
	}
	other, _, _ := household("Verma cousins", "+44 7700 900002")
	if got := send(false, other); got["queued"] != 0.0 {
		t.Fatalf("messaged after STOP: %v", got)
	}
	webhook("secret", from("447700900002", text("start"), now), http.StatusOK)
	work()
	if got := send(false, other); got["queued"] != 1.0 {
		t.Fatalf("after START: %v", got)
	}

	// The organizer stops what hasn't gone out.
	if got := call(app.stopWhatsAppMessages, owner, http.MethodPost, `{}`, http.StatusOK); got["cancelled"] != 1.0 || work() != 0 {
		t.Fatalf("stopped: %v", got)
	}
	call(app.stopWhatsAppMessages, stranger, http.MethodPost, `{}`, http.StatusNotFound)

	// Trouble with the account waits; an answer that got lost is never sent twice.
	link, _, _ := household("Iyer", "98100 00004")
	send(false, link)
	meta.status, meta.answer = http.StatusUnauthorized, `{"error":{"code":190,"message":"expired"}}`
	if worked, err := app.sendWhatsAppMessage(ctx); !worked || err == nil || strings.Contains(err.Error(), "token") {
		t.Fatalf("expired token: %v, %v", worked, err)
	}
	message := latest(link, "invite")
	if state(message) != "queued" || work() != 0 {
		t.Fatal("an account problem lost the message or didn't pause")
	}
	settings.pausedUntil = time.Time{}
	exec("UPDATE whatsapp_messages SET next_try_at=now() WHERE id=$1", message)
	meta.status, meta.answer = http.StatusBadGateway, "oops"
	if work() != 1 || state(message) != "unknown" {
		t.Fatalf("lost answer: %s", state(message))
	}
	meta.status = 0
	if got := send(false, link); got["queued"] != 0.0 {
		t.Fatal("a message that may have arrived was sent again")
	}
	update(message, "delivered", 0)
	if state(message) != "delivered" || value("SELECT (sent_at IS NOT NULL)::text FROM wedding_rsvp_links WHERE id=$1", link) != "true" {
		t.Fatal("a late delivery update was lost")
	}
	// Revoking the link stops its buttons.
	exec("UPDATE wedding_rsvp_links SET revoked_at=now() WHERE id=$1", link)
	webhook("secret", from("919810000004", press("yes", message), now), http.StatusOK)
	work()
	if got := replies(link); strings.Contains(got, "attending") || !strings.Contains(sentText(), "can’t be answered here") {
		t.Fatalf("revoked: %s, %s", got, sentText())
	}

	// Shared by hand while it waited, so it isn't sent as well.
	byHand, _, _ := household("Das", "98100 00007")
	send(false, byHand)
	exec("UPDATE wedding_rsvp_links SET sent_at=now() WHERE id=$1", byHand)
	before := len(meta.sent)
	work()
	if len(meta.sent) != before || state(latest(byHand, "invite")) != "cancelled" {
		t.Fatal("sent an invitation that was already shared by hand")
	}

	// The daily limit holds new chats back, but never an answer.
	settings.dailyLimit = 1
	last, _, _ := household("Khan", "98100 00005")
	send(false, last)
	if work() != 0 || state(latest(last, "invite")) != "queued" {
		t.Fatal("went over the daily limit")
	}
	webhook("secret", from("919810000005", text("stop"), now), http.StatusOK)
	if work() != 1 || state(latest(last, "invite")) != "cancelled" {
		t.Fatal("STOP waited for the daily limit")
	}
	// At night nothing goes out.
	settings.dailyLimit, settings.anyHour = 250, false
	night, _, _ := household("Rao", "98100 00006")
	send(false, night)
	hour := value("SELECT extract(hour FROM now() AT TIME ZONE 'Asia/Kolkata')::int::text")
	sent := work() == 1
	if daytime := len(hour) == 2 && hour < "20" || hour == "9"; sent != daytime {
		t.Fatalf("at %s sent=%v", hour, sent)
	}
	// Saving the webhook address in Meta.
	for query, status := range map[string]int{"hub.mode=subscribe&hub.verify_token=0123456789abcdef&hub.challenge=42": 200, "hub.mode=subscribe&hub.verify_token=x&hub.challenge=42": 403} {
		w := httptest.NewRecorder()
		app.verifyWhatsAppWebhook(w, httptest.NewRequest(http.MethodGet, "/api/whatsapp/webhook?"+query, nil))
		if w.Code != status || (status == 200 && w.Body.String() != "42") {
			t.Fatalf("verify: %d %s", w.Code, w.Body)
		}
	}
}

const workspaceFakeID = "00000000-0000-4000-8000-000000000000"
