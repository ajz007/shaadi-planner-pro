package workspace

import (
	"context"
	"database/sql"
	"net/http"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

const professionalMyWorkLimit = 200

type professionalMyWork struct {
	Tasks []professionalOperationsTask `json:"tasks"`
	// More is set when the account has more open tasks than the list holds.
	More bool `json:"more"`
}

// professionalMyWork lists the account's own open tasks across the agency's active
// weddings: every one of them, also those due later or without a date. New ones come
// first, so a long list never cuts off a task that still counts as new.
func (a *workspaceHTTP) professionalMyWork(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	if err := a.requireProfessionalMember(ctx, org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	tasks, err := queryWorkspace(ctx, a.store.db, func(rows *sql.Rows, t *professionalOperationsTask) error {
		return rows.Scan(&t.ID, &t.WeddingID, &t.WeddingName, &t.Title, &t.Due, &t.Overdue, &t.DueToday, &t.Soon, &t.Revision, &t.New)
	}, professionalActiveProjects+`
	SELECT t.id,p.id,p.name,t.title,COALESCE(t.due_date::text,''),COALESCE(t.due_date<p.today,false),COALESCE(t.due_date=p.today,false),
		COALESCE(t.due_date BETWEEN p.today AND p.today+7,false),t.revision,t.assignee_unseen
	FROM active_projects p JOIN wedding_tasks t ON t.wedding_id=p.id AND t.assignee_id=p.person_id
	WHERE NOT t.done ORDER BY t.assignee_unseen DESC,t.due_date NULLS LAST,p.id,t.id LIMIT $3`, org, actor, professionalMyWorkLimit+1)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	work := professionalMyWork{Tasks: tasks}
	if len(tasks) > professionalMyWorkLimit {
		work.Tasks, work.More = tasks[:professionalMyWorkLimit], true
	}
	httpx.Reply(w, http.StatusOK, work)
}

// seeProfessionalMyWork records that the account has noticed the given new tasks.
// It names them, so one assigned while the list was open stays new.
func (a *workspaceHTTP) seeProfessionalMyWork(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct{ Tasks []string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if len(input.Tasks) == 0 || len(input.Tasks) > professionalMyWorkLimit {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	for _, task := range input.Tasks {
		if !workspaceUUID.MatchString(task) {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
	}
	ctx := r.Context()
	if err := a.requireProfessionalMember(ctx, org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	// The task's revision stays: nothing that others see or edit has changed.
	if _, err := a.store.db.ExecContext(ctx, professionalActiveProjects+`
		UPDATE wedding_tasks t SET assignee_unseen=false FROM active_projects p
		WHERE t.wedding_id=p.id AND t.assignee_id=p.person_id AND t.assignee_unseen AND t.id=ANY($3::uuid[])`, org, actor, input.Tasks); err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// professionalAlerts counts the account's own late and newly assigned tasks in one agency.
func (a *workspaceHTTP) professionalAlerts(ctx context.Context, org, actor string) (late, unseen int, err error) {
	err = a.store.db.QueryRowContext(ctx, professionalActiveProjects+`
		SELECT count(*) FILTER (WHERE t.due_date<p.today),count(*) FILTER (WHERE t.assignee_unseen)
		FROM active_projects p JOIN wedding_tasks t ON t.wedding_id=p.id AND t.assignee_id=p.person_id
		WHERE NOT t.done`, org, actor).Scan(&late, &unseen)
	return late, unseen, err
}
