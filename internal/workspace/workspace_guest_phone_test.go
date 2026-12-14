package workspace

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestGuestPhone(t *testing.T) {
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
	prefix := "phone-test:" + workspaceSecret() + ":"
	var owner string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
		VALUES ($1, 'Phone test') RETURNING id`, prefix+"owner").Scan(&owner); err != nil {
		t.Fatal(err)
	}
	wedding, err := store.createWedding(ctx, owner, "Phone wedding", "2027-12-01", "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
	}()
	app := &workspaceHTTP{store: store}
	save := func(guest, body string, status int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body)).WithContext(ctx)
		r.SetPathValue("wedding", wedding)
		r.SetPathValue("guest", guest)
		w := httptest.NewRecorder()
		app.saveGuest(w, r, owner)
		if w.Code != status {
			t.Fatalf("saving %s: got %d, want %d: %s", body, w.Code, status, w.Body)
		}
		return w
	}
	phone := func(id string) string {
		t.Helper()
		var value string
		if err := store.db.QueryRowContext(ctx, "SELECT phone FROM wedding_guests WHERE id = $1", id).Scan(&value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	var created struct{ ID string }
	if err := json.Unmarshal(save("", `{"name":"Rajiv","phone":" +91 98765 43210 "}`, http.StatusCreated).Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	if got := phone(created.ID); got != "+91 98765 43210" {
		t.Fatalf("saved phone %q", got)
	}
	// A form that doesn't send the number keeps it; an empty one clears it.
	save(created.ID, `{"name":"Rajiv","revision":1}`, http.StatusOK)
	if got := phone(created.ID); got != "+91 98765 43210" {
		t.Fatalf("phone changed without being sent: %q", got)
	}
	save(created.ID, `{"name":"Rajiv","revision":2,"phone":"`+strings.Repeat("9", 41)+`"}`, http.StatusUnprocessableEntity)
	save(created.ID, `{"name":"Rajiv","revision":2,"phone":"98765\n43210"}`, http.StatusUnprocessableEntity)
	save(created.ID, `{"name":"Rajiv","revision":2,"phone":""}`, http.StatusOK)
	if got := phone(created.ID); got != "" {
		t.Fatalf("phone not cleared: %q", got)
	}
}
