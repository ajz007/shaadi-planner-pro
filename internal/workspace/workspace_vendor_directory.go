package workspace

import (
	"context"
	"database/sql"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

const professionalVendorMaxCount = 500

// professionalVendor is a vendor an agency reuses across weddings. It has no
// prices: those belong to one wedding and follow its finance access.
type professionalVendor struct {
	ID       string `json:"id"`
	Category string `json:"category"`
	Name     string `json:"name"`
	Phone    string `json:"phone"`
	Notes    string `json:"notes"`
	Revision int    `json:"revision"`
}

// Anyone in the agency reads and edits its vendor list; only the owner removes from it.
const professionalMember = `EXISTS (SELECT 1 FROM professional_organizations o WHERE o.id=$1 AND (o.owner_account_id=$2
	OR EXISTS (SELECT 1 FROM professional_organization_staff s WHERE s.organization_id=o.id AND s.account_id=$2)))`

func (a *workspaceHTTP) requireProfessionalMember(ctx context.Context, org, actor string) error {
	var member bool
	err := a.store.db.QueryRowContext(ctx, "SELECT "+professionalMember, org, actor).Scan(&member)
	if err == nil && !member {
		err = errWorkspaceNotFound
	}
	return err
}

// weddingAgency finds the agency of wedding $1 when account $2 works on that wedding for it.
const weddingAgency = `SELECT o.id FROM professional_organization_weddings p
	JOIN professional_organizations o ON o.id=p.organization_id
	WHERE p.wedding_id=$1 AND (o.owner_account_id=$2 OR EXISTS (
		SELECT 1 FROM professional_wedding_assignments a
		JOIN professional_organization_staff s ON s.organization_id=a.organization_id AND s.account_id=a.account_id
		WHERE a.organization_id=o.id AND a.wedding_id=p.wedding_id AND a.account_id=$2))`

type weddingVendorContact struct {
	ID       string `json:"id"`
	Category string `json:"category"`
	Name     string `json:"name"`
	Phone    string `json:"phone"`
	Booked   bool   `json:"booked"`
}

// vendorContacts lists who the vendors are and how to call them, never what they cost.
// Agency staff read it without finance access. Other organizers without that access get an empty list.
func (a *workspaceHTTP) vendorContacts(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if err := a.requireFinanceAccess(r.Context(), wedding, actor, planningOrganizer); err != nil {
		workspaceFailure(w, err)
		return
	}
	contacts, err := queryWorkspace(r.Context(), a.store.db, func(rows *sql.Rows, item *weddingVendorContact) error {
		return rows.Scan(&item.ID, &item.Category, &item.Name, &item.Phone, &item.Booked)
	}, `SELECT v.id,COALESCE(v.fields->>0,''),COALESCE(v.fields->>1,''),v.phone,
			EXISTS (SELECT 1 FROM wedding_contracts c WHERE c.wedding_id=v.wedding_id AND c.vendor_id=v.id)
		FROM wedding_vendors v WHERE v.wedding_id=$1 AND `+planningOrganizer+`
			AND (`+financeRead+` OR ($3 AND EXISTS (`+weddingAgency+`)))
		ORDER BY lower(v.fields->>0),lower(v.fields->>1),v.id`, wedding, actor, a.professionalPilot)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, contacts)
}

