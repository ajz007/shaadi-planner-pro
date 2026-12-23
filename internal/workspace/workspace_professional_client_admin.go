package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

type clientPortalMilestoneSelection struct {
	TaskID  string `json:"taskId"`
	Label   string `json:"label"`
	ShowDue bool   `json:"showDue"`
}
type clientPortalEventSelection struct {
	EventID string `json:"eventId"`
	Label   string `json:"label"`
}

// How the client reaches the agency. Shown only when the owner enters it.
type clientPortalContact struct {
	Phone string `json:"phone,omitempty"`
	Email string `json:"email,omitempty"`
}
type clientPortalContents struct {
	Milestones []clientPortalMilestoneSelection `json:"milestones"`
	Events     []clientPortalEventSelection     `json:"events"`
	Contact    clientPortalContact              `json:"contact"`
}

// What is stored: the owner's choices, when the message was last rewritten,
// and which shared milestones were complete when the owner last checked it.
type clientPortalRecord struct {
	clientPortalContents
	MessageAt   *time.Time `json:"messageAt,omitempty"`
	MessageDone []string   `json:"messageDone"`
}
type clientPortalInvite struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	State     string    `json:"state"`
	ExpiresAt time.Time `json:"expiresAt"`
}
type clientPortalTaskOption struct {
	ID    string  `json:"id"`
	Title string  `json:"title"`
	Due   *string `json:"due"`
	Done  bool    `json:"done"`
}
type clientPortalEventOption struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	LocalStart string `json:"localStart"`
	FamilyOnly bool   `json:"familyOnly"`
	Duration   *int   `json:"duration,omitempty"`
}
type clientPortalSettings struct {
	Title       string                    `json:"title"`
	Update      string                    `json:"update"`
	Published   bool                      `json:"published"`
	Revision    int                       `json:"revision"`
	UpdatedAt   *time.Time                `json:"updatedAt,omitempty"`
	MessageAt   *time.Time                `json:"messageAt,omitempty"`
	MessageDone []string                  `json:"messageDone"`
	Contents    clientPortalContents      `json:"contents"`
	Tasks       []clientPortalTaskOption  `json:"tasks"`
	Events      []clientPortalEventOption `json:"events"`
	Invitations []clientPortalInvite      `json:"invitations"`
}

// An international number, so that call and WhatsApp links work from any country.
var clientPortalPhone = regexp.MustCompile(`^\+[0-9][0-9 ()-]{6,18}$`)

func validPortalTasks(ids []string) bool {
	if len(ids) > 50 {
		return false
	}
	for _, id := range ids {
		if !workspaceUUID.MatchString(id) {
			return false
		}
	}
	return true
}

func (c *clientPortalContents) validate() error {
	if len(c.Milestones) > 50 || len(c.Events) > 40 {
		return errWorkspaceInput
	}
	if c.Milestones == nil {
		c.Milestones = []clientPortalMilestoneSelection{}
	}
	if c.Events == nil {
		c.Events = []clientPortalEventSelection{}
	}
	c.Contact.Phone, c.Contact.Email = strings.TrimSpace(c.Contact.Phone), strings.TrimSpace(c.Contact.Email)
	if c.Contact.Phone != "" && !clientPortalPhone.MatchString(c.Contact.Phone) {
		return errWorkspaceInput
	}
	if c.Contact.Email != "" {
		if c.Contact.Email = professionalEmail(c.Contact.Email); c.Contact.Email == "" {
			return errWorkspaceInput
		}
	}
	tasks := map[string]bool{}
	for i := range c.Milestones {
		m := &c.Milestones[i]
		m.TaskID = strings.ToLower(m.TaskID)
		m.Label = strings.TrimSpace(m.Label)
		if !workspaceUUID.MatchString(m.TaskID) || !validLabel(m.Label, 160) || tasks[m.TaskID] {
			return errWorkspaceInput
		}
		tasks[m.TaskID] = true
	}
	events := map[string]bool{}
	for i := range c.Events {
		e := &c.Events[i]
		e.EventID = strings.ToLower(e.EventID)
		e.Label = strings.TrimSpace(e.Label)
		if !workspaceUUID.MatchString(e.EventID) || !validLabel(e.Label, 120) || events[e.EventID] {
			return errWorkspaceInput
		}
		events[e.EventID] = true
	}
	return nil
}

