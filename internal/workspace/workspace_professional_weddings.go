package workspace

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

type professionalWedding struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	Date          string     `json:"date"`
	TimeZone      string     `json:"timeZone"`
	Role          string     `json:"role"`
	ExportOnly    bool       `json:"exportOnly,omitempty"`
	AccessEndsAt  *time.Time `json:"accessEndsAt,omitempty"`
	AssignedStaff []string   `json:"assignedStaff,omitempty"`
	// The client's number, for the agency's owner only.
	ClientPhone string `json:"clientPhone,omitempty"`
}

func (a *workspaceHTTP) professionalPassAvailable(ctx context.Context, actor string) (bool, error) {
	if a.store.passMode == "" {
		return true, nil
	}
	var available bool
	err := a.store.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM family_passes
		WHERE account_id=$1 AND mode=$2 AND consumed_at IS NULL AND revoked_at IS NULL)`,
		actor, a.store.passMode).Scan(&available)
	return available, err
}

func (a *workspaceHTTP) professionalWeddingPortfolio(ctx context.Context, org, actor string, owner bool) ([]professionalWedding, error) {
	// Each returned row needs an actual wedding membership as well as agency
	// ownership or an explicitly granted, current agency assignment. Use the
	// same access/retention window as the existing My weddings list.
	projects, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *professionalWedding) error {
		return row.Scan(&item.ID, &item.Name, &item.Date, &item.TimeZone, &item.Role, &item.ExportOnly, &item.AccessEndsAt, &item.ClientPhone)
	}, `SELECT w.id, w.name, w.wedding_date::text, w.time_zone, m.role, wa.revoked_at IS NOT NULL, wa.delete_at,
		CASE WHEN o.owner_account_id=$2 THEN p.client_phone ELSE '' END
		FROM professional_organization_weddings p
		JOIN professional_organizations o ON o.id=p.organization_id
		JOIN weddings w ON w.id=p.wedding_id
		JOIN wedding_memberships m ON m.wedding_id=w.id AND m.account_id=$2
		LEFT JOIN family_wedding_access wa ON wa.wedding_id=w.id
		WHERE p.organization_id=$1 AND (
			(o.owner_account_id=$2 AND m.role='owner') OR
			(m.role='co-organizer' AND EXISTS (
				SELECT 1 FROM professional_wedding_assignments a
				JOIN professional_organization_staff s ON s.organization_id=a.organization_id AND s.account_id=a.account_id
				WHERE a.organization_id=p.organization_id AND a.wedding_id=p.wedding_id AND a.account_id=$2
			))
		) AND (wa.wedding_id IS NULL OR
			(wa.delete_at>now() AND (wa.revoked_at IS NULL OR m.role='owner')))
		ORDER BY w.wedding_date, w.id`, org, actor)
	if err != nil || !owner {
		return projects, err
	}
	type assignment struct{ wedding, account string }
	assigned, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *assignment) error {
		return row.Scan(&item.wedding, &item.account)
	}, `SELECT a.wedding_id, a.account_id FROM professional_wedding_assignments a
		JOIN professional_organizations o ON o.id=a.organization_id
		WHERE o.id=$1 AND o.owner_account_id=$2 ORDER BY a.wedding_id, a.account_id`, org, actor)
	if err != nil {
		return nil, err
	}
	byWedding := make(map[string][]string)
	for _, item := range assigned {
		byWedding[item.wedding] = append(byWedding[item.wedding], item.account)
	}
	for i := range projects {
		projects[i].AssignedStaff = byWedding[projects[i].ID]
	}
	return projects, nil
}

func (a *workspaceHTTP) createProfessionalWedding(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		Name, Date, TimeZone, CreationKey string
		ClientPhone                       string
		UseFamilyPass                     bool
		UseProfessionalCredit             bool
		TemplateID                        string
		TemplateRevision                  int
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	// Browsers may report the legacy IANA alias Asia/Calcutta. Normalize
	// it before Go template calculations and PostgreSQL entitlement checks;
	// some deployments do not recognize the legacy name in AT TIME ZONE.
	if input.TimeZone == "Asia/Calcutta" {
		input.TimeZone = "Asia/Kolkata"
	}
	_, dateErr := time.Parse(time.DateOnly, input.Date)
	location, zoneErr := time.LoadLocation(input.TimeZone)
	if zoneErr != nil || input.TimeZone == "" || input.TimeZone == "Local" {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Choose a valid venue time zone (for example, Asia/Kolkata).")
		return
	}
	if !validLabel(input.Name, 120) || dateErr != nil || !workspaceUUID.MatchString(input.CreationKey) ||
		(input.TemplateID != "" && (!workspaceUUID.MatchString(input.TemplateID) || input.TemplateRevision < 1)) ||
		(input.TemplateID == "" && input.TemplateRevision != 0) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	clientPhone, ok := professionalPhone(w, input.ClientPhone)
	if !ok {
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	if err := lockProfessionalOwner(ctx, tx, org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}

	// An identical request key returns its existing wedding before looking
	// for another pass. The owner lock serializes concurrent retries.
	var wedding string
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT wedding_id FROM professional_organization_weddings
		WHERE organization_id=$1 AND creation_key=$2`, org, input.CreationKey), &wedding)
	if err == nil {
		httpx.Reply(w, http.StatusOK, map[string]string{"id": wedding})
		return
	}
	if !errors.Is(err, errWorkspaceNotFound) {
		workspaceFailure(w, err)
		return
	}

	// A request must choose exactly one funding source when access is required.
	// Older clients can still explicitly use their personal Family Pass.
	if input.UseProfessionalCredit && (a.professionalCreditMode == "" || input.UseFamilyPass) {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Choose one available funding method for this wedding.")
		return
	}
	if !input.UseProfessionalCredit && a.store.passMode != "" && !input.UseFamilyPass {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Confirm that this wedding will use one available Family Pass.")
		return
	}
	var template professionalTemplateBody
	if input.TemplateID != "" {
		item, err := loadProfessionalTemplate(ctx, tx, org, actor, input.TemplateID)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		if item.Revision != input.TemplateRevision {
			workspaceFailure(w, errWorkspaceConflict)
			return
		}
		template = item.Contents
		// Reject invalid local times (e.g. a daylight saving gap) before
		// consuming a pass; creation and template insertion still share a tx.
		if _, err := template.localStarts(input.Date, location); err != nil {
			httpx.Fail(w, http.StatusUnprocessableEntity, "A template event time is invalid on the selected date in the venue time zone. Review the template or choose a different date.")
			return
		}
	}
	if input.UseProfessionalCredit {
		wedding, err = a.createWeddingWithCredit(ctx, tx, org, actor, strings.TrimSpace(input.Name), input.Date, input.TimeZone)
	} else {
		wedding, err = a.store.createWeddingWithPass(ctx, tx, actor, strings.TrimSpace(input.Name), input.Date, input.TimeZone)
	}
	if err == nil {
		_, err = tx.ExecContext(ctx, `INSERT INTO professional_organization_weddings
			(organization_id, wedding_id, creation_key, client_phone) VALUES ($1,$2,$3,$4)`, org, wedding, input.CreationKey, clientPhone)
	}
	if err == nil && input.TemplateID != "" {
		err = applyProfessionalTemplate(ctx, tx, wedding, input.Date, location, template)
	}
	if err == nil {
		err = tx.Commit()
	}
	workspaceCreated(w, wedding, err)
}

