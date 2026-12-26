package workspace

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"
)

func TestChangeWeddingDate(t *testing.T) {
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
	prefix := "date-test:" + workspaceSecret() + ":"
	var owner, stranger string
	for subject, id := range map[string]*string{"owner": &owner, "stranger": &stranger} {
		if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
			VALUES ($1, 'Date test') RETURNING id`, prefix+subject).Scan(id); err != nil {
			t.Fatal(err)
		}
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, `DELETE FROM weddings WHERE id IN (SELECT wedding_id FROM wedding_memberships
			WHERE account_id = $1)`, owner); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
	}()
	india, err := time.LoadLocation("Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	today := time.Now().In(india)
	first := today.AddDate(0, 2, 0).Format(time.DateOnly)
	wedding, err := store.createWeddingFromDraft(ctx, owner, "Aarav & Meera", first, "Asia/Kolkata",
		&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30", Template: "royal-scroll"})
	if err != nil {
		t.Fatal(err)
	}
	read := func() (date, starts string) {
		t.Helper()
		if err := store.db.QueryRowContext(ctx, `SELECT w.wedding_date::text, to_char(f.starts_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI')
			FROM weddings w JOIN wedding_functions f ON f.wedding_id = w.id WHERE w.id = $1`, wedding).Scan(&date, &starts); err != nil {
			t.Fatal(err)
		}
		return date, starts
	}

	// Moved a week later: the function moves with it and keeps its time.
	moved := today.AddDate(0, 2, 7).Format(time.DateOnly)
	if err := store.changeWeddingDate(ctx, wedding, owner, moved); err != nil {
		t.Fatal(err)
	}
	if date, starts := read(); date != moved || starts != moved+" 19:30" {
		t.Fatalf("after moving: wedding %s, function %s; want %s and %s 19:30", date, starts, moved, moved)
	}
	var name string
	if err := store.renameWedding(ctx, wedding, owner, "  Meera weds Aarav "); err != nil {
		t.Fatal(err)
	}
	if err := store.renameWedding(ctx, wedding, stranger, "Not theirs"); !errors.Is(err, errWorkspaceNotFound) {
		t.Fatalf("a stranger renaming the wedding: got %v", err)
	}
	if err := store.renameWedding(ctx, wedding, owner, "  "); !errors.Is(err, errWorkspaceInput) {
		t.Fatalf("an empty name: got %v", err)
	}
	if err := store.db.QueryRowContext(ctx, "SELECT name FROM weddings WHERE id = $1", wedding).Scan(&name); err != nil || name != "Meera weds Aarav" {
		t.Fatalf("name = %q (%v)", name, err)
	}
	// Moved earlier, to today: still allowed.
	if err := store.changeWeddingDate(ctx, wedding, owner, today.Format(time.DateOnly)); err != nil {
		t.Fatal(err)
	}
	if date, starts := read(); date != today.Format(time.DateOnly) || starts != today.Format(time.DateOnly)+" 19:30" {
		t.Fatalf("after moving to today: wedding %s, function %s", date, starts)
	}
	for _, refused := range []string{today.AddDate(0, 0, -1).Format(time.DateOnly), today.AddDate(2, 0, 1).Format(time.DateOnly)} {
		if err := store.changeWeddingDate(ctx, wedding, owner, refused); !errors.Is(err, errWeddingDateRange) {
			t.Errorf("date %s: got %v, want errWeddingDateRange", refused, err)
		}
	}
	for _, malformed := range []string{"", "2027-02-30", "14/02/2027"} {
		if err := store.changeWeddingDate(ctx, wedding, owner, malformed); !errors.Is(err, errWorkspaceInput) {
			t.Errorf("date %q: got %v, want errWorkspaceInput", malformed, err)
		}
	}
	if err := store.changeWeddingDate(ctx, wedding, stranger, moved); !errors.Is(err, errWorkspaceNotFound) {
		t.Errorf("a stranger moved the wedding: %v", err)
	}
}

// Links guests already have last until after a later date, and one day's schedule follows its functions.
func TestWeddingDateExtendsGuestLinks(t *testing.T) {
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
	var owner string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
		VALUES ($1, 'Link date test') RETURNING id`, "link-date-test:"+workspaceSecret()).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	india, err := time.LoadLocation("Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	today := time.Now().In(india)
	day := func(months int) string { return today.AddDate(0, months, 0).Format(time.DateOnly) }
	wedding, err := store.createWeddingFromDraft(ctx, owner, "Aarav & Meera", day(2), "Asia/Kolkata",
		&weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30", Template: "royal-scroll"})
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE id = $1", owner); err != nil {
			t.Error(err)
		}
	}()
	// Each link ends in 40 days, apart from the ended one; the turned-off one is revoked.
	for label, state := range map[string][2]string{"active": {"40 days", ""}, "revoked": {"40 days", "now"}, "ended": {"-1 days", ""}} {
		if _, err := store.db.ExecContext(ctx, `INSERT INTO wedding_rsvp_links (wedding_id, label, token_hash, expires_at, revoked_at)
			VALUES ($1, $2, $3, now() + $4::interval, NULLIF($5, '')::timestamptz)`, wedding, label, inviteHash(workspaceSecret()), state[0], state[1]); err != nil {
			t.Fatal(err)
		}
	}
	for _, scope := range []string{"", day(2)} {
		if _, err := store.db.ExecContext(ctx, `INSERT INTO wedding_guest_schedule_links (wedding_id, scope_date, family_function_ids, token_hash, expires_at)
			VALUES ($1, NULLIF($2, '')::date, '{}', $3, now() + interval '40 days')`, wedding, scope, inviteHash(workspaceSecret())); err != nil {
			t.Fatal(err)
		}
	}
	check := func(moved, rsvpEnd, scheduleEnd string) {
		t.Helper()
		if err := store.changeWeddingDate(ctx, wedding, owner, moved); err != nil {
			t.Fatal(err)
		}
		var active, scheduled string
		var unchanged, onDay int
		if err := store.db.QueryRowContext(ctx, `SELECT
			(SELECT to_char(expires_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') FROM wedding_rsvp_links WHERE wedding_id = $1 AND label = 'active'),
			(SELECT count(*) FROM wedding_rsvp_links WHERE wedding_id = $1 AND label <> 'active' AND expires_at < now() + interval '41 days'),
			(SELECT string_agg(DISTINCT to_char(expires_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI'), ',') FROM wedding_guest_schedule_links WHERE wedding_id = $1),
			(SELECT count(*) FROM wedding_guest_schedule_links WHERE wedding_id = $1 AND scope_date = $2::date)`, wedding, moved).
			Scan(&active, &unchanged, &scheduled, &onDay); err != nil {
			t.Fatal(err)
		}
		if active != rsvpEnd || unchanged != 2 || scheduled != scheduleEnd || onDay != 1 {
			t.Fatalf("moved to %s: RSVP link ends %s (want %s), %d links left alone (want 2), schedules end %s (want %s), %d on the new day (want 1)",
				moved, active, rsvpEnd, unchanged, scheduled, scheduleEnd, onDay)
		}
	}
	after := func(date string, days int) string {
		parsed, err := time.Parse(time.DateOnly, date)
		if err != nil {
			t.Fatal(err)
		}
		return parsed.AddDate(0, 0, days).Format(time.DateOnly)
	}
	check(day(8), after(day(8), 3)+" 00:00", after(day(8), 2)+" 19:30")
	// Moving back never shortens a link that guests have.
	check(day(3), after(day(8), 3)+" 00:00", after(day(8), 2)+" 19:30")
}
