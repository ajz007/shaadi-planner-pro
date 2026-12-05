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
	"sync/atomic"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/sesv2"
)

func TestInvitationPackCheckout(t *testing.T) {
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
	order, payID := "order_Pack"+suffix, "pay_Pack"+suffix
	amount := catalog[invitationPackID].Amount
	account := func(name string) (id string) {
		t.Helper()
		if err := db.QueryRowContext(ctx, `INSERT INTO workspace_accounts(identity_subject,display_name) VALUES ($1,'Family') RETURNING id`,
			"pack-"+name+"-"+suffix).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	owner, stranger := account("owner"), account("stranger")
	wedding := func(plan string) (id string) {
		t.Helper()
		if err := db.QueryRowContext(ctx, `WITH wedding AS (
				INSERT INTO weddings(name,wedding_date,time_zone,plan) VALUES ('Pack wedding',current_date+30,'Asia/Kolkata',$2) RETURNING id
			), person AS (INSERT INTO wedding_people(wedding_id,name) SELECT id,'Owner' FROM wedding RETURNING id, wedding_id)
			INSERT INTO wedding_memberships(wedding_id,account_id,person_id,role) SELECT wedding_id,$1,id,'owner' FROM person RETURNING wedding_id`,
			owner, plan).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	invitation := wedding("invitation")

	var current atomic.Pointer[payment]
	var orders atomic.Int32
	var receipt atomic.Pointer[string]
	gatewayServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/v2/email/outbound-emails":
			var email struct {
				Content struct {
					Simple struct {
						Body struct{ Text struct{ Data string } }
					}
				}
			}
			if err := json.NewDecoder(r.Body).Decode(&email); err != nil {
				http.Error(w, "invalid email", 400)
				return
			}
			receipt.Store(&email.Content.Simple.Body.Text.Data)
			_ = json.NewEncoder(w).Encode(map[string]string{"MessageId": "fixture"})
		case r.Method == http.MethodPost && r.URL.Path == "/orders":
			orders.Add(1)
			var input struct {
				Receipt string
				Amount  int
			}
			if err := json.NewDecoder(r.Body).Decode(&input); err != nil || input.Amount != amount {
				http.Error(w, "incorrect order", 400)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"id": order, "amount": amount, "currency": currency, "receipt": input.Receipt})
		case r.URL.Path == "/orders/"+order+"/payments":
			items := []payment{}
			if p := current.Load(); p != nil {
				items = append(items, *p)
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"items": items})
		case r.URL.Path == "/payments/"+payID && current.Load() != nil:
			_ = json.NewEncoder(w).Encode(current.Load())
		default:
			http.NotFound(w, r)
		}
	}))
	defer gatewayServer.Close()
	shop := &Shop{db: db, mode: "test", origin: "https://example.test", firstWeddingDiscount: 50, linkSecret: rand.Text(),
		webhookSecret: rand.Text(), gateway: gateway{url: gatewayServer.URL, client: gatewayServer.Client()}, packages: map[string][]byte{}}
	shop.mailer = receiptMailer{from: "receipts@example.test", client: sesv2.NewFromConfig(aws.Config{
		Region: "ap-south-1", Credentials: aws.AnonymousCredentials{}, HTTPClient: gatewayServer.Client(),
	}, func(o *sesv2.Options) { o.BaseEndpoint = aws.String(gatewayServer.URL) })}

	call := func(handler func(http.ResponseWriter, *http.Request, string), method, who, wedding, body string, want int) invitationPackStatus {
		t.Helper()
		r := httptest.NewRequest(method, "/api/workspace/weddings/"+wedding+"/invitation-pack", strings.NewReader(body)).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		r.SetPathValue("wedding", wedding)
		w := httptest.NewRecorder()
		handler(w, r, who)
		var result invitationPackStatus
		if w.Code != want || (want < 300 && json.Unmarshal(w.Body.Bytes(), &result) != nil) {
			t.Fatalf("%s %s as %s: got %d, want %d: %s", method, wedding, who, w.Code, want, w.Body)
		}
		return result
	}
	status := func(who, wedding string, want int) invitationPackStatus {
		t.Helper()
		return call(shop.InvitationPackStatus, "GET", who, wedding, "", want)
	}
	buy := func(body string, want int) invitationPackStatus {
		t.Helper()
		return call(shop.CreateInvitationPackOrder, "POST", owner, invitation, body, want)
	}
	firstOffer := func() int {
		t.Helper()
		pass, err := shop.familyPassStatus(ctx, db, owner)
		if err != nil {
			t.Fatal(err)
		}
		return pass.Quote.Amount
	}

	// Only organizers of an invitation-only wedding are offered the pack.
	status(stranger, invitation, http.StatusNotFound)
	status(owner, "not-a-wedding", http.StatusNotFound)
	if s := status(owner, invitation, http.StatusOK); s.Amount != 99900 || s.OnSale || s.Paid || s.OrderCode != "" {
		t.Fatalf("pack before sale: %+v", s)
	}
	// The organizer's Google email is offered as the receipt email.
	if _, err := db.ExecContext(ctx, "UPDATE workspace_accounts SET google_email='owner@example.test' WHERE id=$1", owner); err != nil {
		t.Fatal(err)
	}
	if s := status(owner, invitation, http.StatusOK); s.Email != "owner@example.test" {
		t.Fatalf("receipt email: %+v", s)
	}
	buy(`{"email":"pack@example.test"}`, http.StatusServiceUnavailable)
	shop.acceptInvitationPack = true
	if firstOffer() != 149900 {
		t.Fatalf("first-wedding offer before the pack: %d", firstOffer())
	}
	// A planner wedding isn't offered the pack. It is made after the offer
	// check, since a planner wedding made without a pass also ends the offer.
	status(owner, wedding("family"), http.StatusNotFound)
	buy(`{"email":"pack@example.test","expectedAmount":49900}`, http.StatusConflict)
	buy(`{"email":"not an email"}`, http.StatusBadRequest)
	code := buy(`{"email":"pack@example.test","expectedAmount":99900}`, http.StatusCreated).OrderCode
	if code == "" || buy(`{"email":"pack@example.test"}`, http.StatusCreated).OrderCode != code || orders.Load() != 1 {
		t.Fatal("a second checkout must reuse the pending order")
	}
	if status(owner, invitation, http.StatusOK).OrderCode != code {
		t.Fatal("status lost the pending order")
	}

	purchaseState := func(want string) purchaseStatus {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, "/api/excel/status", strings.NewReader(fmt.Sprintf(`{"code":%q}`, code))).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		shop.status(w, r)
		var result purchaseStatus
		if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &result) != nil || result.State != want ||
			result.Product != invitationPackID || result.Wedding != invitation {
			t.Fatalf("want %s, got %d: %s", want, w.Code, w.Body)
		}
		return result
	}
	if pending := purchaseState("pending"); pending.Checkout == nil || pending.Checkout.Amount != amount {
		t.Fatalf("pending pack has no checkout: %+v", pending)
	}
	webhook := func(kind string, p payment) {
		t.Helper()
		body, err := json.Marshal(map[string]any{"event": kind, "payload": map[string]any{"payment": map[string]any{"entity": p}}})
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(http.MethodPost, "/api/excel/webhook", strings.NewReader(string(body))).WithContext(ctx)
		r.Header.Set("X-Razorpay-Signature", hex.EncodeToString(digest(shop.webhookSecret, string(body))))
		w := httptest.NewRecorder()
		shop.webhook(w, r)
		if w.Code < 200 || w.Code >= 300 {
			t.Fatalf("%s returned %d: %s", kind, w.Code, w.Body)
		}
	}

	// Payment links one consumed invitation pass to the wedding, once.
	captured := payment{ID: payID, OrderID: order, Amount: amount, Currency: currency, Status: "captured", Captured: true}
	current.Store(&captured)
	webhook("payment.captured", captured)
	purchaseState("paid")
	webhook("payment.captured", captured)
	var passes int
	var kind string
	if err := db.QueryRowContext(ctx, `SELECT count(*), min(kind) FROM family_passes
		WHERE source=$1 AND wedding_id=$2 AND account_id=$3 AND consumed_at IS NOT NULL AND revoked_at IS NULL`,
		order, invitation, owner).Scan(&passes, &kind); err != nil || passes != 1 || kind != "invitation" {
		t.Fatalf("passes after payment: %d %q (%v)", passes, kind, err)
	}
	if s := status(owner, invitation, http.StatusOK); !s.Paid || s.OrderCode != "" {
		t.Fatalf("pack after payment: %+v", s)
	}
	buy(`{"email":"pack@example.test"}`, http.StatusConflict)
	// The pack uses up the first-wedding offer: the planner is now the upgrade.
	if firstOffer() != catalog[familyPassID].Amount {
		t.Fatalf("first-wedding offer after the pack: %d", firstOffer())
	}
	if sent, err := shop.sendReceipt(ctx); !sent || err != nil {
		t.Fatalf("receipt: %v", err)
	}
	if message := receipt.Load(); message == nil || !strings.Contains(*message, "Invitation Pack") ||
		!strings.Contains(*message, "https://example.test/#workspace") || strings.Contains(*message, "/shop/purchase#") {
		t.Fatalf("receipt: %v", message)
	}

	// A full refund revokes the pass, which closes the wedding.
	refunded := captured
	refunded.Refunded, refunded.Status = amount, "refunded"
	current.Store(&refunded)
	webhook("refund.processed", refunded)
	purchaseState("refunded")
	var revoked bool
	if err := db.QueryRowContext(ctx, `SELECT revoked_at IS NOT NULL FROM family_wedding_access WHERE wedding_id=$1`, invitation).
		Scan(&revoked); err != nil || !revoked {
		t.Fatalf("refunded pack: revoked=%t (%v)", revoked, err)
	}
	// It isn't sold again for a refunded wedding.
	if s := status(owner, invitation, http.StatusOK); !s.Paid {
		t.Fatalf("refunded wedding offered the pack again: %+v", s)
	}
}