func (a *workspaceHTTP) listProfessionalVendors(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if err := a.requireProfessionalMember(r.Context(), org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	vendors, err := queryWorkspace(r.Context(), a.store.db, func(rows *sql.Rows, v *professionalVendor) error {
		return rows.Scan(&v.ID, &v.Category, &v.Name, &v.Phone, &v.Notes, &v.Revision)
	}, `SELECT id,category,name,phone,notes,revision FROM professional_vendors
		WHERE organization_id=$1 AND `+professionalMember+` ORDER BY lower(category),lower(name)`, org, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, vendors)
}

func (a *workspaceHTTP) saveProfessionalVendor(w http.ResponseWriter, r *http.Request, actor string) {
	org, id := r.PathValue("organization"), r.PathValue("vendor")
	if !workspaceUUID.MatchString(org) || (id != "new" && !workspaceUUID.MatchString(id)) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		Category, Name, Phone, Notes string
		Revision                     int
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	category, name := strings.TrimSpace(input.Category), strings.TrimSpace(input.Name)
	phone, notes := strings.TrimSpace(input.Phone), strings.TrimSpace(input.Notes)
	if !validLabel(category, 120) || !validLabel(name, 120) || !validGuestPhone(phone) || utf8.RuneCountInString(notes) > 500 {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	// The organization row serializes changes, so the limit and the name check hold.
	var locked string
	if err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT id FROM professional_organizations
		WHERE id=$1 AND `+professionalMember+` FOR UPDATE`, org, actor), &locked); err != nil {
		workspaceFailure(w, err)
		return
	}
	var count int
	var duplicate bool
	if err := tx.QueryRowContext(ctx, `SELECT count(*),COALESCE(bool_or(lower(category)=lower($2) AND lower(name)=lower($3) AND id::text<>$4),false)
		FROM professional_vendors WHERE organization_id=$1`, org, category, name, id).Scan(&count, &duplicate); err != nil {
		workspaceFailure(w, err)
		return
	}
	if duplicate {
		httpx.Fail(w, http.StatusConflict, "This vendor is already on your agency’s list.")
		return
	}
	if id == "new" {
		if count >= professionalVendorMaxCount {
			httpx.Fail(w, http.StatusUnprocessableEntity, "Your agency’s list can hold up to 500 vendors.")
			return
		}
		err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO professional_vendors (organization_id,category,name,phone,notes)
			VALUES ($1,$2,$3,$4,$5) RETURNING id`, org, category, name, phone, notes), &id)
	} else {
		err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE professional_vendors
			SET category=$3,name=$4,phone=$5,notes=$6,revision=revision+1,updated_at=now()
			WHERE organization_id=$1 AND id=$2 AND revision=$7 RETURNING id`, org, id, category, name, phone, notes, input.Revision), &id)
		if err == errWorkspaceNotFound {
			err = errWorkspaceConflict
		}
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]string{"id": id})
}

func (a *workspaceHTTP) removeProfessionalVendor(w http.ResponseWriter, r *http.Request, actor string) {
	org, id := r.PathValue("organization"), r.PathValue("vendor")
	if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(id) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct{ Revision int }
	if !httpx.ReadJSON(w, r, &input) {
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
	err = scanWorkspace(tx.QueryRowContext(ctx, `DELETE FROM professional_vendors
		WHERE organization_id=$1 AND id=$2 AND revision=$3 RETURNING id`, org, id, input.Revision), &id)
	if err == errWorkspaceNotFound {
		err = errWorkspaceConflict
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

// shareVendor adds a wedding's vendor to its agency's list. One already there keeps
// its details, and gains the number if it had none. It does nothing for someone who
// doesn't work on the wedding for an agency, or once the list is full.
func shareVendor(ctx context.Context, tx *sql.Tx, wedding, actor, category, name, phone string) error {
	var org string
	err := scanWorkspace(tx.QueryRowContext(ctx, weddingAgency+" FOR UPDATE OF o", wedding, actor), &org)
	if err == errWorkspaceNotFound {
		return nil
	}
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO professional_vendors (organization_id,category,name,phone)
		SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM professional_vendors WHERE organization_id=$1)<$5
		ON CONFLICT (organization_id,lower(category),lower(name)) DO UPDATE
		SET phone=EXCLUDED.phone,revision=professional_vendors.revision+1,updated_at=now()
		WHERE professional_vendors.phone='' AND EXCLUDED.phone<>''`, org, category, name, phone, professionalVendorMaxCount)
	return err
}
