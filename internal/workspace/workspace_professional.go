package workspace

import (
	"context"
	"database/sql"
	"net/http"
	"net/mail"
	"slices"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

type professionalOrganization struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
	// Left out when there is none.
	Phone string `json:"phone,omitempty"`
	// The account's own late and newly assigned tasks across the agency's weddings.
	Late int `json:"late,omitempty"`
	New  int `json:"new,omitempty"`
}

type professionalInvite struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Email     string     `json:"email,omitempty"`
	Phone     string     `json:"phone,omitempty"`
	ExpiresAt *time.Time `json:"expiresAt,omitempty"`
}

type professionalStaff struct {
	AccountID string `json:"accountId"`
	Name      string `json:"name"`
	Phone     string `json:"phone,omitempty"`
}

type professionalHome struct {
	CanCreate     bool                       `json:"canCreate"`
	Organizations []professionalOrganization `json:"organizations"`
	Invitations   []professionalInvite       `json:"invitations"`
	PilotRequest  *professionalPilotRequest  `json:"pilotRequest,omitempty"`
	KitLink       string                     `json:"kitLink,omitempty"`
}

type professionalDetail struct {
	Organization  professionalOrganization      `json:"organization"`
	Staff         []professionalStaff           `json:"staff"`
	Invitations   []professionalInvite          `json:"invitations"`
	Weddings      []professionalWedding         `json:"weddings"`
	PassRequired  bool                          `json:"passRequired"`
	PassAvailable bool                          `json:"passAvailable"`
	Templates     []professionalTemplateSummary `json:"templates,omitempty"`
	Credits       *professionalCreditStatus     `json:"credits,omitempty"`
	Activation    *professionalActivation       `json:"activation,omitempty"`
	Brand         *professionalBrand            `json:"brand,omitempty"`
}

func professionalEmail(raw string) string {
	email := strings.ToLower(strings.TrimSpace(raw))
	if len(email) > 254 {
		return ""
	}
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email || address.Name != "" {
		return ""
	}
	return email
}

// Only an existing, verified Google identity qualifies for hosted creation
// and invitation acceptance. Neither role nor email comes from the client.
func (a *workspaceHTTP) professionalAccountEmail(ctx context.Context, actor string) (string, error) {
	var email string
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, `SELECT COALESCE(google_email, '') FROM workspace_accounts
		WHERE id = $1 AND identity_subject LIKE $2`, actor, googleSubjectPrefix+"%"), &email)
	if err == errWorkspaceNotFound {
		return "", nil
	}
	return professionalEmail(email), err
}

func (a *workspaceHTTP) canCreateProfessional(ctx context.Context, actor string) (bool, error) {
	if a.localTest {
		return true, nil
	}
	email, err := a.professionalAccountEmail(ctx, actor)
	if err != nil || email == "" {
		return false, err
	}
	if a.professionalCreatorAllowlisted(email) {
		return true, nil
	}
	// The decision enables creation for this stable, verified account.
	// Existing allowlist access always wins, even if a request was rejected.
	status, _, err := readProfessionalPilotDecision(ctx, a.store.db, actor)
	return status == "approved", err
}

func (a *workspaceHTTP) professionalCreatorAllowlisted(email string) bool {
	if email == "" {
		return false
	}
	for _, candidate := range strings.Split(a.professionalCreators, ",") {
		if professionalEmail(candidate) == email {
			return true
		}
	}
	return false
}

