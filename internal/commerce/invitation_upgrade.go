package commerce

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// The upgrade turns an Invitation Pack wedding into a Family Pass wedding in
// place, for the difference in price. The invitation, its share link and
// videos stay; guest lists, household RSVPs and the family's plan open up.
const invitationUpgradeID = "invitation-upgrade"

// invitationUpgradeStatus is offered to organizers of a wedding with a paid,
// unrevoked Invitation Pack. Once upgraded, it reports the wedding as paid.
func (s *Shop) invitationUpgradeStatus(ctx context.Context, db passReader, account, wedding string) (invitationPackStatus, error) {
	status := invitationPackStatus{Amount: catalog[invitationUpgradeID].Amount, OnSale: s.acceptInvitationPack,
		TestCode: s.mode == "test" && s.testAccess != ""}
	if !weddingUUID.MatchString(wedding) {
		return status, errNotInvitationWedding
	}
	var organizer, pack, upgraded bool
	var order string
	err := db.QueryRowContext(ctx, `SELECT
		EXISTS (SELECT 1 FROM wedding_memberships WHERE wedding_id=$1 AND account_id=$2 AND role IN ('owner','co-organizer')),
		EXISTS (SELECT 1 FROM family_passes p JOIN weddings w ON w.id=p.wedding_id
			WHERE p.wedding_id=$1 AND p.kind='invitation' AND p.revoked_at IS NULL AND w.plan='invitation'),
		EXISTS (SELECT 1 FROM family_passes WHERE wedding_id=$1 AND upgrade_source IS NOT NULL AND revoked_at IS NULL),
		COALESCE((SELECT razorpay_order_id FROM excel_orders WHERE wedding_id=$1 AND mode=$3 AND product=$4
			AND paid_at IS NULL AND refunded_at IS NULL ORDER BY created_at DESC LIMIT 1), ''),
		COALESCE((SELECT google_email FROM workspace_accounts WHERE id=$2), '')`,
		wedding, account, s.mode, invitationUpgradeID).Scan(&organizer, &pack, &upgraded, &order, &status.Email)
	if err != nil {
		return status, err
	}
	if !organizer || (!pack && !upgraded) {
		return status, errNotInvitationWedding
	}
	status.Paid = upgraded
	if order != "" && !upgraded {
		status.OrderCode = s.accessCode(order)
	}
	return status, nil
}

func (s *Shop) InvitationUpgradeStatus(w http.ResponseWriter, r *http.Request, account string) {
	if s == nil {
		httpx.Reply(w, 200, invitationPackStatus{Amount: catalog[invitationUpgradeID].Amount})
		return
	}
	status, err := s.invitationUpgradeStatus(r.Context(), s.db, account, r.PathValue("wedding"))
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

func (s *Shop) CreateInvitationUpgradeOrder(w http.ResponseWriter, r *http.Request, account string) {
	s.createWeddingOrder(w, r, account, weddingProduct{id: invitationUpgradeID, label: "Family Pass upgrade",
		paid: "This wedding already has the Family Pass. Refresh to open the planner.", status: (*Shop).invitationUpgradeStatus})
}

// grantInvitationUpgrade turns the wedding's active invitation pass into a
// family pass and opens the planner. If the pack was refunded or the wedding
// deleted meanwhile, the payment stays recorded for support to refund.
func grantInvitationUpgrade(ctx context.Context, tx *sql.Tx, order string) error {
	_, err := tx.ExecContext(ctx, `WITH upgraded AS (
			UPDATE family_passes p SET kind='family', upgrade_source=o.razorpay_order_id
			FROM excel_orders o WHERE o.razorpay_order_id=$1 AND p.wedding_id=o.wedding_id
				AND p.kind='invitation' AND p.revoked_at IS NULL AND p.upgrade_source IS NULL
			RETURNING p.wedding_id
		) UPDATE weddings SET plan='family' WHERE id IN (SELECT wedding_id FROM upgraded)`, order)
	return err
}

// revertInvitationUpgrade undoes a refunded upgrade: the wedding is an
// Invitation Pack wedding again. Planner records stay but are locked.
func revertInvitationUpgrade(ctx context.Context, tx *sql.Tx, order string) error {
	_, err := tx.ExecContext(ctx, `WITH reverted AS (
			UPDATE family_passes SET kind='invitation', upgrade_source=NULL WHERE upgrade_source=$1 RETURNING wedding_id
		) UPDATE weddings SET plan='invitation' WHERE id IN (SELECT wedding_id FROM reverted)`, order)
	return err
}