func clientPortalOwnerProject(ctx context.Context, db workspaceQueryer, org, actor, project string) error {
	var id string
	return scanWorkspace(db.QueryRowContext(ctx, `SELECT w.id FROM professional_organization_weddings p
		JOIN professional_organizations o ON o.id=p.organization_id
		JOIN weddings w ON w.id=p.wedding_id
		JOIN wedding_memberships m ON m.wedding_id=w.id AND m.account_id=$2 AND m.role='owner'
		WHERE p.organization_id=$1 AND o.owner_account_id=$2 AND w.id=$3 AND w.plan='family'
		AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=w.id
			AND (a.revoked_at IS NOT NULL OR a.delete_at<=now()))`, org, actor, project), &id)
}
func clientPortalPath(r *http.Request) (string, string, bool) {
	org, project := r.PathValue("organization"), r.PathValue("project")
	return org, project, workspaceUUID.MatchString(org) && workspaceUUID.MatchString(project)
}

func lockClientPortalOwner(ctx context.Context, tx *sql.Tx, org, actor, project string) error {
	if err := lockProfessionalOwner(ctx, tx, org, actor); err != nil {
		return err
	}
	if err := lockProfessionalWedding(ctx, tx, org, project, actor); err != nil {
		return err
	}
	return clientPortalOwnerProject(ctx, tx, org, actor, project)
}