func (a *workspaceHTTP) registerProfessionalWorkspace(mux *http.ServeMux) {
	guard := func(next workspaceRequest) http.HandlerFunc {
		return a.protected(func(w http.ResponseWriter, r *http.Request, actor string) {
			if !a.matchesHost(r) {
				httpx.Fail(w, http.StatusForbidden, "Open the workspace from its configured address.")
				return
			}
			next(w, r, actor)
		})
	}
	mux.HandleFunc("GET /api/workspace/professional", guard(a.professionalHome))
	if a.professionalOnboarding {
		mux.HandleFunc("POST /api/workspace/professional/pilot-request", guard(a.submitProfessionalPilotRequest))
		mux.HandleFunc("POST /api/workspace/professional/campaign", guard(a.recordProfessionalCampaign))
	}
	mux.HandleFunc("POST /api/workspace/professional/organizations", guard(a.createProfessionalOrganization))
	mux.HandleFunc("GET /api/workspace/professional/organizations/{organization}", guard(a.professionalDetail))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/free-wedding", guard(a.claimFreeWedding))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/phone", guard(a.saveProfessionalPhone("organization", saveOrganizationPhone)))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/staff/{member}/phone", guard(a.saveProfessionalPhone("member", saveStaffPhone)))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings/{project}/client-phone", guard(a.saveProfessionalPhone("project", saveClientPhone)))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/brand", guard(a.saveProfessionalBrand))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/invitations", guard(a.inviteProfessionalStaff))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/invitations/{invite}/revoke", guard(a.revokeProfessionalInvite))
	mux.HandleFunc("POST /api/workspace/professional/invitations/{invite}/accept", guard(a.acceptProfessionalInvite))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/staff/{member}/remove", guard(a.removeProfessionalStaff))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings", guard(a.createProfessionalWedding))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings/{project}/staff/{member}/assign", guard(a.assignProfessionalWeddingStaff))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings/{project}/staff/{member}/remove", guard(a.unassignProfessionalWeddingStaff))
	mux.HandleFunc("GET /api/workspace/professional/organizations/{organization}/weddings/{project}/template-draft", guard(a.professionalTemplateDraft))
	mux.HandleFunc("GET /api/workspace/professional/organizations/{organization}/templates/{template}", guard(a.getProfessionalTemplate))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/templates", guard(a.saveProfessionalTemplate))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/templates/{template}", guard(a.saveProfessionalTemplate))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/templates/{template}/remove", guard(a.removeProfessionalTemplate))
	mux.HandleFunc("GET /api/workspace/professional/organizations/{organization}/vendors", guard(a.listProfessionalVendors))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/vendors/{vendor}", guard(a.saveProfessionalVendor))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/vendors/{vendor}/remove", guard(a.removeProfessionalVendor))
	mux.HandleFunc("GET /api/workspace/professional/organizations/{organization}/my-work", guard(a.professionalMyWork))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/my-work/seen", guard(a.seeProfessionalMyWork))
	mux.HandleFunc("GET /api/workspace/professional/organizations/{organization}/operations", guard(a.professionalOperations))
	mux.HandleFunc("GET /api/workspace/professional/organizations/{organization}/weddings/{project}/client-portal", guard(a.professionalClientSettings))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings/{project}/client-portal", guard(a.saveProfessionalClientSettings))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings/{project}/client-portal/unpublish", guard(a.unpublishProfessionalClientPortal))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings/{project}/client-portal/message-checked", guard(a.checkProfessionalClientMessage))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings/{project}/client-portal/invitations", guard(a.inviteProfessionalClient))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/weddings/{project}/client-portal/invitations/{invite}/revoke", guard(a.revokeProfessionalClient))
	mux.HandleFunc("GET /api/workspace/client-portals", guard(a.clientPortalHome))
	mux.HandleFunc("POST /api/workspace/client-portals/invitations/{invite}/accept", guard(a.acceptClientPortal))
	mux.HandleFunc("GET /api/workspace/client-portals/{portal}", guard(a.clientPortalView))
}

