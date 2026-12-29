package workspace

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

type professionalPilotRequest struct {
	BusinessName  string    `json:"businessName"`
	WeddingVolume string    `json:"weddingVolume"`
	Phone         string    `json:"phone,omitempty"`
	SubmittedAt   time.Time `json:"submittedAt"`
	UpdatedAt     time.Time `json:"updatedAt"`
	Status        string    `json:"status,omitempty"`
}

func validProfessionalVolume(volume string) bool {
	switch volume {
	case "starting", "1-5", "6-15", "16-30", "31+":
		return true
	}
	return false
}

func (a *workspaceHTTP) readProfessionalPilotRequest(ctx context.Context, actor string) *professionalPilotRequest {
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	var request professionalPilotRequest
	err := a.store.db.QueryRowContext(ctx, `SELECT r.business_name,r.wedding_volume,r.phone,r.submitted_at,r.updated_at, COALESCE((SELECT d.decision FROM professional_pilot_decisions d WHERE d.account_id=r.account_id ORDER BY d.id DESC LIMIT 1),'pending')
		FROM professional_pilot_requests r WHERE r.account_id=$1`, actor).Scan(&request.BusinessName, &request.WeddingVolume, &request.Phone, &request.SubmittedAt, &request.UpdatedAt, &request.Status)
	if err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			log.Printf("professional pilot request unavailable: %T", err)
		}
		return nil
	}
	return &request
}

