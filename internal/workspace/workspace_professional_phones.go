package workspace

import (
	"net/http"
	"strings"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

const professionalPhoneRefused = "Enter a phone number of up to 40 characters, or leave it empty."

// professionalPhone trims an optional number, and answers the request itself when it can't be saved.
func professionalPhone(w http.ResponseWriter, raw string) (string, bool) {
	phone := strings.TrimSpace(raw)
	if !validGuestPhone(phone) {
		httpx.Fail(w, http.StatusUnprocessableEntity, professionalPhoneRefused)
		return "", false
	}
	return phone, true
}

// The owner saves or clears the number of the agency, of a staff member or of a client.
// The query takes the organization, the record and the number.
func (a *workspaceHTTP) saveProfessionalPhone(record, query string) workspaceRequest {
	return func(w http.ResponseWriter, r *http.Request, actor string) {
		org := r.PathValue("organization")
		target := r.PathValue(record)
		if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(target) {
			workspaceFailure(w, errWorkspaceNotFound)
			return
		}
		var input struct{ Phone string }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		phone, ok := professionalPhone(w, input.Phone)
		if !ok {
			return
		}
		a.professionalOwnerWrite(w, r, actor, org, query, target, phone)
	}
}

const (
	saveOrganizationPhone = `UPDATE professional_organizations SET phone=$3 WHERE id=$1 AND id=$2 RETURNING id`
	saveStaffPhone        = `UPDATE professional_organization_staff SET phone=$3 WHERE organization_id=$1 AND account_id=$2 RETURNING account_id`
	saveClientPhone       = `UPDATE professional_organization_weddings SET client_phone=$3 WHERE organization_id=$1 AND wedding_id=$2 RETURNING wedding_id`
)
