package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestInvitationFunnelAndDesignedDraft(t *testing.T) {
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
	const origin = "https://planner.example.test"
	app := &workspaceHTTP{store: store, origin: origin}
	mux := http.NewServeMux()
	app.Register(mux)
	count := func(origin, body string, want int) {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, "/api/funnel", strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s: got %d, want %d: %s", body, w.Code, want, w.Body.String())
		}
	}
	source := "funnel-test-" + strings.ToLower(workspaceSecret()[:8])
	sessions := func(step, source string) (n int64) {
		t.Helper()
		if err := store.db.QueryRowContext(ctx, `SELECT COALESCE(SUM(sessions), 0) FROM invitation_funnel_daily
			WHERE step = $1 AND source = $2`, step, source).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM invitation_funnel_daily WHERE source = $1", source); err != nil {
			t.Error(err)
		}
	}()

	count(origin, `{"step":"landing_view","source":"`+strings.ToUpper(source)+`"}`, http.StatusNoContent)
	count(origin, `{"step":"landing_view","source":"`+source+`"}`, http.StatusNoContent)
	count(origin, `{"step":"start_click","source":"`+source+`"}`, http.StatusNoContent)
	if views, starts := sessions("landing_view", source), sessions("start_click", source); views != 2 || starts != 1 {
		t.Fatalf("counted %d views and %d starts, want 2 and 1", views, starts)
	}
	count(origin, `{"step":"delete_everything","source":"`+source+`"}`, http.StatusBadRequest)
	// Shared invitation views are counted by the server, never by a page.
	count(origin, `{"step":"share_view","source":"`+source+`"}`, http.StatusBadRequest)
	count("https://elsewhere.example", `{"step":"landing_view","source":"`+source+`"}`, http.StatusForbidden)
	count("", `{"step":"landing_view","source":"`+source+`"}`, http.StatusForbidden)
	if views := sessions("landing_view", source); views != 2 {
		t.Fatalf("rejected requests were counted: %d views", views)
	}
	// Later steps keep their source too, so ad groups can be compared.
	for step, times := range map[string]int{"try_names": 2, "guest_edit": 3, "guest_save": 4, "wedding_created": 5, "video_render": 6, "pack_checkout": 7} {
		for range times {
			count(origin, `{"step":"`+step+`","source":"`+source+`"}`, http.StatusNoContent)
		}
	}
	// A source that isn't a plain campaign tag is counted without it.
	before := sessions("design_preview", "")
	count(origin, `{"step":"design_preview","source":"<script>"}`, http.StatusNoContent)
	if after := sessions("design_preview", ""); after != before+1 {
		t.Fatalf("unusual source not folded into direct: %d then %d", before, after)
	}

	// The report counts whole days in India time, from the start day up to
	// but not including the end day, as /admin passes them.
	now := time.Now()
	steps, sources, err := store.funnelAnalytics(ctx, now.AddDate(0, 0, -1), now.AddDate(0, 0, 2))
	if err != nil {
		t.Fatal(err)
	}
	if len(steps) != len(funnelSteps) || steps[0].Label != funnelSteps[0].Label || steps[0].Sessions < 2 {
		t.Fatalf("unexpected funnel steps %+v", steps)
	}
	found := false
	for _, row := range sources {
		if row.Source == source {
			found = row == analyticsFunnelSource{Source: source, Views: 2, Tries: 2, Starts: 1, Edits: 3, Saves: 4, Weddings: 5, Videos: 6, Checkouts: 7}
		}
	}
	if !found {
		t.Fatalf("source %q missing or miscounted in %+v", source, sources)
	}

	// A draft from the public page keeps its chosen design.
	account, err := store.syncAccount(ctx, "funnel-test:"+workspaceSecret(), "Funnel tester")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id IN (SELECT wedding_id FROM wedding_memberships WHERE account_id = $1)", account); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE id = $1", account); err != nil {
			t.Error(err)
		}
	}()
	draft := func(template, palette string) *weddingDraft {
		return &weddingDraft{Bride: "Meera", Groom: "Aarav", Function: "Wedding", FunctionTime: "19:30", Template: template, Palette: palette}
	}
	for _, bad := range []*weddingDraft{draft("not-a-design", ""), draft("royal-scroll", "neon")} {
		if _, err := store.createWeddingFromDraft(ctx, account, "Meera & Aarav", "2027-02-14", "Asia/Kolkata", bad); !errors.Is(err, errWorkspaceInput) {
			t.Fatalf("draft %+v: got %v, want invalid input", bad, err)
		}
	}
	wedding, err := store.createWeddingFromDraft(ctx, account, "Meera & Aarav", "2027-02-14", "Asia/Kolkata", draft("royal-scroll", "indigo"))
	if err != nil {
		t.Fatal(err)
	}
	var template string
	var raw []byte
	if err := store.db.QueryRowContext(ctx, "SELECT template_id, template_options FROM wedding_invitations WHERE wedding_id = $1", wedding).Scan(&template, &raw); err != nil {
		t.Fatal(err)
	}
	var options map[string]any
	if err := json.Unmarshal(raw, &options); err != nil || template != "royal-scroll" || options["palette"] != "indigo" {
		t.Fatalf("stored design %s %s, want royal-scroll in indigo", template, raw)
	}
	plain, err := store.createWeddingFromDraft(ctx, account, "Meera & Aarav", "2027-02-14", "Asia/Kolkata", draft("", ""))
	if err != nil {
		t.Fatal(err)
	}
	if err := store.db.QueryRowContext(ctx, "SELECT template_id FROM wedding_invitations WHERE wedding_id = $1", plain).Scan(&template); err != nil || template != defaultInvitationTemplate {
		t.Fatalf("draft without a design got %q (%v), want the default", template, err)
	}
}
