package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

const (
	professionalTemplateMaxFunctions = 40
	professionalTemplateMaxTasks     = 200
	professionalTemplateMaxOffset    = 730
	professionalTemplateMaxCount     = 30
)

type professionalTemplateFunction struct {
	Name       string `json:"name"`
	DayOffset  int    `json:"dayOffset"`
	Time       string `json:"time"`
	Duration   *int   `json:"duration"`
	FamilyOnly bool   `json:"familyOnly"`
}
type professionalTemplateTask struct {
	Title         string `json:"title"`
	DueOffset     *int   `json:"dueOffset"`
	FunctionIndex *int   `json:"functionIndex"`
}
type professionalTemplateBody struct {
	Functions []professionalTemplateFunction `json:"functions"`
	Tasks     []professionalTemplateTask     `json:"tasks"`
}
type professionalTemplateSummary struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	Revision      int    `json:"revision"`
	FunctionCount int    `json:"functionCount"`
	TaskCount     int    `json:"taskCount"`
}
type professionalTemplate struct {
	ID       string                   `json:"id"`
	Name     string                   `json:"name"`
	Revision int                      `json:"revision"`
	Contents professionalTemplateBody `json:"contents"`
}

func validProfessionalOffset(offset int) bool {
	return offset >= -professionalTemplateMaxOffset && offset <= professionalTemplateMaxOffset
}

func (b *professionalTemplateBody) validate() error {
	if len(b.Functions) > professionalTemplateMaxFunctions || len(b.Tasks) > professionalTemplateMaxTasks ||
		len(b.Functions)+len(b.Tasks) == 0 {
		return errWorkspaceInput
	}
	if b.Functions == nil {
		b.Functions = []professionalTemplateFunction{}
	}
	if b.Tasks == nil {
		b.Tasks = []professionalTemplateTask{}
	}
	for i := range b.Functions {
		f := &b.Functions[i]
		f.Name = strings.TrimSpace(f.Name)
		clock, err := time.Parse("15:04", f.Time)
		if !validLabel(f.Name, 120) || !validProfessionalOffset(f.DayOffset) || err != nil || clock.Format("15:04") != f.Time ||
			(f.Duration != nil && (*f.Duration < 1 || *f.Duration > 1440)) {
			return errWorkspaceInput
		}
	}
	for i := range b.Tasks {
		t := &b.Tasks[i]
		t.Title = strings.TrimSpace(t.Title)
		if !validLabel(t.Title, 240) || (t.DueOffset != nil && !validProfessionalOffset(*t.DueOffset)) ||
			(t.FunctionIndex != nil && (*t.FunctionIndex < 0 || *t.FunctionIndex >= len(b.Functions))) {
			return errWorkspaceInput
		}
	}
	return nil
}

// Offsets are venue calendar days, NOT elapsed 24-hour periods in a
// timezone with daylight-saving transitions.
func professionalDateOffset(base, date string) (int, error) {
	a, err := time.Parse(time.DateOnly, base)
	if err != nil {
		return 0, err
	}
	b, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return 0, err
	}
	days := int(b.Sub(a) / (24 * time.Hour))
	if !validProfessionalOffset(days) {
		return 0, errWorkspaceInput
	}
	return days, nil
}
func (b professionalTemplateBody) localStarts(date string, location *time.Location) ([]time.Time, error) {
	base, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return nil, err
	}
	starts := make([]time.Time, len(b.Functions))
	const layout = "2006-01-02T15:04"
	for i, f := range b.Functions {
		local := base.AddDate(0, 0, f.DayOffset).Format(time.DateOnly) + "T" + f.Time
		start, err := time.ParseInLocation(layout, local, location)
		if err != nil || start.Format(layout) != local {
			return nil, errWorkspaceInput
		}
		starts[i] = start
	}
	return starts, nil
}

func (a *workspaceHTTP) professionalTemplateSummaries(ctx context.Context, org, actor string) ([]professionalTemplateSummary, error) {
	return queryWorkspace(ctx, a.store.db, func(rows *sql.Rows, t *professionalTemplateSummary) error {
		return rows.Scan(&t.ID, &t.Name, &t.Revision, &t.FunctionCount, &t.TaskCount)
	}, `SELECT t.id,t.name,t.revision,jsonb_array_length(t.contents->'functions'),jsonb_array_length(t.contents->'tasks')
		FROM professional_wedding_templates t JOIN professional_organizations o ON o.id=t.organization_id
		WHERE t.organization_id=$1 AND o.owner_account_id=$2 ORDER BY lower(t.name),t.id`, org, actor)
}

