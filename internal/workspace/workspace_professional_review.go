package workspace

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strconv"
)

// Missing decisions are pending, including all pre-migration requests.
func readProfessionalPilotDecision(ctx context.Context, db workspaceQueryer, actor string) (string, int64, error) {
	var state string
	var version int64
	err := db.QueryRowContext(ctx, `SELECT decision,id FROM professional_pilot_decisions
 WHERE account_id=$1 ORDER BY id DESC LIMIT 1`, actor).Scan(&state, &version)
	if errors.Is(err, sql.ErrNoRows) {
		return "pending", 0, nil
	}
	return state, version, err
}

func queueProfessionalPilotMail(ctx context.Context, tx *sql.Tx, actor string, retryFailed bool, kinds ...string) error {
	for _, kind := range kinds {
		// Only an explicit admin retry can reset a definitive failed delivery.
		// A sent, in-flight or uncertain delivery is never reset by this method.
		_, err := tx.ExecContext(ctx, `INSERT INTO professional_pilot_mail(account_id,kind) VALUES ($1,$2)
   ON CONFLICT(account_id,kind) DO UPDATE SET status='pending',attempts=0,due_at=now(),claimed_at=NULL,updated_at=now()
   WHERE $3 AND professional_pilot_mail.status='failed'`, actor, kind, retryFailed)
		if err != nil {
			return err
		}
	}
	return nil
}

func (a *workspaceHTTP) registerProfessionalPilotReview(mux *http.ServeMux) {
	if a == nil || !a.professionalPilot || !a.professionalOnboarding || a.adminEmail == "" || a.login == nil {
		return
	}
	mux.HandleFunc("POST /admin/professional-pilot/{account}", a.reviewProfessionalPilot)
}

func (a *workspaceHTTP) reviewProfessionalPilot(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	// HTML forms must come from the configured origin. The admin session is
	// verified server-side again inside the transaction that changes access.
	if !a.matchesHost(r) || r.Header.Get("Origin") != a.origin {
		http.Error(w, "Open the admin dashboard from its configured address.", http.StatusForbidden)
		return
	}
	target := r.PathValue("account")
	if !workspaceUUID.MatchString(target) {
		http.NotFound(w, r)
		return
	}
	cookie, err := r.Cookie(workspaceSessionCookie)
	if err != nil || len(cookie.Value) != 43 {
		http.Error(w, "Sign in as admin first.", http.StatusForbidden)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	if err := r.ParseForm(); err != nil {
		http.Error(w, "Invalid review form.", http.StatusBadRequest)
		return
	}
	action := r.PostForm.Get("action")
	expected, err := strconv.ParseInt(r.PostForm.Get("version"), 10, 64)
	if err != nil || expected < 0 || (action != "approved" && action != "rejected" && action != "notify" && action != "free-wedding") {
		http.Error(w, "Invalid review action.", http.StatusBadRequest)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var reviewer string
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT s.account_id FROM workspace_sessions s
 JOIN workspace_accounts a ON a.id=s.account_id
 WHERE s.token_hash=$1 AND s.expires_at>now() AND s.admin_email=$2
 AND a.identity_subject LIKE $3 AND lower(btrim(a.google_email))=$2`, inviteHash(cookie.Value), a.adminEmail, googleSubjectPrefix+"%"), &reviewer)
	if errors.Is(err, errWorkspaceNotFound) {
		http.Error(w, "Admin access required.", http.StatusForbidden)
		return
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	// Lock the application, serializing all reviews and stale form retries.
	var email string
	var owns bool
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT COALESCE(a.google_email,''),EXISTS(SELECT 1 FROM professional_organizations o WHERE o.owner_account_id=r.account_id)
 FROM professional_pilot_requests r JOIN workspace_accounts a ON a.id=r.account_id
 WHERE r.account_id=$1 AND a.identity_subject LIKE $2 FOR UPDATE OF r`, target, googleSubjectPrefix+"%"), &email, &owns)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	email = professionalEmail(email)
	if email == "" {
		http.Error(w, "Applicant needs a verified Google email.", http.StatusConflict)
		return
	}
	status, version, err := readProfessionalPilotDecision(ctx, tx, target)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if action == status && action != "notify" {
		// A repeated submission of the already-applied decision is harmless.
		http.Redirect(w, r, "/admin/requests?pilot=reviewed#professional-pilot-requests", http.StatusSeeOther)
		return
	}
	if version != expected {
		http.Error(w, "This request changed. Reload the admin dashboard before reviewing it again.", http.StatusConflict)
		return
	}
	if action == "free-wedding" {
		a.giveFreeWedding(w, r, tx, target)
		return
	}
	if action == "notify" {
		if !a.professionalPilotNotifications {
			http.Error(w, "Pilot email notifications are disabled.", http.StatusConflict)
			return
		}
		kinds := []string{"admin_request", "applicant_received"}
		if status == "approved" {
			kinds = []string{"applicant_approved"}
		}
		if status == "rejected" {
			kinds = []string{"applicant_rejected"}
		}
		err = queueProfessionalPilotMail(ctx, tx, target, true, kinds...)
	} else {
		// Rejecting a request does not revoke established access. Approved
		// decisions are terminal; a rejected applicant may be reconsidered.
		if action == "rejected" && (status == "approved" || owns || a.professionalCreatorAllowlisted(email)) {
			http.Error(w, "Existing organization access or approval cannot be revoked by rejecting a pilot request.", http.StatusConflict)
			return
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO professional_pilot_decisions(account_id,decision,reviewed_by) VALUES ($1,$2,$3)`, target, action, reviewer)
		if err == nil && action == "approved" {
			_, err = tx.ExecContext(ctx, `UPDATE professional_pilot_mail SET status='cancelled',updated_at=now()
     WHERE account_id=$1 AND kind='applicant_rejected' AND status IN ('pending','failed')`, target)
		}
		if err == nil && a.professionalPilotNotifications {
			err = queueProfessionalPilotMail(ctx, tx, target, false, "applicant_"+action)
		}
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if action == "notify" {
		http.Redirect(w, r, "/admin/requests?pilot=queued#professional-pilot-requests", http.StatusSeeOther)
		return
	}
	http.Redirect(w, r, "/admin/requests?pilot=reviewed#professional-pilot-requests", http.StatusSeeOther)
}

// giveFreeWedding adds one complimentary credit to the planner's first agency, once
// for each planner. It commits tx, which has already checked the admin.
func (a *workspaceHTTP) giveFreeWedding(w http.ResponseWriter, r *http.Request, tx *sql.Tx, account string) {
	if a.professionalCreditMode == "" {
		http.Error(w, "Wedding credits are switched off.", http.StatusConflict)
		return
	}
	ctx := r.Context()
	source := freeWeddingSource(a.professionalCreditMode, account)
	var org string
	var given bool
	err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT id,EXISTS(SELECT 1 FROM professional_credit_grants WHERE source=$2)
 FROM professional_organizations WHERE owner_account_id=$1 ORDER BY created_at,id LIMIT 1`, account, source), &org, &given)
	if errors.Is(err, errWorkspaceNotFound) {
		http.Error(w, "The planner has to create their organization first.", http.StatusConflict)
		return
	}
	if err == nil && !given {
		_, _, err = grantComplimentaryCredits(ctx, tx, a.professionalCreditMode, org, source, 1)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	http.Redirect(w, r, "/admin/requests?pilot=free-wedding#professional-pilot-requests", http.StatusSeeOther)
}

// Ensure the interface remains usable by both the transaction and store.
var _ workspaceQueryer = (*sql.Tx)(nil)
