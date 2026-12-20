package workspace

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestInvitationShareLinkReminder(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	store.invitationPack = true
	subject := "reminder-test:" + workspaceSecret()
	run := func(query string, args ...any) {
		t.Helper()
		if _, err := store.db.ExecContext(ctx, query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, query := range []string{`DELETE FROM weddings WHERE id IN (SELECT m.wedding_id FROM wedding_memberships m
			JOIN workspace_accounts a ON a.id = m.account_id WHERE a.identity_subject LIKE $1)`,
			`DELETE FROM family_passes WHERE source LIKE $1`, `DELETE FROM workspace_accounts WHERE identity_subject LIKE $1`} {
			if _, err := store.db.ExecContext(cleanup, query, subject+"%"); err != nil {
				t.Error(err)
			}
		}
	}()
	date := time.Now().AddDate(0, 6, 0).Format(time.DateOnly)
	// Each case gets its own account and invitation, as a person has one free draft.
	made := 0
	invitation := func(email string) (account, wedding string) {
		t.Helper()
		made++
		if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name, google_email)
			VALUES ($1, 'Tester', NULLIF($2,'')) RETURNING id`, subject+":"+string(rune('a'+made)), email).Scan(&account); err != nil {
			t.Fatal(err)
		}
		wedding, err := store.createPlannedWedding(ctx, account, "Meera & Aarav", date, "Asia/Kolkata",
			&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30", Template: "royal-scroll"}, true)
		if err != nil {
			t.Fatal(err)
		}
		return account, wedding
	}
	app := &workspaceHTTP{store: store, origin: "http://127.0.0.1:8080", reminders: true}
	choose := func(account, wedding, body string, want int) {
		t.Helper()
		r := httptest.NewRequest("POST", "/reminder", strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		r.SetPathValue("wedding", wedding)
		w := httptest.NewRecorder()
		app.saveInvitationReminder(w, r, account)
		if w.Code != want {
			t.Fatalf("reminder %s: got %d, want %d: %s", body, w.Code, want, w.Body)
		}
	}
	const on, off = `{"enabled":true}`, `{"enabled":false}`
	age := func(wedding string) {
		t.Helper()
		run(`UPDATE invitation_reminders SET asked_at=now()-interval '4 days',next_try_at=NULL WHERE wedding_id=$1`, wedding)
		run(`UPDATE wedding_invitations SET updated_at=now()-interval '73 hours' WHERE wedding_id=$1`, wedding)
	}
	var mu sync.Mutex
	var sent []string
	var stopURL string
	var retry bool
	var fail error
	send := func(_ context.Context, address, about, text, stop string) (bool, error) {
		mu.Lock()
		defer mu.Unlock()
		sent = append(sent, address+"|"+about+"|"+text)
		stopURL = stop
		return retry, fail
	}
	due := func(name string, want int) {
		t.Helper()
		sent = nil
		for range 5 {
			if work, err := app.sendDueReminder(ctx, send); !work || err != nil {
				break
			}
		}
		if len(sent) != want {
			t.Fatalf("%s: sent %d reminders, want %d", name, len(sent), want)
		}
	}
	choice := func(account, wedding string) *invitationReminder {
		t.Helper()
		got, err := app.reminderChoice(ctx, wedding, account)
		if err != nil {
			t.Fatal(err)
		}
		return got
	}

	// Who is offered it.
	silent, silentWedding := invitation("")
	choose(silent, silentWedding, on, http.StatusConflict)
	owner, wedding := invitation("owner@example.test")
	choose(silent, wedding, on, http.StatusNotFound)
	if got := choice(owner, wedding); got == nil || got.Enabled {
		t.Fatalf("a new invitation's reminder is %+v, want offered and off", got)
	}
	app.reminders = false
	choose(owner, wedding, on, http.StatusConflict)
	app.reminders = true

	// When it goes out.
	age(wedding)
	due("nobody asked", 0)
	choose(owner, wedding, on, http.StatusOK)
	choose(owner, wedding, on, http.StatusOK)
	due("just asked", 0)
	age(wedding)
	run(`UPDATE wedding_invitations SET updated_at=now()-interval '71 hours' WHERE wedding_id=$1`, wedding)
	due("changed less than 3 days ago", 0)
	choose(owner, wedding, off, http.StatusOK)
	age(wedding)
	due("unticked", 0)
	choose(owner, wedding, on, http.StatusOK)
	age(wedding)
	run(`UPDATE wedding_invitations SET published='{}'::jsonb WHERE wedding_id=$1`, wedding)
	due("published", 0)
	run(`UPDATE wedding_invitations SET published=NULL WHERE wedding_id=$1`, wedding)
	run(`UPDATE weddings SET wedding_date=current_date-2 WHERE id=$1`, wedding)
	due("wedding over", 0)
	run(`UPDATE weddings SET wedding_date=$2 WHERE id=$1`, wedding, date)

	// Refused by the mail service: tried again an hour later, three times at most.
	retry, fail = true, errors.New("refused")
	for attempt := range maxReminderAttempts {
		due("refused", 1)
		due("refused, before an hour", 0)
		if attempt < maxReminderAttempts-1 {
			age(wedding)
		}
	}
	age(wedding)
	due("refused three times", 0)
	run(`UPDATE invitation_reminders SET attempts=0 WHERE wedding_id=$1`, wedding)

	// Several servers at once send one email.
	retry, fail, sent = false, nil, nil
	var wait sync.WaitGroup
	for range 8 {
		wait.Add(1)
		go func() {
			defer wait.Done()
			if _, err := app.sendDueReminder(ctx, send); err != nil {
				t.Error(err)
			}
		}()
	}
	wait.Wait()
	if len(sent) != 1 || !strings.HasPrefix(sent[0], "owner@example.test|Your invitation for Meera & Aarav is saved|") ||
		!strings.Contains(sent[0], "/#workspace/"+wedding+"/digital-invitation") || !strings.Contains(sent[0], stopURL) {
		t.Fatalf("sent %q", sent)
	}
	age(wedding)
	due("already sent", 0)
	choose(owner, wedding, off, http.StatusOK)
	var returned bool
	if choice(owner, wedding) != nil {
		t.Error("a second reminder is offered")
	}
	choose(owner, wedding, on, http.StatusConflict)
	if err := store.db.QueryRowContext(ctx, `SELECT returned_at IS NOT NULL FROM invitation_reminders WHERE wedding_id=$1`, wedding).Scan(&returned); err != nil || !returned {
		t.Errorf("coming back was not recorded: %v %v", returned, err)
	}

	// No answer from the mail service: it may have gone out, so never again.
	unsure, unsureWedding := invitation("unsure@example.test")
	choose(unsure, unsureWedding, on, http.StatusOK)
	age(unsureWedding)
	fail = errors.New("timeout")
	due("no answer", 1)
	age(unsureWedding)
	due("no answer, later", 0)
	fail = nil

	// Paid before it was due.
	buyer, paid := invitation("buyer@example.test")
	choose(buyer, paid, on, http.StatusOK)
	age(paid)
	run(`INSERT INTO family_passes (account_id, mode, source, kind, wedding_id, consumed_at) VALUES ($1, 'test', $2, 'invitation', $3, now())`,
		buyer, subject+":pass", paid)
	due("paid", 0)

	// The stop link cancels the same person's other reminder; opening it does not.
	run(`WITH copy AS (INSERT INTO weddings (name, wedding_date, time_zone, plan) VALUES ('Second', $1, 'Asia/Kolkata', 'invitation') RETURNING id),
		person AS (INSERT INTO wedding_people (wedding_id, name) SELECT id, 'Tester' FROM copy RETURNING id, wedding_id),
		member AS (INSERT INTO wedding_memberships (wedding_id, account_id, person_id, role) SELECT wedding_id, $2, id, 'owner' FROM person)
		INSERT INTO invitation_reminders (wedding_id, account_id) SELECT id, $2 FROM copy`, date, unsure)
	mux := http.NewServeMux()
	app.login = testWorkspaceLogin{prefix: subject}
	app.Register(mux)
	waiting := func() (count int) {
		t.Helper()
		if err := store.db.QueryRowContext(ctx, `SELECT count(*) FROM invitation_reminders WHERE account_id=$1 AND sent_at IS NULL`, unsure).Scan(&count); err != nil {
			t.Fatal(err)
		}
		return count
	}
	for _, step := range []struct {
		method, url string
		code, left  int
	}{{"GET", stopURL, 200, 1}, {"POST", app.origin + "/reminders/stop/" + workspaceSecret(), 200, 1}, {"POST", app.origin + "/reminders/stop/x", 404, 1}, {"POST", stopURL, 200, 0}} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(step.method, step.url, strings.NewReader("List-Unsubscribe=One-Click")).WithContext(ctx))
		if got := waiting(); w.Code != step.code || got != step.left {
			t.Errorf("%s stop link: got %d with %d waiting, want %d with %d", step.method, w.Code, got, step.code, step.left)
		}
	}
}
