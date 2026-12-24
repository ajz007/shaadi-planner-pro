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

func sampleCouplePage() couplePage {
	return couplePage{Bride: couplePerson{Name: " Juhi ", City: "Pune", Look: "bun", Skin: 2, Facts: []coupleFact{
		{Label: "Job", Said: "Veterinary doctor", Truth: "Bitten by 41 patients"}, {Label: "Hobbies", Said: "Reading"}}},
		Groom: couplePerson{Name: "Parth", Look: "beard", Skin: 3}, BrideFirst: true}
}

func TestCouplePageContent(t *testing.T) {
	page := sampleCouplePage()
	if !page.clean() || page.Bride.Name != "Juhi" || len(page.Bride.Facts) != 1 || page.Groom.Facts == nil {
		t.Fatalf("clean page: %+v", page)
	}
	for name, change := range map[string]func(*couplePage){
		"long name":     func(p *couplePage) { p.Groom.Name = strings.Repeat("a", 31) },
		"unknown look":  func(p *couplePage) { p.Bride.Look = "robot" },
		"skin too low":  func(p *couplePage) { p.Bride.Skin = 0 },
		"skin too high": func(p *couplePage) { p.Groom.Skin = 5 },
		"too many":      func(p *couplePage) { p.Bride.Facts = make([]coupleFact, maxCoupleFacts+1) },
		"long truth":    func(p *couplePage) { p.Bride.Facts[0].Truth = strings.Repeat("a", 161) },
		"control":       func(p *couplePage) { p.Headline = "Two\x00families" },
		"line break":    func(p *couplePage) { p.Place = "Nashik\nIndia" },
	} {
		page := sampleCouplePage()
		change(&page)
		if page.clean() {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestCouplePage(t *testing.T) {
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
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := store.db.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	prefix := "couple-test:" + workspaceSecret() + ":"
	account := func(name string) string {
		t.Helper()
		var id string
		if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
			VALUES ($1, $2) RETURNING id`, prefix+name, name).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	owner, stranger := account("owner"), account("stranger")
	wedding, err := store.createWedding(ctx, owner, "Couple page wedding", "2027-12-01", "Asia/Kolkata")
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
	var guest, function, link string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household)
		VALUES ($1, 'G1', 'Rajiv', '') RETURNING id`, wedding).Scan(&guest); err != nil {
		t.Fatal(err)
	}
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_functions (wedding_id, name, venue, starts_at)
		VALUES ($1, 'Wedding', '', '2027-12-01T19:00:00+05:30') RETURNING id`, wedding).Scan(&function); err != nil {
		t.Fatal(err)
	}
	token := newRSVPToken()
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_rsvp_links (wedding_id, label, token_hash, expires_at)
		VALUES ($1, 'Household', $2, now() + interval '1 day') RETURNING id`, wedding, inviteHash(token)).Scan(&link); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO wedding_rsvp_invitations (wedding_id, link_id, guest_id, function_id) VALUES ($1, $2, $3, $4)`, wedding, link, guest, function)

	const origin = "https://planner.example.test"
	app := &workspaceHTTP{store: store, origin: origin}
	send := func(method string, body any, from string, handle http.HandlerFunc, want int, into any) {
		t.Helper()
		payload, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(method, origin+"/", strings.NewReader(string(payload))).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", from)
		r.SetPathValue("wedding", wedding)
		w := httptest.NewRecorder()
		handle(w, r)
		if w.Code != want {
			t.Fatalf("got %d, want %d: %s", w.Code, want, w.Body)
		}
		if into != nil {
			if err := json.Unmarshal(w.Body.Bytes(), into); err != nil {
				t.Fatal(err)
			}
		}
	}
	as := func(actor string, next workspaceRequest) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) { next(w, r, actor) }
	}
	save := func(actor string, page couplePage, enabled bool, revision, want int) {
		t.Helper()
		send("POST", map[string]any{"page": page, "enabled": enabled, "revision": revision}, origin, as(actor, app.saveCouplePage), want, nil)
	}
	type guestView struct {
		Date       string     `json:"date"`
		Page       couplePage `json:"page"`
		CouplePage bool       `json:"couplePage"`
	}
	open := func(token string, want int) (view guestView) {
		t.Helper()
		send("POST", map[string]string{"token": token}, origin, app.guestCouplePage, want, &view)
		return view
	}
	linked := func() bool {
		t.Helper()
		var view guestView
		send("POST", map[string]string{"token": token}, origin, app.guestRSVP, 200, &view)
		return view.CouplePage
	}

	// Nothing is shown before it is written, or while it is off.
	open(token, 404)
	if linked() {
		t.Fatal("the RSVP page led to a couple page that doesn't exist")
	}
	save(stranger, sampleCouplePage(), true, 0, 404)
	save(owner, sampleCouplePage(), false, 0, 200)
	save(owner, sampleCouplePage(), true, 0, 409)
	open(token, 404)
	if linked() {
		t.Fatal("a page that is off was offered to guests")
	}
	nameless := sampleCouplePage()
	nameless.Groom.Name = " "
	save(owner, nameless, true, 1, 422)
	save(owner, nameless, false, 1, 200)
	save(owner, sampleCouplePage(), true, 1, 409)
	save(owner, sampleCouplePage(), true, 2, 200)

	view := open(token, 200)
	if view.Date != "2027-12-01" || view.Page.Bride.Name != "Juhi" || len(view.Page.Bride.Facts) != 1 || !view.Page.BrideFirst || !linked() {
		t.Fatalf("guest page: %+v", view)
	}
	var settings struct {
		Page     *couplePage
		Enabled  bool
		Revision int
	}
	send("GET", nil, "", as(owner, app.couplePageSettings), 200, &settings)
	if settings.Page == nil || !settings.Enabled || settings.Revision != 3 {
		t.Fatalf("settings: %+v", settings)
	}
	send("GET", nil, "", as(stranger, app.couplePageSettings), 404, nil)
	send("POST", map[string]string{"token": token}, "https://elsewhere.example", app.guestCouplePage, 403, nil)
	open(newRSVPToken(), 404)
	open("short", 404)

	// The page ends with whatever ends the household's RSVP link.
	for _, step := range []struct{ off, on string }{
		{"UPDATE wedding_rsvp_links SET revoked_at=now() WHERE wedding_id=$1", "UPDATE wedding_rsvp_links SET revoked_at=NULL WHERE wedding_id=$1"},
		{"UPDATE wedding_rsvp_links SET expires_at=now() WHERE wedding_id=$1", "UPDATE wedding_rsvp_links SET expires_at=now()+interval '1 day' WHERE wedding_id=$1"},
		{"UPDATE weddings SET plan='invitation' WHERE id=$1", "UPDATE weddings SET plan='family' WHERE id=$1"},
		{"UPDATE wedding_functions SET family_only=true WHERE wedding_id=$1", "UPDATE wedding_functions SET family_only=false WHERE wedding_id=$1"},
	} {
		exec(step.off, wedding)
		open(token, 404)
		exec(step.on, wedding)
		open(token, 200)
	}
}
