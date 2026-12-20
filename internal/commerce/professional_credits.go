package commerce

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"database/sql"
	"errors"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

const professionalCreditProductID = "professional-credit-pack"

type professionalCreditPack struct {
	Quantity int `json:"quantity"`
	Amount   int `json:"amount"`
}

// Parse server-authoritative quantity:price-in-paise entries. There are no
// default live prices: enabling sales requires explicit configuration.
func parseProfessionalCreditPacks(raw string) ([]professionalCreditPack, error) {
	var packs []professionalCreditPack
	seen := map[int]bool{}
	for _, entry := range strings.Split(raw, ",") {
		q, a, ok := strings.Cut(strings.TrimSpace(entry), ":")
		quantity, qErr := strconv.Atoi(q)
		amount, aErr := strconv.Atoi(a)
		if !ok || qErr != nil || aErr != nil || quantity < 1 || quantity > 100 || amount < 100 || amount > 100000000 || seen[quantity] {
			return nil, errors.New("set SHAADI_PROFESSIONAL_CREDIT_PACKS to unique quantity:amount-in-paise entries (1–100 credits, positive price)")
		}
		seen[quantity] = true
		packs = append(packs, professionalCreditPack{quantity, amount})
	}
	sort.Slice(packs, func(i, j int) bool { return packs[i].Quantity < packs[j].Quantity })
	return packs, nil
}

type professionalCreditOrderSummary struct {
	Code      string    `json:"code"`
	Quantity  int       `json:"quantity"`
	Amount    int       `json:"amount"`
	State     string    `json:"state"`
	CreatedAt time.Time `json:"createdAt"`
}

