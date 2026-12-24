package workspace

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// Access is separate from wedding membership and requires a currently
// published full organization wedding with an active entitlement AND a
// matching verified Google identity on an accepted client invitation.
const activeClientPortals = `WITH active_portals AS (
	SELECT p.id,p.wedding_id,p.title,p.update_message,p.updated_at,p.contents,
		o.name AS organization,` + logoURL + ` AS logo_url,COALESCE(b.color,'') AS color,w.wedding_date::text AS date,w.time_zone
	FROM professional_client_portals p
	JOIN professional_organization_weddings project ON project.wedding_id=p.wedding_id
	JOIN professional_organizations o ON o.id=project.organization_id` + brandJoin + `
	JOIN weddings w ON w.id=project.wedding_id
	JOIN wedding_memberships m ON m.wedding_id=w.id AND m.account_id=o.owner_account_id AND m.role='owner'
	WHERE p.published AND w.plan='family' AND NOT EXISTS (
		SELECT 1 FROM family_wedding_access wa WHERE wa.wedding_id=w.id
		AND (wa.revoked_at IS NOT NULL OR wa.delete_at<=now()))
)`
const clientPortalIdentity = ` JOIN workspace_accounts a ON a.id=$1 AND a.identity_subject LIKE $2
	AND lower(btrim(a.google_email))=i.email `

type clientPortalListItem struct {
	ID           string    `json:"id"`
	InviteID     string    `json:"inviteId"`
	Title        string    `json:"title"`
	Organization string    `json:"organization"`
	Accepted     bool      `json:"accepted"`
	ExpiresAt    time.Time `json:"expiresAt"`
}
type clientPortalMilestone struct {
	Label string  `json:"label"`
	Done  bool    `json:"done"`
	Due   *string `json:"due,omitempty"`
}
type clientPortalEvent struct {
	Label      string `json:"label"`
	LocalStart string `json:"localStart"`
	Duration   *int   `json:"duration,omitempty"`
}
type clientPortalViewData struct {
	Title        string                  `json:"title"`
	Organization string                  `json:"organization"`
	LogoURL      string                  `json:"logoUrl,omitempty"`
	Color        string                  `json:"color,omitempty"`
	Date         string                  `json:"date"`
	TimeZone     string                  `json:"timeZone"`
	Update       string                  `json:"update"`
	UpdatedAt    time.Time               `json:"updatedAt"`
	MessageAt    *time.Time              `json:"messageAt,omitempty"`
	Contact      clientPortalContact     `json:"contact"`
	Milestones   []clientPortalMilestone `json:"milestones"`
	Events       []clientPortalEvent     `json:"events"`
}

func (a *workspaceHTTP) clientPortalHome(w http.ResponseWriter, r *http.Request, actor string) {
	items, err := queryWorkspace(r.Context(), a.store.db, func(rows *sql.Rows, item *clientPortalListItem) error {
		return rows.Scan(&item.ID, &item.InviteID, &item.Title, &item.Organization, &item.Accepted, &item.ExpiresAt)
	}, activeClientPortals+` SELECT p.id,i.id,p.title,p.organization,i.state='accepted',i.expires_at
		FROM active_portals p JOIN professional_client_portal_invites i ON i.portal_id=p.id`+clientPortalIdentity+`
		WHERE (i.state='accepted' AND i.accepted_account_id=$1) OR
			(i.state='pending' AND i.expires_at>now())
		ORDER BY p.title,p.id`, actor, googleSubjectPrefix+"%")
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, items)
}