// professionalOrganizations are the agencies the account owns or works for.
func (a *workspaceHTTP) professionalOrganizations(ctx context.Context, account string) ([]professionalOrganization, error) {
	organizations, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *professionalOrganization) error {
		return row.Scan(&item.ID, &item.Name, &item.Role)
	}, `SELECT o.id, o.name, CASE WHEN o.owner_account_id = $1 THEN 'owner' ELSE 'staff' END
		FROM professional_organizations o
		LEFT JOIN professional_organization_staff s ON s.organization_id = o.id AND s.account_id = $1
		WHERE o.owner_account_id = $1 OR s.account_id IS NOT NULL
		ORDER BY o.name, o.id`, account)
	for i := range organizations {
		if organizations[i].Late, organizations[i].New, err = a.professionalAlerts(ctx, organizations[i].ID, account); err != nil {
			return nil, err
		}
	}
	return organizations, err
}

func (a *workspaceHTTP) professionalHome(w http.ResponseWriter, r *http.Request, actor string) {
	ctx := r.Context()
	canCreate, err := a.canCreateProfessional(ctx, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	orgs, err := a.professionalOrganizations(ctx, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	invites, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *professionalInvite) error {
		return row.Scan(&item.ID, &item.Name, &item.ExpiresAt)
	}, `SELECT i.id, o.name, i.expires_at FROM professional_organization_invites i
		JOIN professional_organizations o ON o.id = i.organization_id
		JOIN workspace_accounts a ON a.id = $1 AND lower(btrim(a.google_email)) = i.email
		WHERE a.identity_subject LIKE $2 AND i.state = 'pending' AND i.expires_at > now()
		ORDER BY o.name, i.id`, actor, googleSubjectPrefix+"%")
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	result := professionalHome{CanCreate: canCreate, Organizations: orgs, Invitations: invites}
	if a.professionalOnboarding {
		// Tracking is best effort and never authorizes a request or blocks
		// an existing workspace. Application read failure is isolated too.
		result.PilotRequest = a.readProfessionalPilotRequest(ctx, actor)
		a.noteProfessionalHomeVisit(ctx, actor, canCreate)
	}
	// The same planners the shop's download accepts: approved, or already an owner.
	if result.PilotRequest != nil && result.PilotRequest.Status == "approved" ||
		slices.ContainsFunc(orgs, func(org professionalOrganization) bool { return org.Role == "owner" }) {
		result.KitLink = a.plannerKit(actor)
	}
	httpx.Reply(w, http.StatusOK, result)
}

func (a *workspaceHTTP) createProfessionalOrganization(w http.ResponseWriter, r *http.Request, actor string) {
	ctx := r.Context()
	allowed, err := a.canCreateProfessional(ctx, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if !allowed {
		httpx.Fail(w, http.StatusForbidden, "Creating an agency is available to approved pilot accounts.")
		return
	}
	var input struct{ Name, Phone string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !validLabel(input.Name, 120) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	phone, ok := professionalPhone(w, input.Phone)
	if !ok {
		return
	}
	// Retries or double-clicks with the same name return the same organization.
	// Ownership is created in the same row, not via a separate membership grant.
	var item professionalOrganization
	item.Role = "owner"
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	// One at a time for each owner, so only one organization can be their first.
	var first bool
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT id FROM workspace_accounts WHERE id = $1 FOR NO KEY UPDATE`, actor), new(string))
	if err == nil {
		err = tx.QueryRowContext(ctx, `SELECT NOT EXISTS (SELECT 1 FROM professional_organizations WHERE owner_account_id = $1)`, actor).Scan(&first)
	}
	if err == nil {
		err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO professional_organizations (owner_account_id, name, phone)
			VALUES ($1, $2, $3) ON CONFLICT (owner_account_id, (lower(name))) DO UPDATE SET name = professional_organizations.name
			RETURNING id, name, phone`, actor, strings.TrimSpace(input.Name), phone), &item.ID, &item.Name, &item.Phone)
	}
	if err == nil && first && a.professionalCreditMode != "" {
		// A planner's first client wedding is free.
		_, _, err = grantComplimentaryCredits(ctx, tx, a.professionalCreditMode, item.ID, freeWeddingSource(a.professionalCreditMode, actor), 1)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, item)
}

