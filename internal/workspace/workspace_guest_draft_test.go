package workspace

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"
)

// What a visitor wrote before signing in becomes the new wedding's draft.
func TestInvitationShareLinkGuestDraft(t *testing.T) {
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
	store.invitationPack = true
	subject := "guest-draft-test:" + workspaceSecret()
	var account string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name) VALUES ($1, 'Tester') RETURNING id`,
		subject).Scan(&account); err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, query := range []string{`DELETE FROM weddings WHERE id IN (SELECT m.wedding_id FROM wedding_memberships m
			JOIN workspace_accounts a ON a.id = m.account_id WHERE a.identity_subject = $1)`,
			`DELETE FROM workspace_accounts WHERE identity_subject = $1`} {
			if _, err := store.db.ExecContext(cleanup, query, subject); err != nil {
				t.Error(err)
			}
		}
	}()
	// As the browser sends it.
	parse := func(content string) *weddingDraft {
		t.Helper()
		var draft weddingDraft
		if err := json.Unmarshal([]byte(`{"bride":"Meera","groom":"Aarav","function":"Wedding","functionTime":"20:00","timeUnknown":true,
			"template":"royal-scroll","palette":"","venue":" Rosewood Gardens ","options":{"retired":"x"},"content":`+content+`}`), &draft); err != nil {
			t.Fatal(err)
		}
		return &draft
	}
	create := func(content string) (string, error) {
		return store.createPlannedWedding(ctx, account, "Meera & Aarav", "2027-02-14", "Asia/Kolkata", parse(content), true)
	}
	for name, content := range map[string]string{
		"photo":    `{"couplePhoto":{"name":"` + strings.Repeat("a", 64) + `","focusX":50,"focusY":50}}`,
		"too long": `{"hosts":"` + strings.Repeat("a", 201) + `"}`,
		"symbol":   `{"symbols":["nope"]}`,
	} {
		if _, err := create(content); err != errWorkspaceInput {
			t.Errorf("%s: got %v, want it refused", name, err)
		}
	}
	wedding, err := create(`{"bride":{"name":"Someone else","parents":"Shri Venkat Iyer"},"hosts":"The Iyers","symbols":["om"],
		"events":{"` + guestFunctionID + `":{"icon":"pheras","subtitle":"followed by dinner","timeLabel":""},
		"00000000-0000-4000-8000-000000000009":{"icon":"haldi","subtitle":"","timeLabel":""}}}`)
	if err != nil {
		t.Fatal(err)
	}
	var raw []byte
	var function, venue string
	if err := store.db.QueryRowContext(ctx, `SELECT i.content, f.id, f.venue FROM wedding_invitations i JOIN wedding_functions f USING (wedding_id)
		WHERE i.wedding_id = $1`, wedding).Scan(&raw, &function, &venue); err != nil {
		t.Fatal(err)
	}
	content := decodeInvitationContent(raw)
	style := content.Events[function]
	if content.Bride.Name != "Meera" || content.Bride.Parents != "Shri Venkat Iyer" || content.Groom.Name != "Aarav" || content.Hosts != "The Iyers" ||
		venue != "Rosewood Gardens" || len(content.Events) != 1 || style.Icon != "pheras" || style.Subtitle != "followed by dinner" ||
		style.TimeLabel != "Time to be announced" {
		t.Fatalf("saved draft: venue %q, function %s, %s", venue, function, raw)
	}
}