func loadProfessionalTemplate(ctx context.Context, db workspaceQueryer, org, actor, id string) (professionalTemplate, error) {
	var item professionalTemplate
	var body []byte
	err := scanWorkspace(db.QueryRowContext(ctx, `SELECT t.id,t.name,t.revision,t.contents
		FROM professional_wedding_templates t JOIN professional_organizations o ON o.id=t.organization_id
		WHERE t.organization_id=$1 AND o.owner_account_id=$2 AND t.id=$3`, org, actor, id),
		&item.ID, &item.Name, &item.Revision, &body)
	if err != nil {
		return item, err
	}
	if err = json.Unmarshal(body, &item.Contents); err != nil {
		return item, err
	}
	return item, item.Contents.validate()
}
func (a *workspaceHTTP) getProfessionalTemplate(w http.ResponseWriter, r *http.Request, actor string) {
	org, id := r.PathValue("organization"), r.PathValue("template")
	if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(id) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	item, err := loadProfessionalTemplate(r.Context(), a.store.db, org, actor, id)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, item)
}

func (a *workspaceHTTP) saveProfessionalTemplate(w http.ResponseWriter, r *http.Request, actor string) {
	org, id := r.PathValue("organization"), r.PathValue("template")
	if !workspaceUUID.MatchString(org) || (id != "" && !workspaceUUID.MatchString(id)) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		Name     string
		Revision int
		Reviewed bool
		Contents professionalTemplateBody
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !input.Reviewed || !validLabel(input.Name, 120) || input.Contents.validate() != nil ||
		(id == "" && input.Revision != 0) || (id != "" && input.Revision < 1) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	input.Name = strings.TrimSpace(input.Name)
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	if err = lockProfessionalOwner(ctx, tx, org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	if id != "" {
		item, err := loadProfessionalTemplate(ctx, tx, org, actor, id)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		if item.Revision != input.Revision {
			workspaceFailure(w, errWorkspaceConflict)
			return
		}
	} else {
		var count int
		if err = tx.QueryRowContext(ctx, "SELECT count(*) FROM professional_wedding_templates WHERE organization_id=$1", org).Scan(&count); err != nil {
			workspaceFailure(w, err)
			return
		}
		if count >= professionalTemplateMaxCount {
			httpx.Fail(w, http.StatusUnprocessableEntity, "You can save up to 30 templates per organization.")
			return
		}
	}
	var duplicate bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM professional_wedding_templates
		WHERE organization_id=$1 AND lower(name)=lower($2) AND id IS DISTINCT FROM NULLIF($3,'')::uuid)`, org, input.Name, id).Scan(&duplicate); err != nil {
		workspaceFailure(w, err)
		return
	}
	if duplicate {
		httpx.Fail(w, http.StatusConflict, "A template with this name already exists.")
		return
	}
	body, err := json.Marshal(input.Contents)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	var revision int
	status := http.StatusOK
	if id == "" {
		err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO professional_wedding_templates (organization_id,name,contents)
			VALUES ($1,$2,$3::jsonb) RETURNING id,revision`, org, input.Name, string(body)), &id, &revision)
		status = http.StatusCreated
	} else {
		err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE professional_wedding_templates
			SET name=$3,contents=$4::jsonb,revision=revision+1,updated_at=now()
			WHERE organization_id=$1 AND id=$2 AND revision=$5 RETURNING revision`, org, id, input.Name, string(body), input.Revision), &revision)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, status, professionalTemplateSummary{ID: id, Name: input.Name, Revision: revision, FunctionCount: len(input.Contents.Functions), TaskCount: len(input.Contents.Tasks)})
}

func (a *workspaceHTTP) removeProfessionalTemplate(w http.ResponseWriter, r *http.Request, actor string) {
	org, id := r.PathValue("organization"), r.PathValue("template")
	if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(id) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct{ Revision int }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if input.Revision < 1 {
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
	if err = lockProfessionalOwner(ctx, tx, org, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	item, err := loadProfessionalTemplate(ctx, tx, org, actor, id)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if item.Revision != input.Revision {
		workspaceFailure(w, errWorkspaceConflict)
		return
	}
	_, err = tx.ExecContext(ctx, "DELETE FROM professional_wedding_templates WHERE organization_id=$1 AND id=$2 AND revision=$3", org, id, item.Revision)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// Return an editable draft, never a stored copy. The owner explicitly
// reviews free-text labels and decides which ones to retain.
func (a *workspaceHTTP) professionalTemplateDraft(w http.ResponseWriter, r *http.Request, actor string) {
	org, project := r.PathValue("organization"), r.PathValue("project")
	if !workspaceUUID.MatchString(org) || !workspaceUUID.MatchString(project) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var date, zone string
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT w.wedding_date::text,w.time_zone
		FROM professional_organization_weddings p JOIN professional_organizations o ON o.id=p.organization_id
		JOIN weddings w ON w.id=p.wedding_id JOIN wedding_memberships m ON m.wedding_id=w.id AND m.account_id=$2 AND m.role='owner'
		WHERE p.organization_id=$1 AND o.owner_account_id=$2 AND p.wedding_id=$3
		AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=w.id AND (a.revoked_at IS NOT NULL OR a.delete_at<=now()))`, org, actor, project), &date, &zone)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	location, err := time.LoadLocation(zone)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	type event struct {
		id    string
		start time.Time
		value professionalTemplateFunction
	}
	events, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, e *event) error {
		return rows.Scan(&e.id, &e.value.Name, &e.start, &e.value.Duration, &e.value.FamilyOnly)
	}, `SELECT id,name,starts_at,duration_minutes,family_only FROM wedding_functions WHERE wedding_id=$1 ORDER BY starts_at,id LIMIT $2`, project, professionalTemplateMaxFunctions+1)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	type task struct {
		title         string
		due, function *string
	}
	tasks, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, t *task) error {
		return rows.Scan(&t.title, &t.due, &t.function)
	}, `SELECT title,due_date::text,function_id::text FROM wedding_tasks WHERE wedding_id=$1 ORDER BY due_date NULLS LAST,id LIMIT $2`, project, professionalTemplateMaxTasks+1)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if len(events) > professionalTemplateMaxFunctions || len(tasks) > professionalTemplateMaxTasks {
		httpx.Fail(w, http.StatusUnprocessableEntity, "This wedding is larger than a single template (40 events and 200 tasks). Create a smaller template manually.")
		return
	}
	body := professionalTemplateBody{Functions: []professionalTemplateFunction{}, Tasks: []professionalTemplateTask{}}
	index := map[string]int{}
	for i, e := range events {
		value := e.value
		local := e.start.In(location)
		value.DayOffset, err = professionalDateOffset(date, local.Format(time.DateOnly))
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		value.Time = local.Format("15:04")
		index[e.id] = i
		body.Functions = append(body.Functions, value)
	}
	for _, t := range tasks {
		item := professionalTemplateTask{Title: t.title}
		if t.due != nil {
			offset, err := professionalDateOffset(date, *t.due)
			if err != nil {
				workspaceFailure(w, err)
				return
			}
			item.DueOffset = &offset
		}
		if t.function != nil {
			if i, ok := index[*t.function]; ok {
				item.FunctionIndex = &i
			}
		}
		body.Tasks = append(body.Tasks, item)
	}
	httpx.Reply(w, http.StatusOK, body)
}