func (a *workspaceHTTP) professionalDetail(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	result := professionalDetail{Staff: []professionalStaff{}, Invitations: []professionalInvite{}, Weddings: []professionalWedding{}}
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, `SELECT o.id, o.name,
		CASE WHEN o.owner_account_id = $2 THEN 'owner' ELSE 'staff' END, o.phone
		FROM professional_organizations o WHERE o.id = $1 AND (o.owner_account_id = $2 OR EXISTS (
			SELECT 1 FROM professional_organization_staff s WHERE s.organization_id = o.id AND s.account_id = $2
		))`, org, actor), &result.Organization.ID, &result.Organization.Name, &result.Organization.Role, &result.Organization.Phone)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	// Staff see only their assigned projects, while only the owner receives
	// the organization roster, pending invite addresses, and pass status.
	// Expired invitations stay on the owner's list, so they can be renewed or withdrawn.
	if result.Organization.Role == "owner" {
		result.Staff, err = queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *professionalStaff) error {
			return row.Scan(&item.AccountID, &item.Name, &item.Phone)
		}, `SELECT s.account_id, a.display_name, s.phone FROM professional_organization_staff s
			JOIN professional_organizations o ON o.id = s.organization_id
			JOIN workspace_accounts a ON a.id = s.account_id
			WHERE o.id = $1 AND o.owner_account_id = $2 ORDER BY a.display_name, s.account_id`, org, actor)
		if err == nil {
			result.Invitations, err = queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *professionalInvite) error {
				return row.Scan(&item.ID, &item.Name, &item.Email, &item.ExpiresAt, &item.Phone)
			}, `SELECT i.id, o.name, i.email, i.expires_at, i.phone FROM professional_organization_invites i
				JOIN professional_organizations o ON o.id = i.organization_id
				WHERE o.id = $1 AND o.owner_account_id = $2 AND i.state = 'pending'
				ORDER BY i.email`, org, actor)
		}
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	result.Weddings, err = a.professionalWeddingPortfolio(ctx, org, actor, result.Organization.Role == "owner")
	if err == nil && result.Organization.Role == "owner" {
		result.PassRequired = a.store.passMode != ""
		result.PassAvailable, err = a.professionalPassAvailable(ctx, actor)
		if err == nil {
			result.Brand, err = a.readProfessionalBrand(ctx, org)
		}
		if err == nil {
			result.Templates, err = a.professionalTemplateSummaries(ctx, org, actor)
		}
		if err == nil && a.professionalCreditMode != "" {
			// Billing is owner-only; staff never receive balance or grant history.
			result.Credits, err = a.professionalCredits(ctx, org, actor)
		}
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if a.professionalOnboarding {
		if result.Organization.Role == "owner" {
			result.Activation = a.readProfessionalActivation(ctx, org, actor)
		}
		a.noteProfessionalOrganizationVisit(ctx, org, actor)
	}
	httpx.Reply(w, http.StatusOK, result)
}

// Serialize organization writes on its row. All owner mutations derive their
// permission from the authenticated account and lock the organization first.
func lockProfessionalOwner(ctx context.Context, tx *sql.Tx, org, actor string) error {
	var id string
	return scanWorkspace(tx.QueryRowContext(ctx, `SELECT id FROM professional_organizations
		WHERE id = $1 AND owner_account_id = $2 FOR UPDATE`, org, actor), &id)
}

