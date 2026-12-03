package workspace

import (
	"database/sql"
	"encoding/json"
	"net/http"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

type teamAccessMember struct {
	CanInviteFamily bool   `json:"canInviteFamily"`
	PersonID        string `json:"personId"`
	Name            string `json:"name"`
	FinanceAccess   string `json:"financeAccess"`
}

const weddingOwner = `EXISTS (SELECT 1 FROM wedding_memberships
	WHERE wedding_id = $1 AND account_id = $2 AND role = 'owner')`

func (a *workspaceHTTP) teamAccess(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	var owner bool
	if err := a.store.db.QueryRowContext(ctx, "SELECT "+weddingOwner, wedding, actor).Scan(&owner); err != nil {
		workspaceFailure(w, err)
		return
	}
	if !owner {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	members, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, member *teamAccessMember) error {
		return row.Scan(&member.PersonID, &member.Name, &member.FinanceAccess, &member.CanInviteFamily)
	}, `SELECT p.id, p.name, m.finance_access, m.can_invite_family FROM wedding_memberships m
		JOIN wedding_people p ON p.wedding_id = m.wedding_id AND p.id = m.person_id
		WHERE m.wedding_id = $1 AND m.role = 'co-organizer' AND `+weddingOwner+` ORDER BY p.name, p.id`, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, members)
}

func (a *workspaceHTTP) saveTeamAccess(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, person := r.PathValue("wedding"), r.PathValue("person")
	if !workspaceUUID.MatchString(wedding) || !workspaceUUID.MatchString(person) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		FinanceAccess   *string
		CanInviteFamily *bool
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if input.FinanceAccess == nil && input.CanInviteFamily == nil {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	if input.FinanceAccess != nil {
		switch *input.FinanceAccess {
		case "none", "view", "edit":
		default:
			workspaceFailure(w, errWorkspaceInput)
			return
		}
	}
	var id string
	err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `UPDATE wedding_memberships
		SET finance_access = COALESCE($4, finance_access), can_invite_family = COALESCE($5, can_invite_family)
		WHERE wedding_id = $1 AND person_id = $3 AND role = 'co-organizer' AND `+weddingOwner+` RETURNING person_id`,
		wedding, actor, person, input.FinanceAccess, input.CanInviteFamily), &id)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *workspaceHTTP) emergencyContacts(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var section json.RawMessage
	err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `SELECT COALESCE(
		(SELECT payload FROM wedding_imported_sections WHERE wedding_id = $1 AND section_name = 'Emergency Contacts'),
		'null'::jsonb)
		FROM wedding_memberships WHERE wedding_id = $1 AND account_id = $2 AND role IN ('owner', 'co-organizer')`,
		wedding, actor), &section)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, section)
}
