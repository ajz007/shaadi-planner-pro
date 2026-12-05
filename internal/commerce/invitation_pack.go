package commerce

import (
	"context"
	"crypto/hmac"
	"database/sql"
	"errors"
	"net/http"
	"regexp"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// The Invitation Pack is bought for one invitation-only wedding. Paying links
// an invitation pass to that wedding, so it can publish its invitation and
// make WhatsApp videos without the preview mark. The pass is consumed when it
// is granted, which also ends the account's first-wedding Family Pass offer.
const invitationPackID = "invitation-pack"

type invitationPackStatus struct {
	Amount    int    `json:"amount"`
	OnSale    bool   `json:"onSale"`
	Paid      bool   `json:"paid"`
	TestCode  bool   `json:"testCodeRequired"`
	OrderCode string `json:"orderCode,omitempty"`
	// Email is the organizer's Google email, offered as the receipt email.
	Email string `json:"email,omitempty"`
}

var errNotInvitationWedding = errors.New("not an invitation-only wedding the account organizes")

var weddingUUID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// invitationPackStatus reports the pack for a wedding the account organizes.
// A wedding with any pass, even a refunded one, is not offered the pack again.
func (s *Shop) invitationPackStatus(ctx context.Context, db passReader, account, wedding string) (invitationPackStatus, error) {
	status := invitationPackStatus{Amount: catalog[invitationPackID].Amount, OnSale: s.acceptInvitationPack,
		TestCode: s.mode == "test" && s.testAccess != ""}
	if !weddingUUID.MatchString(wedding) {
		return status, errNotInvitationWedding
	}
	var organizer, invitation, passed bool
	var order string
	err := db.QueryRowContext(ctx, `SELECT
		EXISTS (SELECT 1 FROM wedding_memberships WHERE wedding_id=$1 AND account_id=$2 AND role IN ('owner','co-organizer')),
		COALESCE((SELECT plan='invitation' FROM weddings WHERE id=$1), false),
		EXISTS (SELECT 1 FROM family_passes WHERE wedding_id=$1),
		COALESCE((SELECT razorpay_order_id FROM excel_orders WHERE wedding_id=$1 AND mode=$3 AND product=$4
			AND paid_at IS NULL AND refunded_at IS NULL ORDER BY created_at DESC LIMIT 1), ''),
		COALESCE((SELECT google_email FROM workspace_accounts WHERE id=$2), '')`,
		wedding, account, s.mode, invitationPackID).Scan(&organizer, &invitation, &passed, &order, &status.Email)
	if err != nil {
		return status, err
	}
	if !organizer || !invitation {
		return status, errNotInvitationWedding
	}
	status.Paid = passed
	if order != "" && !passed {
		status.OrderCode = s.accessCode(order)
	}
	return status, nil
}

func (s *Shop) InvitationPackStatus(w http.ResponseWriter, r *http.Request, account string) {
	if s == nil {
		httpx.Reply(w, 200, invitationPackStatus{Amount: catalog[invitationPackID].Amount})
		return
	}
	status, err := s.invitationPackStatus(r.Context(), s.db, account, r.PathValue("wedding"))
	if errors.Is(err, errNotInvitationWedding) {
		httpx.Fail(w, 404, "This record is unavailable.")
		return
	}
	if err != nil {
		s.fail(w)
		return
	}
	httpx.Reply(w, 200, status)
}

func (s *Shop) CreateInvitationPackOrder(w http.ResponseWriter, r *http.Request, account string) {
	s.createWeddingOrder(w, r, account, weddingProduct{id: invitationPackID, label: "Invitation Pack",
		paid: "This invitation already has its pack. Refresh to publish it.", status: (*Shop).invitationPackStatus})
}

// A weddingProduct is bought for one wedding: the Invitation Pack, or the
// upgrade from it to the Family Pass.
type weddingProduct struct {
	id, label, paid string
	status          func(*Shop, context.Context, passReader, string, string) (invitationPackStatus, error)
}

func (s *Shop) createWeddingOrder(w http.ResponseWriter, r *http.Request, account string, product weddingProduct) {
	if s == nil {
		httpx.Fail(w, 503, product.label+" orders are paused.")
		return
	}
	var input struct {
		Email, TestAccess string
		ExpectedAmount    *int
		Meta              *metaAttribution
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		s.fail(w)
		return
	}
	defer tx.Rollback()
	// Two organizers, or two tabs, reuse one order for the wedding.
	if _, err := tx.ExecContext(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", "wedding-order:"+wedding); err != nil {
		s.fail(w)
		return
	}
	status, err := product.status(s, ctx, tx, account, wedding)
	if errors.Is(err, errNotInvitationWedding) {
		httpx.Fail(w, 404, "This record is unavailable.")
		return
	}
	if err != nil {
		s.fail(w)
		return
	}
	if status.Paid {
		httpx.Fail(w, 409, product.paid)
		return
	}
	if input.ExpectedAmount != nil && *input.ExpectedAmount != status.Amount {
		httpx.Fail(w, 409, "The "+product.label+" price has changed. Refresh to see the current price.")
		return
	}
	if status.OrderCode == "" {
		if !status.OnSale {
			httpx.Fail(w, http.StatusServiceUnavailable, product.label+" orders are paused.")
			return
		}
		if s.mode == "test" && s.testAccess != "" && !hmac.Equal([]byte(s.testAccess), []byte(input.TestAccess)) {
			httpx.Fail(w, 403, "Enter the private test checkout code.")
			return
		}
		email := cleanEmail(input.Email)
		if email == "" {
			httpx.Fail(w, 400, "Enter a valid email for your receipt.")
			return
		}
		order, err := s.openOrder(ctx, tx, catalog[product.id], email, &account, s.orderAttribution(input.Meta, r.UserAgent()))
		if err == nil {
			_, err = tx.ExecContext(ctx, `UPDATE excel_orders SET wedding_id=$2 WHERE razorpay_order_id=$1`, order, wedding)
		}
		if err != nil {
			s.fail(w)
			return
		}
		status.OrderCode = s.accessCode(order)
	}
	if err := tx.Commit(); err != nil {
		s.fail(w)
		return
	}
	httpx.Reply(w, 201, status)
}

// grantInvitationPass links a paid pack's pass to its wedding. If the wedding
// was deleted, or already has a pass, the payment stays recorded without a
// second pass, for support to refund.
func grantInvitationPass(ctx context.Context, tx *sql.Tx, order string) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO family_passes (account_id, source, mode, kind, wedding_id, consumed_at)
		SELECT o.workspace_account_id, o.razorpay_order_id, o.mode, 'invitation', o.wedding_id, now()
		FROM excel_orders o JOIN weddings w ON w.id = o.wedding_id
		WHERE o.razorpay_order_id = $1 AND NOT EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id = o.wedding_id)`, order)
	return err
}