func (a *workspaceHTTP) inviteProfessionalStaff(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct{ Email, Phone string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	email := professionalEmail(input.Email)
	if email == "" {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	phone, ok := professionalPhone(w, input.Phone)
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
	var alreadyMember bool
	err = tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM workspace_accounts a
		WHERE lower(btrim(a.google_email)) = $3 AND (a.id = $2 OR EXISTS (
			SELECT 1 FROM professional_organization_staff s WHERE s.organization_id = $1 AND s.account_id = a.id
		)))`, org, actor, email).Scan(&alreadyMember)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if alreadyMember {
		httpx.Fail(w, http.StatusConflict, "This email already belongs to the organization.")
		return
	}
	// Reinviting restores an expired/revoked invite; the same email can only
	// have one outstanding invite per organization. Renewing one sends no phone,
	// which keeps the number it had; a withdrawn or used invite starts again.
	var id string
	err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO professional_organization_invites AS i (organization_id, email, expires_at, phone)
		VALUES ($1, $2, now() + interval '7 days', $3) ON CONFLICT (organization_id, email)
		DO UPDATE SET state = 'pending', expires_at = EXCLUDED.expires_at, created_at = now(),
			phone = CASE WHEN EXCLUDED.phone = '' AND i.state = 'pending' THEN i.phone ELSE EXCLUDED.phone END
		RETURNING id`, org, email, phone), &id)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]string{"id": id})
}

func (a *workspaceHTTP) acceptProfessionalInvite(w http.ResponseWriter, r *http.Request, actor string) {
	invite := r.PathValue("invite")
	if !workspaceUUID.MatchString(invite) {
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
	var org, owner string
	// The first query discovers an organization only from a matching, verified
	// email. Lock its row before rechecking and consuming the invitation.
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT o.id, o.owner_account_id
		FROM professional_organizations o JOIN professional_organization_invites i ON i.organization_id = o.id
		JOIN workspace_accounts a ON a.id = $2 AND lower(btrim(a.google_email)) = i.email
		WHERE i.id = $1 AND i.state = 'pending' AND i.expires_at > now() AND a.identity_subject LIKE $3
		FOR UPDATE OF o`, invite, actor, googleSubjectPrefix+"%"), &org, &owner)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if owner == actor {
		workspaceFailure(w, errWorkspaceConflict)
		return
	}
	var phone string
	err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE professional_organization_invites i SET state = 'accepted'
		FROM workspace_accounts a WHERE i.id = $1 AND i.organization_id = $2 AND a.id = $3
		AND i.email = lower(btrim(a.google_email)) AND a.identity_subject LIKE $4
		AND i.state = 'pending' AND i.expires_at > now() RETURNING i.phone`, invite, org, actor, googleSubjectPrefix+"%"), &phone)
	if err == nil {
		_, err = tx.ExecContext(ctx, `INSERT INTO professional_organization_staff (organization_id, account_id, phone)
			VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, org, actor, phone)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]string{"id": org})
}

func (a *workspaceHTTP) revokeProfessionalInvite(w http.ResponseWriter, r *http.Request, actor string) {
	org, invite := r.PathValue("organization"), r.PathValue("invite")
	if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(invite) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	a.professionalOwnerWrite(w, r, actor, org, `UPDATE professional_organization_invites SET state = 'revoked'
		WHERE organization_id = $1 AND id = $2 AND state = 'pending' RETURNING id`, invite)
}

func (a *workspaceHTTP) removeProfessionalStaff(w http.ResponseWriter, r *http.Request, actor string) {
	org, member := r.PathValue("organization"), r.PathValue("member")
	if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(member) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	// The owner's role is not a staff row, so this cannot remove an owner.
	// Migration 046's trigger revokes only agency-derived project memberships
	// in this transaction; independently granted wedding access is preserved.
	a.professionalOwnerWrite(w, r, actor, org, `DELETE FROM professional_organization_staff
		WHERE organization_id = $1 AND account_id = $2 RETURNING account_id`, member)
}

func (a *workspaceHTTP) professionalOwnerWrite(w http.ResponseWriter, r *http.Request, actor, org, query, target string, values ...any) {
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
	var id string
	err = scanWorkspace(tx.QueryRowContext(ctx, query, append([]any{org, target}, values...)...), &id)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
