package commerce

import (
	"context"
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

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/sesv2"
)

func TestProfessionalCreditPackConfiguration(t *testing.T) {
	packs, err := parseProfessionalCreditPacks("10:1299900,1:199900,5:749900")
	if err != nil || len(packs) != 3 || packs[0].Quantity != 1 || packs[1].Amount != 749900 {
		t.Fatalf("valid packs: %+v %v", packs, err)
	}
	for _, raw := range []string{"", "0:100", "101:100", "1:0", "1:99", "1:100,1:200", "1:-1", "5:7499.50", "five:100", "1:100000001"} {
		if _, err := parseProfessionalCreditPacks(raw); err == nil {
			t.Errorf("accepted invalid configuration %q", raw)
		}
	}
}

func TestProfessionalCreditCheckoutLifecycle(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_CREDITS_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("requires disposable migrated professional credit database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var database string
	if err := db.QueryRowContext(ctx, "SELECT current_database()").Scan(&database); err != nil || database != "shaadi_professional_credits" {
		t.Fatal("use dedicated professional credits database")
	}
	if err := migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	id := func(query string, args ...any) string {
		t.Helper()
		var out string
		if err := db.QueryRowContext(ctx, query, args...).Scan(&out); err != nil {
			t.Fatal(err)
		}
		return out
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	count := func(query string, args ...any) int {
		t.Helper()
		var n int
		if err := db.QueryRowContext(ctx, query, args...).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	owner := id("INSERT INTO workspace_accounts (identity_subject,display_name,google_email) VALUES ('credit-checkout-owner','Owner','planner@example.test') RETURNING id")
	staff := id("INSERT INTO workspace_accounts (identity_subject,display_name,google_email) VALUES ('credit-checkout-staff','Staff','staff@example.test') RETURNING id")
	org := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Checkout fixture') RETURNING id", owner)
	exec("INSERT INTO professional_organization_staff (organization_id,account_id) VALUES ($1,$2)", org, staff)
	other := id("INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Other fixture') RETURNING id", staff)

	var mu sync.Mutex
	orders := 0
	var pay payment
	var receipt string
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		switch {
		case r.Method == "POST" && r.URL.Path == "/orders":
			var input struct {
				Amount            int
				Currency, Receipt string
				Notes             map[string]string
			}
			if err := json.NewDecoder(r.Body).Decode(&input); err != nil || input.Amount != 749900 || input.Currency != "INR" || input.Notes["product"] != professionalCreditProductID || input.Notes["quantity"] != "5" {
				t.Error("incorrect professional Razorpay parameters")
				w.WriteHeader(400)
				return
			}
			orders++
			json.NewEncoder(w).Encode(map[string]any{"id": fmt.Sprintf("order_ProFixture%d", orders), "amount": input.Amount, "currency": input.Currency, "receipt": input.Receipt})
		case r.Method == "GET" && strings.HasPrefix(r.URL.Path, "/orders/"):
			items := []payment{}
			if pay.OrderID != "" {
				items = append(items, pay)
			}
			json.NewEncoder(w).Encode(map[string]any{"items": items})
		case r.Method == "GET" && r.URL.Path == "/payments/"+pay.ID:
			json.NewEncoder(w).Encode(pay)
		case r.Method == "POST" && r.URL.Path == "/v2/email/outbound-emails":
			var body struct {
				Content struct {
					Simple struct {
						Body struct{ Text struct{ Data string } }
					}
				}
			}
			if json.NewDecoder(r.Body).Decode(&body) != nil {
				t.Error("receipt request invalid")
				w.WriteHeader(400)
				return
			}
			receipt = body.Content.Simple.Body.Text.Data
			json.NewEncoder(w).Encode(map[string]string{"MessageId": "pro-receipt"})
		default:
			w.WriteHeader(404)
		}
	}))
	defer provider.Close()
	s := &Shop{db: db, mode: "test", origin: "https://example.test", linkSecret: "fixture-link", webhookSecret: "fixture-hook", testAccess: "test-code",
		professionalPacks: []professionalCreditPack{{Quantity: 5, Amount: 749900}}, gateway: gateway{url: provider.URL, key: "rzp_test_fixture", secret: "fixture-secret", client: provider.Client()}}
	s.mailer = receiptMailer{from: "receipts@example.test", client: sesv2.NewFromConfig(aws.Config{
		Region: "ap-south-1", Credentials: aws.AnonymousCredentials{}, HTTPClient: provider.Client(),
	}, func(o *sesv2.Options) { o.BaseEndpoint = aws.String(provider.URL) })}
	order := func(actor, organization, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "/api/workspace/professional/organizations/"+organization+"/credit-packs", strings.NewReader(body)).WithContext(ctx)
		req.SetPathValue("organization", organization)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		s.CreateProfessionalCreditOrder(rec, req, actor)
		return rec
	}
	want := func(rec *httptest.ResponseRecorder, code int) {
		t.Helper()
		if rec.Code != code {
			t.Fatalf("got %d want %d: %s", rec.Code, code, rec.Body)
		}
	}
	input := `{"quantity":5,"expectedAmount":749900,"testAccess":"test-code"}`
	want(order(owner, org, input), 503)
	s.acceptProfessionalCredits = true
	want(order(staff, org, input), 404)
	want(order(owner, other, input), 404)
	want(order(owner, org, `{"quantity":5,"expectedAmount":749900}`), 403)
	want(order(owner, org, `{"quantity":5,"expectedAmount":1,"testAccess":"test-code"}`), 409)
	first := order(owner, org, input)
	want(first, 201)
	var prepared struct{ Code string }
	if err := json.Unmarshal(first.Body.Bytes(), &prepared); err != nil || prepared.Code == "" {
		t.Fatalf("order response %s %v", first.Body, err)
	}
	orderID := strings.Split(prepared.Code, ".")[0]
	second := order(owner, org, input)
	want(second, 200)
	mu.Lock()
	orderCount := orders
	mu.Unlock()
	if second.Body.String() != first.Body.String() || orderCount != 1 {
		t.Fatal("duplicate order opened")
	}
	list := func(actor string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", "/api/workspace/professional/organizations/"+org+"/credit-packs", nil).WithContext(ctx)
		req.SetPathValue("organization", org)
		rec := httptest.NewRecorder()
		s.ProfessionalCreditPacks(rec, req, actor)
		return rec
	}
	want(list(staff), 404)
	listed := list(owner)
	want(listed, 200)
	if !strings.Contains(listed.Body.String(), prepared.Code) {
		t.Fatal("owner cannot recover pending order")
	}
	// The amount stays frozen even when the configured pack price changes.
	s.professionalPacks[0].Amount = 799900
	want(order(owner, org, input), 200)
	want(order(owner, org, `{"quantity":5,"expectedAmount":799900,"testAccess":"test-code"}`), 409)
	if count("SELECT count(*) FROM excel_orders WHERE razorpay_order_id=$1", orderID) != 0 {
		t.Fatal("professional order leaked into legacy fulfillment")
	}

	post := func(handler http.HandlerFunc, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "/api/excel/status", strings.NewReader(body)).WithContext(ctx)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		handler(rec, req)
		return rec
	}
	statusBody := fmt.Sprintf(`{"code":%q,"checkoutLanding":true}`, prepared.Code)
	status := post(s.status, statusBody)
	want(status, 200)
	var pending purchaseStatus
	if err := json.Unmarshal(status.Body.Bytes(), &pending); err != nil || pending.Checkout == nil || pending.Checkout.Amount != 749900 || pending.CreditQuantity != 5 {
		t.Fatalf("pending: %+v %v", pending, err)
	}
	// Turning off sales doesn't prevent settling a previously captured order.
	s.acceptProfessionalCredits = false
	if rec := post(s.status, statusBody); !strings.Contains(rec.Body.String(), "\"state\":\"pending\"") || strings.Contains(rec.Body.String(), "\"checkout\"") {
		t.Fatalf("paused checkout %s", rec.Body)
	}
	mu.Lock()
	pay = payment{ID: "pay_ProFixture", OrderID: orderID, Amount: 749900, Currency: "INR", Status: "captured", Captured: true}
	mu.Unlock()
	invalid := fmt.Sprintf(`{"code":%q,"order":%q,"payment":"pay_ProFixture","signature":"00"}`, prepared.Code, orderID)
	want(post(s.confirm, invalid), 400)
	// Concurrent status reconciliations cannot grant twice.
	results := make(chan *httptest.ResponseRecorder, 2)
	for range 2 {
		go func() { results <- post(s.status, statusBody) }()
	}
	for range 2 {
		rec := <-results
		want(rec, 200)
		if !strings.Contains(rec.Body.String(), "\"state\":\"paid\"") {
			t.Fatalf("payment not confirmed %s", rec.Body)
		}
	}
	grant := id("SELECT id FROM professional_credit_grants WHERE source=$1", "purchase:"+orderID)
	if count("SELECT count(*) FROM professional_wedding_credits WHERE grant_id=$1", grant) != 5 || count("SELECT count(*) FROM family_passes WHERE account_id=$1", owner) != 0 {
		t.Fatal("incorrect fulfillment")
	}
	if worked, err := s.sendProfessionalCreditReceipt(ctx); err != nil || !worked || !strings.Contains(receipt, "5 wedding credits") {
		t.Fatalf("receipt: %t %v %q", worked, err, receipt)
	}
	// A consumed unit is revoked on a full refund without deleting its wedding.
	project := id("INSERT INTO weddings (name,wedding_date,time_zone) VALUES ('Purchased project',current_date+10,'Asia/Kolkata') RETURNING id")
	exec(`UPDATE professional_wedding_credits SET consumed_at=now(),wedding_id=$2 WHERE id=(SELECT id FROM professional_wedding_credits WHERE grant_id=$1 LIMIT 1)`, grant, project)
	refund := func(amount int, refundID string) int {
		mu.Lock()
		current := pay
		mu.Unlock()
		body, err := json.Marshal(map[string]any{"event": "refund.processed", "payload": map[string]any{"payment": map[string]any{"entity": current}, "refund": map[string]any{"entity": map[string]any{"id": refundID, "payment_id": current.ID, "amount": amount}}}})
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest("POST", "/api/excel/webhook", strings.NewReader(string(body))).WithContext(ctx)
		req.Header.Set("X-Razorpay-Signature", hex.EncodeToString(digest(s.webhookSecret, string(body))))
		rec := httptest.NewRecorder()
		s.webhook(rec, req)
		return rec.Code
	}
	mu.Lock()
	pay.Refunded = 10000
	mu.Unlock()
	if refund(10000, "rfnd_ProPartial") != 204 || count("SELECT count(*) FROM professional_wedding_credits WHERE grant_id=$1 AND revoked_at IS NOT NULL", grant) != 0 {
		t.Fatal("partial refund automatically revoked credits")
	}
	if count("SELECT count(*) FROM professional_credit_checkout_events WHERE razorpay_order_id=$1 AND event='refund_processed'", orderID) != 1 {
		t.Fatal("partial refund not recorded")
	}
	mu.Lock()
	pay.Refunded = 749900
	pay.Status = "refunded"
	mu.Unlock()
	if refund(739900, "rfnd_ProFull") != 204 || refund(739900, "rfnd_ProFull") != 204 {
		t.Fatal("full refund failed or was not idempotent")
	}
	if count("SELECT count(*) FROM professional_wedding_credits WHERE grant_id=$1 AND revoked_at IS NOT NULL", grant) != 5 {
		t.Fatal("full refund failed to revoke exactly the pack")
	}
	if count("SELECT count(*) FROM family_wedding_access WHERE wedding_id=$1 AND revoked_at IS NOT NULL AND delete_at>now()", project) != 1 {
		t.Fatal("refunded wedding lost export window")
	}
	want(post(s.status, statusBody), 200)
	if rec := post(s.status, statusBody); !strings.Contains(rec.Body.String(), "\"state\":\"refunded\"") {
		t.Fatalf("refund status %s", rec.Body)
	}
}
