package workspace

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"
)

// ProfessionalPilotSender sends one email. An empty html means plain text only.
type ProfessionalPilotSender func(ctx context.Context, address, subject, text, html string) (retry bool, err error)

const maxProfessionalPilotMailAttempts = 3

// Called once before serving requests. No worker exists unless the operator
// opts in and the existing SES mailer is configured. Queue rows are durable.
// kitLink returns an approved planner's private Excel download, or "" for none.
func (a *workspaceHTTP) StartProfessionalPilotNotifications(ctx context.Context, send ProfessionalPilotSender, kitLink func(account string) string) {
	if a == nil || !a.professionalPilotNotifications || a.localTest {
		return
	}
	if send == nil {
		log.Print("Professional pilot notifications queued but mailer is unavailable")
		return
	}
	a.professionalPilotMailWorker = true
	a.professionalKitLink = kitLink
	go func() {
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for {
			// A process might have died after SES accepted a message. Never auto-retry
			// a stale claim; expose the ambiguous delivery in admin instead.
			if err := a.recoverProfessionalPilotMail(ctx); err != nil && ctx.Err() == nil {
				log.Printf("Professional pilot notification claim recovery: %T", err)
			}
			for range 20 {
				worked, err := a.sendProfessionalPilotMail(ctx, send)
				if err != nil && ctx.Err() == nil {
					log.Printf("Professional pilot notification queue: %T", err)
				}
				if !worked || err != nil {
					break
				}
			}
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
}

func (a *workspaceHTTP) recoverProfessionalPilotMail(ctx context.Context) error {
	_, err := a.store.db.ExecContext(ctx, `UPDATE professional_pilot_mail SET status='uncertain',updated_at=now()
 WHERE status='sending' AND claimed_at<now()-interval '10 minutes'`)
	return err
}

type professionalPilotMailItem struct {
	account, kind, address, name, volume, state string
	attempts                                    int
}

// Claim one item transactionally across replicas, then release database locks
// before contacting SES. A known rejection may retry; unknown/network errors
// are uncertain. The application/decision transaction never waits on email.
func (a *workspaceHTTP) sendProfessionalPilotMail(ctx context.Context, send ProfessionalPilotSender) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var item professionalPilotMailItem
	err = tx.QueryRowContext(ctx, `SELECT m.account_id,m.kind,m.attempts,COALESCE(a.google_email,''),r.business_name,r.wedding_volume,
 COALESCE((SELECT d.decision FROM professional_pilot_decisions d WHERE d.account_id=m.account_id ORDER BY d.id DESC LIMIT 1),'pending')
 FROM professional_pilot_mail m JOIN professional_pilot_requests r ON r.account_id=m.account_id
 JOIN workspace_accounts a ON a.id=m.account_id AND a.identity_subject LIKE $1
 WHERE m.status='pending' AND m.due_at<=now() AND m.attempts<$2
 ORDER BY m.created_at,m.kind,m.account_id LIMIT 1 FOR UPDATE OF m SKIP LOCKED`, googleSubjectPrefix+"%", maxProfessionalPilotMailAttempts).
		Scan(&item.account, &item.kind, &item.attempts, &item.address, &item.name, &item.volume, &item.state)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	item.address = professionalEmail(item.address)
	if item.address == "" || (item.kind == "applicant_approved" && item.state != "approved") ||
		(item.kind == "applicant_rejected" && (item.state != "rejected" || a.professionalCreatorAllowlisted(item.address))) ||
		(item.kind == "admin_request" && professionalEmail(a.adminEmail) == "") {
		_, err = tx.ExecContext(ctx, `UPDATE professional_pilot_mail SET status='cancelled',updated_at=now() WHERE account_id=$1 AND kind=$2`, item.account, item.kind)
		if err == nil {
			err = tx.Commit()
		}
		return true, err
	}
	// Retain both the claim timestamp and attempt counter: the row cannot be
	// notified again until a definite SES rejection safely requeues it.
	var claim time.Time
	err = tx.QueryRowContext(ctx, `UPDATE professional_pilot_mail SET status='sending',attempts=attempts+1,claimed_at=now(),updated_at=now()
 WHERE account_id=$1 AND kind=$2 RETURNING claimed_at,attempts`, item.account, item.kind).Scan(&claim, &item.attempts)
	if err != nil {
		return false, err
	}
	if err = tx.Commit(); err != nil {
		return false, err
	}

	address, subject, body, html := a.professionalPilotMessage(item)
	retry, sendErr := send(ctx, address, subject, body, html)
	status := "sent"
	if sendErr != nil {
		status = "uncertain"
		if retry {
			status = "failed"
			if item.attempts < maxProfessionalPilotMailAttempts {
				status = "pending"
			}
		}
	}
	// Do not overwrite a different claim or a recovery decision. If finalizing
	// fails after delivery, the stale sending row will become uncertain.
	_, err = a.store.db.ExecContext(ctx, `UPDATE professional_pilot_mail SET status=$4,updated_at=now(),
 sent_at=CASE WHEN $4='sent' THEN now() ELSE sent_at END,
 due_at=CASE WHEN $4='pending' THEN now()+interval '15 minutes' ELSE due_at END
 WHERE account_id=$1 AND kind=$2 AND claimed_at=$3 AND status='sending'`, item.account, item.kind, claim, status)
	if err != nil {
		return true, err
	}
	return true, sendErr
}

func (a *workspaceHTTP) professionalPilotMessage(item professionalPilotMailItem) (address, subject, body, html string) {
	workspace := a.origin + "/#professional"
	admin := a.origin + "/admin#professional-pilot-requests"
	// Plain-text business name only, never a user-controlled subject or header.
	name := strings.Join(strings.Fields(item.name), " ")
	address = item.address
	switch item.kind {
	case "admin_request":
		address = a.adminEmail
		subject = "New wedding planner pilot request"
		body = fmt.Sprintf("A wedding planner has requested professional access.\n\nBusiness: %s\nVerified Google email: %s\nWeddings per year: %s\n\nReview the request in your private admin dashboard:\n%s\n\nSubmitting a request grants no access or credits.\n", name, item.address, item.volume, admin)
	case "applicant_received":
		subject = "We received your Shaadi Planner Pro pilot request"
		body = fmt.Sprintf("Thank you for requesting professional pilot access for %s. Your request is saved. Check its review status using your Google account:\n%s\n\nNo payment is needed. If your request is approved, your first client wedding is free.\n", name, workspace)
	case "applicant_approved":
		kit := ""
		if a.professionalKitLink != nil {
			kit = a.professionalKitLink(item.account)
		}
		var err error
		subject, body, html, err = professionalApprovedMessage(a.origin, name, item.address, a.professionalCreditMode != "", kit)
		if err != nil {
			// The plain text still has every step, so send that.
			log.Printf("Professional approval email page: %v", err)
			html = ""
		}
		return
	case "applicant_rejected":
		subject = "Update on your Shaadi Planner Pro pilot request"
		body = fmt.Sprintf("We reviewed your professional pilot request for %s. We are unable to approve it at this time. Your existing family wedding or team access is unchanged. If you have questions, contact us.\n%s\n", name, workspace)
	}
	body += "\nShaadi Planner Pro\n" + a.origin + "/contact\n"
	return
}