// Submission is an explicit request to be contacted by support, NOT approval.
// Only explicit admin approval or a verified legacy allowlist can grant access.
func (a *workspaceHTTP) submitProfessionalPilotRequest(w http.ResponseWriter, r *http.Request, actor string) {
	ctx := r.Context()
	email, err := a.professionalAccountEmail(ctx, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if email == "" {
		httpx.Fail(w, http.StatusForbidden, "Sign in with a verified Google account to request pilot access.")
		return
	}
	approved, err := a.canCreateProfessional(ctx, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if approved {
		httpx.Fail(w, http.StatusConflict, "You already have pilot access. Create an organization from your workspace.")
		return
	}
	var input struct {
		BusinessName, WeddingVolume string
		// Leaving it out, as earlier pages do, keeps the saved one.
		Phone          *string
		ContactConsent bool
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	name := strings.TrimSpace(input.BusinessName)
	if !validLabel(name, 120) || !validProfessionalVolume(input.WeddingVolume) || !input.ContactConsent {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Enter your business name, wedding volume and permission to contact you about this request.")
		return
	}
	if input.Phone != nil {
		phone, ok := professionalPhone(w, *input.Phone)
		if !ok {
			return
		}
		input.Phone = &phone
	}
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var request professionalPilotRequest
	// Distinguish an original submission from an edit without relying on
	// PostgreSQL tuple internals. Only original submissions enqueue mail.
	err = tx.QueryRowContext(ctx, `INSERT INTO professional_pilot_requests (account_id,business_name,wedding_volume,phone)
		VALUES ($1,$2,$3,COALESCE($4,'')) ON CONFLICT(account_id) DO NOTHING
		RETURNING business_name,wedding_volume,phone,submitted_at,updated_at`, actor, name, input.WeddingVolume, input.Phone).
		Scan(&request.BusinessName, &request.WeddingVolume, &request.Phone, &request.SubmittedAt, &request.UpdatedAt)
	created := err == nil
	if errors.Is(err, sql.ErrNoRows) {
		err = tx.QueryRowContext(ctx, `UPDATE professional_pilot_requests SET business_name=$2,wedding_volume=$3,phone=COALESCE($4,phone),
		updated_at=CASE WHEN business_name IS DISTINCT FROM $2 OR wedding_volume IS DISTINCT FROM $3 OR phone<>COALESCE($4,phone) THEN now() ELSE updated_at END
		WHERE account_id=$1 RETURNING business_name,wedding_volume,phone,submitted_at,updated_at`, actor, name, input.WeddingVolume, input.Phone).
			Scan(&request.BusinessName, &request.WeddingVolume, &request.Phone, &request.SubmittedAt, &request.UpdatedAt)
	}
	if err == nil {
		request.Status, _, err = readProfessionalPilotDecision(ctx, tx, actor)
	}
	if err == nil && created && a.professionalPilotNotifications {
		err = queueProfessionalPilotMail(ctx, tx, actor, false, "admin_request", "applicant_received")
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, request)
}

func (a *workspaceHTTP) noteProfessionalHomeVisit(ctx context.Context, actor string, approved bool) {
	if a.localTest {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	_, err := a.store.db.ExecContext(ctx, `INSERT INTO professional_home_visit_days (account_id,day,approved)
		SELECT id,(now() AT TIME ZONE 'Asia/Kolkata')::date,$2 FROM workspace_accounts
		WHERE id=$1 AND identity_subject LIKE $3 AND COALESCE(google_email,'')<>''
		ON CONFLICT(account_id,day) DO UPDATE SET approved=true
		WHERE EXCLUDED.approved AND NOT professional_home_visit_days.approved`, actor, approved, googleSubjectPrefix+"%")
	if err != nil {
		log.Printf("professional home visit not recorded: %T", err)
	}
}

func (a *workspaceHTTP) noteProfessionalOrganizationVisit(ctx context.Context, org, actor string) {
	if a.localTest {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	_, err := a.store.db.ExecContext(ctx, `INSERT INTO professional_organization_visit_days (organization_id,day,owner_opened,staff_opened)
		SELECT o.id,(now() AT TIME ZONE 'Asia/Kolkata')::date,o.owner_account_id=$2,o.owner_account_id<>$2
		FROM professional_organizations o JOIN workspace_accounts a ON a.id=$2
		WHERE o.id=$1 AND a.identity_subject LIKE $3 AND COALESCE(a.google_email,'')<>''
		AND (o.owner_account_id=$2 OR EXISTS (SELECT 1 FROM professional_organization_staff s
			WHERE s.organization_id=o.id AND s.account_id=$2))
		ON CONFLICT(organization_id,day) DO UPDATE SET
			owner_opened=professional_organization_visit_days.owner_opened OR EXCLUDED.owner_opened,
			staff_opened=professional_organization_visit_days.staff_opened OR EXCLUDED.staff_opened
		WHERE EXCLUDED.owner_opened AND NOT professional_organization_visit_days.owner_opened
		   OR EXCLUDED.staff_opened AND NOT professional_organization_visit_days.staff_opened`, org, actor, googleSubjectPrefix+"%")
	if err != nil {
		log.Printf("professional organization visit not recorded: %T", err)
	}
}

type professionalActivation struct {
	HasGuests          bool `json:"hasGuests"`
	HasPublishedPortal bool `json:"hasPublishedPortal"`
}

func (a *workspaceHTTP) readProfessionalActivation(ctx context.Context, org, actor string) *professionalActivation {
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	var metrics professionalActivation
	err := a.store.db.QueryRowContext(ctx, `WITH projects AS (
		SELECT p.wedding_id FROM professional_organization_weddings p
		JOIN professional_organizations o ON o.id=p.organization_id AND o.owner_account_id=$2
		JOIN wedding_memberships m ON m.wedding_id=p.wedding_id AND m.account_id=$2 AND m.role='owner'
		WHERE p.organization_id=$1 AND NOT EXISTS (SELECT 1 FROM family_wedding_access access
			WHERE access.wedding_id=p.wedding_id AND (access.delete_at<=now() OR access.revoked_at IS NOT NULL))
	)
	SELECT EXISTS (SELECT 1 FROM projects p JOIN wedding_guests g ON g.wedding_id=p.wedding_id),
		EXISTS (SELECT 1 FROM projects p JOIN professional_client_portals c ON c.wedding_id=p.wedding_id AND c.published)`, org, actor).
		Scan(&metrics.HasGuests, &metrics.HasPublishedPortal)
	if err != nil {
		log.Printf("professional activation unavailable: %T", err)
		return nil
	}
	return &metrics
}
