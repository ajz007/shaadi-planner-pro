package workspace

import (
	"net/http"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// Credit checkout is exposed only in the enabled pilot. Commerce rechecks
// organization ownership inside its database transaction before creating orders.
func (a *workspaceHTTP) RegisterProfessionalCreditCheckout(mux *http.ServeMux, status, create func(http.ResponseWriter, *http.Request, string)) {
	if a == nil || !a.professionalPilot || a.professionalCreditMode == "" {
		return
	}
	guard := func(next workspaceRequest) http.HandlerFunc {
		return a.protected(func(w http.ResponseWriter, r *http.Request, actor string) {
			if !a.matchesHost(r) {
				httpx.Fail(w, http.StatusForbidden, "Open the workspace from its configured address.")
				return
			}
			if !workspaceUUID.MatchString(r.PathValue("organization")) {
				workspaceFailure(w, errWorkspaceNotFound)
				return
			}
			next(w, r, actor)
		})
	}
	mux.HandleFunc("GET /api/workspace/professional/organizations/{organization}/credit-packs", guard(status))
	mux.HandleFunc("POST /api/workspace/professional/organizations/{organization}/credit-packs", guard(create))
}