// The organization must be locked first. Association, original owner, and
// current entitlement are checked before granting new wedding access.
func lockProfessionalWedding(ctx context.Context, tx *sql.Tx, org, project, actor string) error {
	var id string
	return scanWorkspace(tx.QueryRowContext(ctx, `SELECT p.wedding_id
		FROM professional_organization_weddings p
		JOIN wedding_memberships m ON m.wedding_id=p.wedding_id AND m.account_id=$3 AND m.role='owner'
		WHERE p.organization_id=$1 AND p.wedding_id=$2
		AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=p.wedding_id
			AND (a.revoked_at IS NOT NULL OR a.delete_at<=now()))
		FOR UPDATE OF p`, org, project, actor), &id)
}

func (a *workspaceHTTP) assignProfessionalWeddingStaff(w http.ResponseWriter, r *http.Request, actor string) {
	org, project, member := r.PathValue("organization"), r.PathValue("project"), r.PathValue("member")
	if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(project) || !workspaceUUID.MatchString(member) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	if err := lockProfessionalOwner(ctx, tx, org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	if err := lockProfessionalWedding(ctx, tx, org, project, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	var name string
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT a.display_name FROM professional_organization_staff s
		JOIN workspace_accounts a ON a.id=s.account_id WHERE s.organization_id=$1 AND s.account_id=$2`, org, member), &name)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	var assigned, alreadyMember bool
	err = tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM professional_wedding_assignments
		WHERE organization_id=$1 AND wedding_id=$2 AND account_id=$3),
		EXISTS (SELECT 1 FROM wedding_memberships WHERE wedding_id=$2 AND account_id=$3)`,
		org, project, member).Scan(&assigned, &alreadyMember)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if assigned {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if alreadyMember {
		// Do not elevate an independently invited family member or adopt a
		// pre-existing co-organizer membership that the agency should not revoke.
		httpx.Fail(w, http.StatusConflict, "This person already has independent access to this wedding. Their existing access was not changed.")
		return
	}

	var person string
	err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO wedding_people (wedding_id,name)
		VALUES ($1,$2) RETURNING id`, project, name), &person)
	if err == nil {
		_, err = tx.ExecContext(ctx, `INSERT INTO wedding_memberships
			(wedding_id, account_id, person_id, role, finance_access, can_invite_family)
			VALUES ($1,$2,$3,'co-organizer','none',false)`, project, member, person)
	}
	if err == nil {
		_, err = tx.ExecContext(ctx, `INSERT INTO professional_wedding_assignments
			(organization_id,wedding_id,account_id) VALUES ($1,$2,$3)`, org, project, member)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *workspaceHTTP) unassignProfessionalWeddingStaff(w http.ResponseWriter, r *http.Request, actor string) {
	org, project, member := r.PathValue("organization"), r.PathValue("project"), r.PathValue("member")
	if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(project) || !workspaceUUID.MatchString(member) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	if err := lockProfessionalOwner(ctx, tx, org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	// Removal must remain possible for a refunded/expired wedding until
	// retention deletes it. Scope the mutation using the assignment row.
	var id string
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT wedding_id FROM professional_wedding_assignments
		WHERE organization_id=$1 AND wedding_id=$2 AND account_id=$3 FOR UPDATE`, org, project, member), &id)
	if err == nil {
		_, err = tx.ExecContext(ctx, `SELECT revoke_professional_wedding_access($1,$2,$3)`, org, member, project)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