func (a *workspaceHTTP) acceptClientPortal(w http.ResponseWriter, r *http.Request, actor string) {
	invite := r.PathValue("invite")
	if !workspaceUUID.MatchString(invite) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	var portal string
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, activeClientPortals+`
		UPDATE professional_client_portal_invites i SET state='accepted',accepted_account_id=$1
		WHERE i.id=$3 AND i.state='pending' AND i.expires_at>now()
		AND EXISTS (SELECT 1 FROM active_portals p WHERE p.id=i.portal_id)
		AND EXISTS (SELECT 1 FROM workspace_accounts a WHERE a.id=$1 AND a.identity_subject LIKE $2
			AND lower(btrim(a.google_email))=i.email)
		RETURNING i.portal_id`, actor, googleSubjectPrefix+"%", invite), &portal)
	if errors.Is(err, errWorkspaceNotFound) {
		// Idempotent retry only for the originally accepted, still-matching
		// Google account. A later account with the same email cannot adopt it.
		err = scanWorkspace(a.store.db.QueryRowContext(ctx, activeClientPortals+`
			SELECT p.id FROM active_portals p JOIN professional_client_portal_invites i ON i.portal_id=p.id`+clientPortalIdentity+`
			WHERE i.id=$3 AND i.state='accepted' AND i.accepted_account_id=$1`, actor, googleSubjectPrefix+"%", invite), &portal)
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]string{"id": portal})
}

func (a *workspaceHTTP) clientPortalView(w http.ResponseWriter, r *http.Request, actor string) {
	portal := r.PathValue("portal")
	if !workspaceUUID.MatchString(portal) {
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
	var data clientPortalViewData
	var body []byte
	err = scanWorkspace(tx.QueryRowContext(ctx, activeClientPortals+`
		SELECT p.title,p.organization,p.logo_url,p.color,p.date,p.time_zone,p.update_message,p.updated_at,p.contents
		FROM active_portals p JOIN professional_client_portal_invites i ON i.portal_id=p.id`+clientPortalIdentity+`
		WHERE p.id=$3 AND i.state='accepted' AND i.accepted_account_id=$1`, actor, googleSubjectPrefix+"%", portal),
		&data.Title, &data.Organization, &data.LogoURL, &data.Color, &data.Date, &data.TimeZone, &data.Update, &data.UpdatedAt, &body)
	// Only the message date and the contact leave the stored record: it also holds task IDs.
	var record clientPortalRecord
	if err == nil {
		err = json.Unmarshal(body, &record)
	}
	data.MessageAt, data.Contact = record.MessageAt, record.Contact
	if err != nil {
		workspaceFailure(w, err)
		return
	}

	// The owner explicitly wrote each client-safe label. Never expose live
	// internal task titles, event names, venues, people or raw record IDs.
	// A deleted or moved selection simply disappears, never joins another wedding.
	data.Milestones, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, m *clientPortalMilestone) error {
		return rows.Scan(&m.Label, &m.Done, &m.Due)
	}, `SELECT s.value->>'label',t.done,
		CASE WHEN (s.value->>'showDue')::boolean THEN t.due_date::text ELSE NULL END
		FROM professional_client_portals p
		CROSS JOIN LATERAL jsonb_array_elements(p.contents->'milestones') WITH ORDINALITY s(value,position)
		JOIN wedding_tasks t ON t.id=(s.value->>'taskId')::uuid AND t.wedding_id=p.wedding_id
		WHERE p.id=$1 ORDER BY s.position`, portal)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	data.Events, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, e *clientPortalEvent) error {
		return rows.Scan(&e.Label, &e.LocalStart, &e.Duration)
	}, `SELECT s.value->>'label',to_char(f.starts_at AT TIME ZONE w.time_zone,'YYYY-MM-DD HH24:MI'),f.duration_minutes
		FROM professional_client_portals p JOIN weddings w ON w.id=p.wedding_id
		CROSS JOIN LATERAL jsonb_array_elements(p.contents->'events') WITH ORDINALITY s(value,position)
		JOIN wedding_functions f ON f.id=(s.value->>'eventId')::uuid AND f.wedding_id=p.wedding_id
		WHERE p.id=$1 ORDER BY f.starts_at,s.position`, portal)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, data)
}
