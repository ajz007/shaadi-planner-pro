package commerce

import (
	"context"
	"database/sql"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestPlannerKitDownload(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_REVIEW_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("requires the disposable professional review database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var database string
	if err := db.QueryRowContext(ctx, "SELECT current_database()").Scan(&database); err != nil || database != "shaadi_professional_review" {
		t.Fatalf("use the disposable shaadi_professional_review database: %v", err)
	}
	if err := migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	planner := func(name string) string {
		t.Helper()
		var id string
		err := db.QueryRowContext(ctx, `WITH a AS (INSERT INTO workspace_accounts(identity_subject,display_name,google_email)
			VALUES ('kit-'||$1||'-'||gen_random_uuid(),$1,$1||'@example.test') RETURNING id)
			INSERT INTO professional_pilot_requests(account_id,business_name,wedding_volume) SELECT id,$1,'1-5' FROM a RETURNING account_id`, name).Scan(&id)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	decide := func(account, decision string) {
		t.Helper()
		if _, err := db.ExecContext(ctx, "INSERT INTO professional_pilot_decisions(account_id,decision) VALUES ($1,$2)", account, decision); err != nil {
			t.Fatal(err)
		}
	}
	const origin = "https://planner.example.test"
	shop := &Shop{db: db, mode: "live", origin: origin, linkSecret: "fixture-link", packages: map[string][]byte{allInOneID: []byte("zip file")}}
	mux := http.NewServeMux()
	shop.Register(mux)
	get := func(link string, want int) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", link, nil).WithContext(ctx))
		if w.Code != want {
			t.Fatalf("got %d want %d: %s", w.Code, want, w.Body)
		}
		return w
	}
	approved, pending, rejected := planner("approved"), planner("pending"), planner("rejected")
	decide(rejected, "rejected")
	decide(approved, "rejected")
	link := shop.PlannerKitLink(approved)
	get(link, 403)
	decide(approved, "approved")
	w := get(link, 200)
	if w.Body.String() != "zip file" || w.Header().Get("Content-Type") != "application/zip" ||
		!strings.Contains(w.Header().Get("Content-Disposition"), "All_in_One_English") || w.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("wrong download: %q %v", w.Body, w.Header())
	}
	get(shop.PlannerKitLink(pending), 403)
	get(shop.PlannerKitLink(rejected), 403)
	owner := planner("owner")
	if _, err := db.ExecContext(ctx, "INSERT INTO professional_organizations(owner_account_id,name) VALUES ($1,'Earlier agency')", owner); err != nil {
		t.Fatal(err)
	}
	get(shop.PlannerKitLink(owner), 200)
	// A link can't be changed to another planner's, or used at another shop.
	_, signature, _ := strings.Cut(link, ".test/planner-kit/"+approved)
	get(origin+"/planner-kit/"+pending+signature, 404)
	get(origin+"/planner-kit/"+approved, 404)
	get((&Shop{mode: "test", origin: origin, linkSecret: "fixture-link", packages: shop.packages}).PlannerKitLink(approved), 404)
	shop.packages = nil
	get(link, 503)
	if shop.PlannerKitLink(approved) != "" || (*Shop)(nil).PlannerKitLink(approved) != "" {
		t.Fatal("offered a link without the files")
	}
}