func (a *workspaceHTTP) professionalClientSettings(w http.ResponseWriter, r *http.Request, actor string) {
	org, project, ok := clientPortalPath(r)
	if !ok {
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
	if err = clientPortalOwnerProject(ctx, tx, org, actor, project); err != nil {
		workspaceFailure(w, err)
		return
	}
	data := clientPortalSettings{
		Contents:    clientPortalContents{Milestones: []clientPortalMilestoneSelection{}, Events: []clientPortalEventSelection{}},
		Invitations: []clientPortalInvite{},
	}
	var portal string
	var body []byte
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT id,title,update_message,published,revision,contents,updated_at
		FROM professional_client_portals WHERE wedding_id=$1`, project),
		&portal, &data.Title, &data.Update, &data.Published, &data.Revision, &body, &data.UpdatedAt)
	if err == nil {
		var record clientPortalRecord
		if err = json.Unmarshal(body, &record); err != nil {
			workspaceFailure(w, err)
			return
		}
		data.Contents, data.MessageAt, data.MessageDone = record.clientPortalContents, record.MessageAt, record.MessageDone
		data.Invitations, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, i *clientPortalInvite) error {
			return rows.Scan(&i.ID, &i.Email, &i.State, &i.ExpiresAt)
		}, `SELECT id,email,state,expires_at FROM professional_client_portal_invites
			WHERE portal_id=$1 AND state<>'revoked' ORDER BY email,id`, portal)
	}
	if err != nil && !errors.Is(err, errWorkspaceNotFound) {
		workspaceFailure(w, err)
		return
	}
	data.Tasks, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, t *clientPortalTaskOption) error {
		return rows.Scan(&t.ID, &t.Title, &t.Due, &t.Done)
	}, `SELECT id,title,due_date::text,done FROM wedding_tasks WHERE wedding_id=$1 ORDER BY due_date NULLS LAST,id`, project)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	data.Events, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, e *clientPortalEventOption) error {
		return rows.Scan(&e.ID, &e.Name, &e.LocalStart, &e.FamilyOnly, &e.Duration)
	}, `SELECT f.id,f.name,to_char(f.starts_at AT TIME ZONE w.time_zone,'YYYY-MM-DD HH24:MI'),f.family_only,f.duration_minutes
		FROM wedding_functions f JOIN weddings w ON w.id=f.wedding_id WHERE f.wedding_id=$1 ORDER BY f.starts_at,f.id`, project)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, data)
}

func (a *workspaceHTTP) saveProfessionalClientSettings(w http.ResponseWriter, r *http.Request, actor string) {
	org, project, ok := clientPortalPath(r)
	if !ok {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		Title, Update       string
		Published, Reviewed bool
		Revision            int
		Contents            clientPortalContents
		// The shared milestones the owner saw as complete while reviewing the message.
		Done []string
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	input.Title, input.Update = strings.TrimSpace(input.Title), strings.TrimSpace(input.Update)
	if !validLabel(input.Title, 120) || utf8.RuneCountInString(input.Update) > 2000 || input.Revision < 0 ||
		(input.Published && !input.Reviewed) || input.Contents.validate() != nil || !validPortalTasks(input.Done) {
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
	if err = lockClientPortalOwner(ctx, tx, org, actor, project); err != nil {
		workspaceFailure(w, err)
		return
	}
	record := clientPortalRecord{clientPortalContents: input.Contents}
	if input.Update != "" {
		var savedUpdate string
		var savedBody []byte
		var saved clientPortalRecord
		err = scanWorkspace(tx.QueryRowContext(ctx, "SELECT update_message,contents FROM professional_client_portals WHERE wedding_id=$1", project), &savedUpdate, &savedBody)
		if err == nil {
			err = json.Unmarshal(savedBody, &saved)
		}
		if err != nil && !errors.Is(err, errWorkspaceNotFound) {
			workspaceFailure(w, err)
			return
		}
		record.MessageAt, record.MessageDone = saved.MessageAt, saved.MessageDone
		rewritten := savedUpdate != input.Update
		if rewritten {
			now := time.Now().UTC()
			record.MessageAt = &now
		}
		// Publishing requires a review of the message, so it counts as a check.
		if rewritten || input.Published {
			record.MessageDone = input.Done
		}
	}
	body, err := json.Marshal(record)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	var valid bool
	// Even if an incoming ID is valid UUID syntax, never adopt an item
	// from another wedding. Reads also recheck this relationship.
	err = tx.QueryRowContext(ctx, `SELECT NOT EXISTS (
		SELECT 1 FROM jsonb_array_elements($2::jsonb->'milestones') s(value) WHERE NOT EXISTS (
			SELECT 1 FROM wedding_tasks t WHERE t.wedding_id=$1 AND t.id=(s.value->>'taskId')::uuid))
		AND NOT EXISTS (
		SELECT 1 FROM jsonb_array_elements($2::jsonb->'events') s(value) WHERE NOT EXISTS (
			SELECT 1 FROM wedding_functions e WHERE e.wedding_id=$1 AND e.id=(s.value->>'eventId')::uuid))`, project, string(body)).Scan(&valid)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if !valid {
		httpx.Fail(w, http.StatusUnprocessableEntity, "A selected milestone or event no longer belongs to this wedding. Review your selection.")
		return
	}
	var revision int
	var updated time.Time
	if input.Revision == 0 {
		err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO professional_client_portals (wedding_id,title,update_message,contents,published)
			VALUES ($1,$2,$3,$4::jsonb,$5) ON CONFLICT (wedding_id) DO NOTHING RETURNING revision,updated_at`,
			project, input.Title, input.Update, string(body), input.Published), &revision, &updated)
	} else {
		err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE professional_client_portals SET title=$2,update_message=$3,
			contents=$4::jsonb,published=$5,revision=revision+1,updated_at=now()
			WHERE wedding_id=$1 AND revision=$6 RETURNING revision,updated_at`, project, input.Title, input.Update, string(body), input.Published, input.Revision), &revision, &updated)
	}
	if errors.Is(err, errWorkspaceNotFound) {
		workspaceFailure(w, errWorkspaceConflict)
		return
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]any{"revision": revision, "published": input.Published,
		"updatedAt": updated, "messageAt": record.MessageAt, "messageDone": record.MessageDone})
}

// The owner has read the message against the milestones as they stand and is
// keeping its wording. Nothing the client sees changes, nor does the revision.
func (a *workspaceHTTP) checkProfessionalClientMessage(w http.ResponseWriter, r *http.Request, actor string) {
	org, project, ok := clientPortalPath(r)
	if !ok {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct{ Done []string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if input.Done == nil || !validPortalTasks(input.Done) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	done, err := json.Marshal(input.Done)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	if err = lockClientPortalOwner(ctx, tx, org, actor, project); err != nil {
		workspaceFailure(w, err)
		return
	}
	var id string
	err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE professional_client_portals SET contents=jsonb_set(contents,'{messageDone}',$2::jsonb)
		WHERE wedding_id=$1 AND update_message<>'' RETURNING id`, project, string(done)), &id)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *workspaceHTTP) inviteProfessionalClient(w http.ResponseWriter, r *http.Request, actor string) {
	org, project, ok := clientPortalPath(r)
	if !ok {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct{ Email string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	email := professionalEmail(input.Email)
	if email == "" {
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
	if err = lockClientPortalOwner(ctx, tx, org, actor, project); err != nil {
		workspaceFailure(w, err)
		return
	}
	var portal string
	err = scanWorkspace(tx.QueryRowContext(ctx, "SELECT id FROM professional_client_portals WHERE wedding_id=$1 AND published", project), &portal)
	if errors.Is(err, errWorkspaceNotFound) {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Publish the client portal before inviting clients.")
		return
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	var invite clientPortalInvite
	err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO professional_client_portal_invites (portal_id,email,expires_at)
		VALUES ($1,$2,now()+interval '7 days')
		ON CONFLICT (portal_id,email) DO UPDATE SET state='pending',accepted_account_id=NULL,
			expires_at=now()+interval '7 days',created_at=now()
		WHERE professional_client_portal_invites.state='revoked' OR
			(professional_client_portal_invites.state='pending' AND professional_client_portal_invites.expires_at<=now())
		RETURNING id,email,state,expires_at`, portal, email), &invite.ID, &invite.Email, &invite.State, &invite.ExpiresAt)
	if errors.Is(err, errWorkspaceNotFound) {
		// Existing active/pending invitations are idempotent. Reinviting an
		// accepted address must never reset its binding to a Google subject.
		err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT id,email,state,expires_at FROM professional_client_portal_invites
			WHERE portal_id=$1 AND email=$2`, portal, email), &invite.ID, &invite.Email, &invite.State, &invite.ExpiresAt)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, invite)
}

func (a *workspaceHTTP) revokeProfessionalClient(w http.ResponseWriter, r *http.Request, actor string) {
	org, project, ok := clientPortalPath(r)
	invite := r.PathValue("invite")
	if !ok || !workspaceUUID.MatchString(invite) {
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
	if err = lockClientPortalOwner(ctx, tx, org, actor, project); err != nil {
		workspaceFailure(w, err)
		return
	}
	var id string
	err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE professional_client_portal_invites i SET state='revoked',accepted_account_id=NULL
		FROM professional_client_portals p WHERE p.wedding_id=$1 AND i.portal_id=p.id AND i.id=$2 AND i.state<>'revoked'
		RETURNING i.id`, project, invite), &id)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// A dedicated hide operation does not depend on stale content or revision.
// It must be possible to stop sharing even after a selected task is deleted.
func (a *workspaceHTTP) unpublishProfessionalClientPortal(w http.ResponseWriter, r *http.Request, actor string) {
	org, project, ok := clientPortalPath(r)
	if !ok {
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
	if err = lockClientPortalOwner(ctx, tx, org, actor, project); err != nil {
		workspaceFailure(w, err)
		return
	}
	var revision int
	err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE professional_client_portals SET published=false,revision=revision+1,updated_at=now()
		WHERE wedding_id=$1 RETURNING revision`, project), &revision)
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]any{"revision": revision, "published": false})
}
