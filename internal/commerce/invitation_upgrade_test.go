package commerce

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestInvitationUpgrade(t *testing.T) {
	connection := os.Getenv("SHAADI_FAMILY_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("requires the disposable Family Pass upgrade database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var database string
	if err := db.QueryRowContext(ctx, "SELECT current_database()").Scan(&database); err != nil || database != "shaadi_family_upgrade" {
		t.Fatalf("use the disposable shaadi_family_upgrade database: %v", err)
	}
	if err := migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	suffix := strings.ToLower(rand.Text()[:10])
	var owner, wedding string
	if err := db.QueryRowContext(ctx, `INSERT INTO workspace_accounts(identity_subject,display_name) VALUES ($1,'Family') RETURNING id`,
		"upgrade-owner-"+suffix).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRowContext(ctx, `WITH wedding AS (
			INSERT INTO weddings(name,wedding_date,time_zone,plan) VALUES ('Upgrade wedding',current_date+30,'Asia/Kolkata','invitation') RETURNING id
		), person AS (INSERT INTO wedding_people(wedding_id,name) SELECT id,'Owner' FROM wedding RETURNING id, wedding_id)
		INSERT INTO wedding_memberships(wedding_id,account_id,person_id,role) SELECT wedding_id,$1,id,'owner' FROM person RETURNING wedding_id`,
		owner).Scan(&wedding); err != nil {
		t.Fatal(err)
	}

	// The gateway issues one order per product and reports its payment.
	var mu sync.Mutex
	payments := map[string]*payment{}
	amounts := map[string]int{}
	gatewayServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/orders":
			var input struct {
				Receipt string
				Amount  int
			}
			if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
				http.Error(w, "incorrect order", 400)
				return
			}
			id := fmt.Sprintf("order_Up%d%s", input.Amount, suffix)
			amounts[id] = input.Amount
			_ = json.NewEncoder(w).Encode(map[string]any{"id": id, "amount": input.Amount, "currency": currency, "receipt": input.Receipt})
		case strings.HasPrefix(r.URL.Path, "/orders/") && strings.HasSuffix(r.URL.Path, "/payments"):
			items := []payment{}
			for _, p := range payments {
				if "/orders/"+p.OrderID+"/payments" == r.URL.Path {
					items = append(items, *p)
				}
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"items": items})
		case strings.HasPrefix(r.URL.Path, "/payments/") && payments[strings.TrimPrefix(r.URL.Path, "/payments/")] != nil:
			_ = json.NewEncoder(w).Encode(payments[strings.TrimPrefix(r.URL.Path, "/payments/")])
		default:
			http.NotFound(w, r)
		}
	}))
	defer gatewayServer.Close()
	shop := &Shop{db: db, mode: "test", origin: "https://example.test", firstWeddingDiscount: 50, linkSecret: rand.Text(),
		webhookSecret: rand.Text(), gateway: gateway{url: gatewayServer.URL, client: gatewayServer.Client()},
		packages: map[string][]byte{allInOneID: []byte("zip")}, acceptInvitationPack: true}

	call := func(handler func(http.ResponseWriter, *http.Request, string), method, body string, want int) invitationPackStatus {
		t.Helper()
		r := httptest.NewRequest(method, "/api/workspace/weddings/"+wedding+"/x", strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		r.SetPathValue("wedding", wedding)
		w := httptest.NewRecorder()
		handler(w, r, owner)
		var result invitationPackStatus
		if w.Code != want || (want < 300 && json.Unmarshal(w.Body.Bytes(), &result) != nil) {
			t.Fatalf("%s: got %d, want %d: %s", method, w.Code, want, w.Body)
		}
		return result
	}
	webhook := func(kind string, p payment) {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"event": kind, "payload": map[string]any{"payment": map[string]any{"entity": p}}})
		r := httptest.NewRequest(http.MethodPost, "/api/excel/webhook", strings.NewReader(string(body))).WithContext(ctx)
		r.Header.Set("X-Razorpay-Signature", hex.EncodeToString(digest(shop.webhookSecret, string(body))))
		w := httptest.NewRecorder()
		shop.webhook(w, r)
		if w.Code < 200 || w.Code >= 300 {
			t.Fatalf("%s returned %d: %s", kind, w.Code, w.Body)
		}
	}
	pay := func(code string) payment {
		t.Helper()
		order, _, _ := strings.Cut(code, ".")
		mu.Lock()
		p := payment{ID: "pay_" + strings.TrimPrefix(order, "order_"), OrderID: order, Amount: amounts[order], Currency: currency, Status: "captured", Captured: true}
		payments[p.ID] = &p
		mu.Unlock()
		webhook("payment.captured", p)
		return p
	}
	state := func() (plan, kind string, revoked bool) {
		t.Helper()
		if err := db.QueryRowContext(ctx, `SELECT w.plan, p.kind, p.revoked_at IS NOT NULL FROM weddings w JOIN family_passes p ON p.wedding_id=w.id WHERE w.id=$1`,
			wedding).Scan(&plan, &kind, &revoked); err != nil {
			t.Fatal(err)
		}
		return
	}

	// The upgrade is offered only once the pack is paid.
	call(shop.InvitationUpgradeStatus, "GET", "", http.StatusNotFound)
	pay(call(shop.CreateInvitationPackOrder, "POST", `{"email":"pack@example.test"}`, http.StatusCreated).OrderCode)
	if s := call(shop.InvitationUpgradeStatus, "GET", "", http.StatusOK); s.Amount != 200000 || !s.OnSale || s.Paid {
		t.Fatalf("upgrade before purchase: %+v", s)
	}
	call(shop.CreateInvitationUpgradeOrder, "POST", `{"email":"pack@example.test","expectedAmount":99900}`, http.StatusConflict)
	code := call(shop.CreateInvitationUpgradeOrder, "POST", `{"email":"pack@example.test","expectedAmount":200000}`, http.StatusCreated).OrderCode
	if again := call(shop.CreateInvitationUpgradeOrder, "POST", `{"email":"pack@example.test"}`, http.StatusCreated).OrderCode; again != code {
		t.Fatal("a second upgrade checkout must reuse the pending order")
	}

	// Payment turns the same wedding and pass into the Family Pass, once.
	captured := pay(code)
	webhook("payment.captured", captured)
	if plan, kind, revoked := state(); plan != "family" || kind != "family" || revoked {
		t.Fatalf("after upgrade: %s %s revoked=%t", plan, kind, revoked)
	}
	if s := call(shop.InvitationUpgradeStatus, "GET", "", http.StatusOK); !s.Paid || s.OrderCode != "" {
		t.Fatalf("upgrade after payment: %+v", s)
	}
	call(shop.CreateInvitationUpgradeOrder, "POST", `{"email":"pack@example.test"}`, http.StatusConflict)
	call(shop.InvitationPackStatus, "GET", "", http.StatusNotFound)
	var bundle sql.NullString
	if err := db.QueryRowContext(ctx, `SELECT bundle_product FROM excel_orders WHERE razorpay_order_id=$1`, captured.OrderID).Scan(&bundle); err != nil || bundle.String != allInOneID {
		t.Fatalf("upgrade bundle: %v %v", bundle, err)
	}

	// Refunding the upgrade leaves the Invitation Pack the family paid for.
	refunded := captured
	refunded.Refunded, refunded.Status = captured.Amount, "refunded"
	mu.Lock()
	payments[refunded.ID] = &refunded
	mu.Unlock()
	webhook("refund.processed", refunded)
	if plan, kind, revoked := state(); plan != "invitation" || kind != "invitation" || revoked {
		t.Fatalf("after upgrade refund: %s %s revoked=%t", plan, kind, revoked)
	}
	if s := call(shop.InvitationUpgradeStatus, "GET", "", http.StatusOK); s.Paid {
		t.Fatalf("refunded upgrade still paid: %+v", s)
	}
}