func (s *Shop) ProfessionalCreditPacks(w http.ResponseWriter, r *http.Request, actor string) {
	if s == nil {
		httpx.Reply(w, 200, map[string]any{"onSale": false, "packs": []professionalCreditPack{}, "orders": []professionalCreditOrderSummary{}})
		return
	}
	org := r.PathValue("organization")
	var authorized bool
	ctx := r.Context()
	if err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM professional_organizations WHERE id=$1 AND owner_account_id=$2)`, org, actor).Scan(&authorized); err != nil {
		s.fail(w)
		return
	}
	if !authorized {
		httpx.Fail(w, 404, "Organization unavailable.")
		return
	}
	rows, err := s.db.QueryContext(ctx, `SELECT p.razorpay_order_id,p.quantity,p.amount_paise,
		CASE WHEN p.refunded_at IS NOT NULL THEN 'refunded' WHEN p.paid_at IS NOT NULL THEN 'paid' ELSE 'pending' END,p.created_at
		FROM professional_credit_orders p JOIN professional_organizations o ON o.id=p.organization_id
		WHERE p.organization_id=$1 AND o.owner_account_id=$2 AND p.mode=$3
		ORDER BY (p.paid_at IS NULL AND p.refunded_at IS NULL) DESC,p.created_at DESC LIMIT 100`, org, actor, s.mode)
	if err != nil {
		s.fail(w)
		return
	}
	defer rows.Close()
	orders := []professionalCreditOrderSummary{}
	for rows.Next() {
		var order professionalCreditOrderSummary
		var id string
		if err := rows.Scan(&id, &order.Quantity, &order.Amount, &order.State, &order.CreatedAt); err != nil {
			s.fail(w)
			return
		}
		order.Code = s.accessCode(id)
		orders = append(orders, order)
	}
	if rows.Err() != nil {
		s.fail(w)
		return
	}
	httpx.Reply(w, 200, map[string]any{"onSale": s.acceptProfessionalCredits, "packs": s.professionalPacks, "orders": orders, "testCodeRequired": s.mode == "test" && s.testAccess != "", "test": s.mode == "test"})
}

func (s *Shop) CreateProfessionalCreditOrder(w http.ResponseWriter, r *http.Request, actor string) {
	if s == nil || !s.acceptProfessionalCredits {
		httpx.Fail(w, 503, "New professional credit orders are paused.")
		return
	}
	var input struct {
		Quantity, ExpectedAmount int
		TestAccess               string
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if s.mode == "test" && s.testAccess != "" && !hmac.Equal([]byte(s.testAccess), []byte(input.TestAccess)) {
		httpx.Fail(w, 403, "Enter the private test checkout code.")
		return
	}
	org := r.PathValue("organization")
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		s.fail(w)
		return
	}
	defer tx.Rollback()
	var email string
	err = tx.QueryRowContext(ctx, `SELECT COALESCE(a.google_email,'') FROM professional_organizations o
		JOIN workspace_accounts a ON a.id=o.owner_account_id
		WHERE o.id=$1 AND o.owner_account_id=$2 FOR UPDATE OF o`, org, actor).Scan(&email)
	if errors.Is(err, sql.ErrNoRows) {
		httpx.Fail(w, 404, "Organization unavailable.")
		return
	}
	if err != nil {
		s.fail(w)
		return
	}
	if email = cleanEmail(email); email == "" {
		httpx.Fail(w, 422, "Sign in with a verified Google email to receive your receipt.")
		return
	}
	// Existing pending quantity/quote is frozen even after prices change.
	var id string
	var amount int
	err = tx.QueryRowContext(ctx, `SELECT razorpay_order_id,amount_paise FROM professional_credit_orders
		WHERE organization_id=$1 AND mode=$2 AND quantity=$3 AND paid_at IS NULL AND refunded_at IS NULL`, org, s.mode, input.Quantity).Scan(&id, &amount)
	if err == nil {
		if amount != input.ExpectedAmount {
			httpx.Fail(w, 409, "An existing order has a different price. Open it from your purchase history.")
			return
		}
		httpx.Reply(w, 200, map[string]string{"code": s.accessCode(id)})
		return
	}
	if !errors.Is(err, sql.ErrNoRows) {
		s.fail(w)
		return
	}
	amount = 0
	for _, pack := range s.professionalPacks {
		if pack.Quantity == input.Quantity {
			amount = pack.Amount
			break
		}
	}
	if amount == 0 || amount != input.ExpectedAmount {
		httpx.Fail(w, 409, "The credit pack or price changed. Refresh to see current packs.")
		return
	}
	receipt := "pro_" + rand.Text()
	var order struct {
		ID, Currency, Receipt string
		Amount                int
	}
	err = s.gateway.request(ctx, "POST", "/orders", map[string]any{
		"amount": amount, "currency": currency, "receipt": receipt, "partial_payment": false,
		"notes": map[string]string{"product": professionalCreditProductID, "quantity": strconv.Itoa(input.Quantity)},
	}, &order)
	if err != nil || !orderID.MatchString(order.ID) || order.Amount != amount || order.Currency != currency || order.Receipt != receipt {
		s.fail(w)
		return
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO professional_credit_orders
		(razorpay_order_id,mode,organization_id,buyer_account_id,buyer_email,quantity,amount_paise,currency)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, order.ID, s.mode, org, actor, email, input.Quantity, amount, currency)
	if err != nil || tx.Commit() != nil {
		s.fail(w)
		return
	}
	httpx.Reply(w, 201, map[string]string{"code": s.accessCode(order.ID)})
}

func (s *Shop) professionalCreditPurchase(ctx context.Context, id string) (purchase, error) {
	p := purchase{Product: professionalCreditProductID}
	err := s.db.QueryRowContext(ctx, `SELECT buyer_email,COALESCE(razorpay_payment_id,''),amount_paise,currency,paid_at,refunded_at,quantity
		FROM professional_credit_orders WHERE razorpay_order_id=$1 AND mode=$2`, id, s.mode).Scan(&p.Email, &p.Payment, &p.Amount, &p.Currency, &p.PaidAt, &p.RefundedAt, &p.CreditQuantity)
	return p, err
}

// Called only after the same provider verification as existing purchases.
func (s *Shop) markProfessionalCreditPaid(ctx context.Context, id string, p purchase, pay payment) (bool, error) {
	if !pay.Captured {
		return false, nil
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var org string
	var quantity int
	err = tx.QueryRowContext(ctx, `UPDATE professional_credit_orders SET razorpay_payment_id=$1,paid_at=now(),receipt_due_at=now()
		WHERE razorpay_order_id=$2 AND mode=$3 AND amount_paise=$4 AND currency=$5 AND paid_at IS NULL AND refunded_at IS NULL
		RETURNING organization_id,quantity`, pay.ID, id, s.mode, pay.Amount, pay.Currency).Scan(&org, &quantity)
	if errors.Is(err, sql.ErrNoRows) {
		if err := tx.Commit(); err != nil {
			return false, err
		}
		current, err := s.professionalCreditPurchase(ctx, id)
		return current.PaidAt.Valid && !current.RefundedAt.Valid && current.Payment == pay.ID, err
	}
	if err != nil {
		return false, err
	}
	var grant string
	err = tx.QueryRowContext(ctx, `INSERT INTO professional_credit_grants(organization_id,mode,source,kind,quantity)
		VALUES ($1,$2,$3,'purchase',$4) RETURNING id`, org, s.mode, "purchase:"+id, quantity).Scan(&grant)
	if err != nil {
		return false, err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO professional_wedding_credits (grant_id)
		SELECT $1 FROM generate_series(1,$2::integer)`, grant, quantity); err != nil {
		return false, err
	}
	return true, tx.Commit()
}

// A provider-confirmed full refund revokes this pack only. Redeemed
// weddings retain the spent record and become export-only via the shared view.
func (s *Shop) refundProfessionalCreditOrder(ctx context.Context, id, paymentID string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var refundedAt time.Time
	err = tx.QueryRowContext(ctx, `UPDATE professional_credit_orders SET refunded_at=now(),receipt_due_at=NULL
		WHERE razorpay_order_id=$1 AND mode=$2 AND refunded_at IS NULL AND (razorpay_payment_id IS NULL OR razorpay_payment_id=$3)
		RETURNING refunded_at`, id, s.mode, paymentID).Scan(&refundedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `UPDATE professional_wedding_credits c SET revoked_at=$3 FROM professional_credit_grants g
		WHERE c.grant_id=g.id AND g.source=$1 AND g.mode=$2 AND c.revoked_at IS NULL`, "purchase:"+id, s.mode, refundedAt)
	if err != nil {
		return err
	}
	return tx.Commit()
}
