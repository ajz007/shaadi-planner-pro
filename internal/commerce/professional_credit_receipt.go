package commerce

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

func (s *Shop) sendProfessionalCreditReceipt(ctx context.Context) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var id, email, payID string
	var quantity, amount, version int
	var paid time.Time
	err = tx.QueryRowContext(ctx, `SELECT razorpay_order_id,buyer_email,razorpay_payment_id,quantity,amount_paise,paid_at,receipt_version
		FROM professional_credit_orders WHERE mode=$1 AND receipt_due_at<=now() AND refunded_at IS NULL
		ORDER BY receipt_due_at LIMIT 1 FOR UPDATE SKIP LOCKED`, s.mode).Scan(&id, &email, &payID, &quantity, &amount, &paid, &version)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	india := time.FixedZone("IST", 5*60*60+30*60)
	message := fmt.Sprintf("Shaadi Planner Pro · Professional wedding credits\n%d wedding credits\nOne-time payment: INR %d.%02d\nDate: %s\nRazorpay payment: %s\n\nYour credits have been added to your organization. Sign in with the Google account used to purchase them:\n%s/#professional\n\nPrivate purchase receipt:\n%s/shop/purchase#%s\nKeep this link private.", quantity, amount/100, amount%100, paid.In(india).Format("2 Jan 2006, 15:04 MST"), payID, s.origin, s.origin, s.accessCode(id))
	if s.mode == "test" {
		message = "Test purchase. No money was charged.\n\n" + message
	}
	sendErr := s.mailer.send(ctx, email, message, fmt.Sprintf("pro-%s-%s-%d", s.mode, id, version))
	update := "UPDATE professional_credit_orders SET receipt_due_at=NULL WHERE razorpay_order_id=$1"
	if sendErr != nil {
		update = "UPDATE professional_credit_orders SET receipt_due_at=now()+interval '15 minutes' WHERE razorpay_order_id=$1"
	}
	if _, err := tx.ExecContext(ctx, update, id); err != nil {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	return true, sendErr
}