// Called only after successful owner/pass checks for a NEW wedding, in the
// same transaction as creation. Never copy guest, venue, membership, payment,
// external link, readiness, assignee, claim, or task-completion records.
func applyProfessionalTemplate(ctx context.Context, tx *sql.Tx, wedding, date string, location *time.Location, body professionalTemplateBody) error {
	if err := body.validate(); err != nil {
		return err
	}
	starts, err := body.localStarts(date, location)
	if err != nil {
		return err
	}
	ids := make([]string, len(body.Functions))
	for i, f := range body.Functions {
		if err := scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO wedding_functions (wedding_id,name,starts_at,duration_minutes,family_only)
			VALUES ($1,$2,$3,$4,$5) RETURNING id`, wedding, f.Name, starts[i], f.Duration, f.FamilyOnly), &ids[i]); err != nil {
			return err
		}
	}
	base, err := time.Parse(time.DateOnly, date)
	if err != nil {
		return err
	}
	for _, t := range body.Tasks {
		var due, function *string
		if t.DueOffset != nil {
			d := base.AddDate(0, 0, *t.DueOffset).Format(time.DateOnly)
			due = &d
		}
		if t.FunctionIndex != nil {
			function = &ids[*t.FunctionIndex]
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO wedding_tasks (wedding_id,title,function_id,due_date)
			VALUES ($1,$2,$3,$4)`, wedding, t.Title, function, due); err != nil {
			return err
		}
	}
	return nil
}
