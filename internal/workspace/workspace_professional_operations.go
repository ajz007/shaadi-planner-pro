package workspace

import (
	"database/sql"
	"net/http"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// This matches the Phase 1B portfolio authorization and excludes even
// owner-visible export-only weddings. Direct, independent access alone is
// not an organization assignment. Every query uses this scope.
const professionalActiveProjects = `WITH active_projects AS (
	SELECT w.id,w.name,w.wedding_date,w.time_zone,
		(m.role='owner' OR m.finance_access IN ('view','edit')) AS money,
		m.person_id,(now() AT TIME ZONE w.time_zone)::date AS today
	FROM professional_organization_weddings p
	JOIN professional_organizations o ON o.id=p.organization_id
	JOIN weddings w ON w.id=p.wedding_id
	JOIN wedding_memberships m ON m.wedding_id=w.id AND m.account_id=$2
	WHERE p.organization_id=$1 AND w.plan='family' AND (
		(o.owner_account_id=$2 AND m.role='owner') OR
		(m.role='co-organizer' AND EXISTS (
			SELECT 1 FROM professional_wedding_assignments a
			JOIN professional_organization_staff s ON s.organization_id=a.organization_id AND s.account_id=a.account_id
			WHERE a.organization_id=p.organization_id AND a.wedding_id=p.wedding_id AND a.account_id=$2
		))
	) AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=w.id
		AND (a.revoked_at IS NOT NULL OR a.delete_at<=now()))
)`

type professionalOperationsProject struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Date       string `json:"date"`
	Open       int    `json:"open"`
	Overdue    int    `json:"overdue"`
	DueSoon    int    `json:"dueSoon"`
	Unassigned int    `json:"unassigned"`
	NextEvents int    `json:"nextEvents"`
	Guests     int    `json:"guests"`
	Confirmed  int    `json:"confirmed"`
	Awaiting   int    `json:"awaiting"`
	// Unknown counts guests whose RSVP is blank in the guest list.
	Unknown int `json:"unknown"`
	// Team names the assigned staff. Only the organization owner sees it.
	Team string `json:"team"`
	// Past means the wedding date has gone by at the venue and nothing else is scheduled.
	Past bool `json:"past"`
	// Money is whether the viewer may see this wedding's finances. Without it the
	// amounts below, in paise, stay zero and none of its dues are listed.
	Money       bool  `json:"money"`
	DuesLate    int64 `json:"duesLate"`
	DuesSoon    int64 `json:"duesSoon"`
	DuesUndated int64 `json:"duesUndated"`
}

// professionalOperationsDue is a vendor payment that is late or due in the next 30 days.
type professionalOperationsDue struct {
	ID          string `json:"id"`
	WeddingID   string `json:"weddingId"`
	WeddingName string `json:"weddingName"`
	Vendor      string `json:"vendor"`
	Category    string `json:"category"`
	Label       string `json:"label"`
	Due         string `json:"due"`
	Left        int64  `json:"left"`
	Late        bool   `json:"late"`
	DueToday    bool   `json:"dueToday"`
}
type professionalOperationsTask struct {
	ID          string `json:"id"`
	WeddingID   string `json:"weddingId"`
	WeddingName string `json:"weddingName"`
	Title       string `json:"title"`
	Due         string `json:"due"`
	Overdue     bool   `json:"overdue"`
	DueToday    bool   `json:"dueToday"`
	// Soon is due within a week. Only the account's own list sets it and New.
	Soon     bool `json:"soon,omitempty"`
	New      bool `json:"new,omitempty"`
	Revision int  `json:"revision"`
	// Assignee is empty unless that person currently belongs to the wedding.
	Assignee string `json:"assignee"`
	// NotJoined names the person given the task when they cannot open the wedding yet.
	NotJoined string `json:"notJoined,omitempty"`
}
type professionalOperationsEvent struct {
	ID          string    `json:"id"`
	WeddingID   string    `json:"weddingId"`
	WeddingName string    `json:"weddingName"`
	Name        string    `json:"name"`
	StartsAt    time.Time `json:"startsAt"`
	LocalStart  string    `json:"localStart"`
	TimeZone    string    `json:"timeZone"`
}
type professionalOperationsData struct {
	Projects []professionalOperationsProject `json:"projects"`
	Tasks    []professionalOperationsTask    `json:"tasks"`
	Events   []professionalOperationsEvent   `json:"events"`
	Dues     []professionalOperationsDue     `json:"dues"`
}

func (a *workspaceHTTP) professionalOperations(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	project := r.URL.Query().Get("project")
	if project != "" && !workspaceUUID.MatchString(project) {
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
	// Check the organization itself as well as individual project membership.
	var id string
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT o.id FROM professional_organizations o
		WHERE o.id=$1 AND (o.owner_account_id=$2 OR EXISTS (SELECT 1 FROM professional_organization_staff s
			WHERE s.organization_id=o.id AND s.account_id=$2))`, org, actor), &id)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	var data professionalOperationsData
	data.Projects, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, p *professionalOperationsProject) error {
		return rows.Scan(&p.ID, &p.Name, &p.Date, &p.Open, &p.Overdue, &p.DueSoon, &p.Unassigned, &p.NextEvents, &p.Past,
			&p.Guests, &p.Confirmed, &p.Awaiting, &p.Unknown, &p.Team,
			&p.Money, &p.DuesLate, &p.DuesSoon, &p.DuesUndated)
	}, professionalActiveProjects+`
	SELECT p.id,p.name,p.wedding_date::text,t.open,t.overdue,t.due_soon,t.unassigned,e.next_events,p.wedding_date<p.today AND NOT e.later,
		g.guests,g.confirmed,g.awaiting,g.unknown,s.team,
		p.money,d.late,d.soon,d.undated
	FROM active_projects p
	CROSS JOIN LATERAL (
		SELECT count(*) AS open,
			count(*) FILTER (WHERE due_date<p.today) AS overdue,
			count(*) FILTER (WHERE due_date>=p.today AND due_date<=p.today+7) AS due_soon,
			count(*) FILTER (WHERE assignee_id IS NULL OR NOT EXISTS (
				SELECT 1 FROM wedding_memberships m WHERE m.wedding_id=p.id AND m.person_id=t.assignee_id
			)) AS unassigned
		FROM wedding_tasks t WHERE t.wedding_id=p.id AND NOT t.done
	) t
	CROSS JOIN LATERAL (
		SELECT count(*) FILTER (WHERE e.starts_at<now()+interval '14 days') AS next_events,count(*)>0 AS later
		FROM wedding_functions e WHERE e.wedding_id=p.id AND e.starts_at>=now()
	) e
	CROSS JOIN LATERAL (
		SELECT count(*) AS guests,count(*) FILTER (WHERE wedding_rsvp='Confirmed') AS confirmed,
			count(*) FILTER (WHERE wedding_rsvp IN ('Pending','Maybe')) AS awaiting,
			count(*) FILTER (WHERE wedding_rsvp='') AS unknown
		FROM wedding_guests g WHERE g.wedding_id=p.id
	) g
	CROSS JOIN LATERAL (
		SELECT COALESCE(string_agg(a.display_name,', ' ORDER BY a.display_name),'') AS team
		FROM professional_wedding_assignments x JOIN workspace_accounts a ON a.id=x.account_id
		WHERE x.organization_id=$1 AND x.wedding_id=p.id
			AND EXISTS (SELECT 1 FROM professional_organizations o WHERE o.id=$1 AND o.owner_account_id=$2)
	) s
	CROSS JOIN LATERAL (
		SELECT COALESCE(sum(left_paise) FILTER (WHERE due_on<p.today),0)::bigint AS late,
			COALESCE(sum(left_paise) FILTER (WHERE due_on>=p.today AND due_on<=p.today+30),0)::bigint AS soon,
			COALESCE(sum(left_paise) FILTER (WHERE due_on IS NULL),0)::bigint AS undated
		FROM wedding_contract_dues(p.id) WHERE p.money
	) d
	ORDER BY t.overdue DESC,t.due_soon DESC,p.wedding_date,p.id`, org, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	data.Tasks, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, t *professionalOperationsTask) error {
		return rows.Scan(&t.ID, &t.WeddingID, &t.WeddingName, &t.Title, &t.Due, &t.Overdue, &t.DueToday, &t.Revision, &t.Assignee, &t.NotJoined)
	}, professionalActiveProjects+`
	SELECT t.id,p.id,p.name,t.title,t.due_date::text,t.due_date<p.today,t.due_date=p.today,t.revision,
		CASE WHEN joined.person_id IS NULL THEN '' ELSE COALESCE(person.name,'') END,
		CASE WHEN joined.person_id IS NULL THEN COALESCE(person.name,'') ELSE '' END
	FROM active_projects p JOIN wedding_tasks t ON t.wedding_id=p.id
	LEFT JOIN wedding_people person ON person.wedding_id=p.id AND person.id=t.assignee_id
	LEFT JOIN LATERAL (SELECT m.person_id FROM wedding_memberships m WHERE m.wedding_id=p.id AND m.person_id=person.id LIMIT 1) joined ON true
	WHERE NOT t.done AND t.due_date<=p.today+7 AND ($3='' OR p.id::text=$3)
	ORDER BY t.due_date,p.id,t.id LIMIT 50`, org, actor, project)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	data.Events, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, e *professionalOperationsEvent) error {
		return rows.Scan(&e.ID, &e.WeddingID, &e.WeddingName, &e.Name, &e.StartsAt, &e.LocalStart, &e.TimeZone)
	}, professionalActiveProjects+`
	SELECT e.id,p.id,p.name,e.name,e.starts_at,to_char(e.starts_at AT TIME ZONE p.time_zone,'YYYY-MM-DD HH24:MI'),p.time_zone
	FROM active_projects p JOIN wedding_functions e ON e.wedding_id=p.id
	WHERE e.starts_at>=now() AND e.starts_at<now()+interval '14 days' AND ($3='' OR p.id::text=$3)
	ORDER BY e.starts_at,p.id,e.id LIMIT 50`, org, actor, project)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	data.Dues, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, d *professionalOperationsDue) error {
		return rows.Scan(&d.ID, &d.WeddingID, &d.WeddingName, &d.Vendor, &d.Category, &d.Label, &d.Due, &d.Left, &d.Late, &d.DueToday)
	}, professionalActiveProjects+`
	SELECT c.id::text||':'||d.step,p.id,p.name,COALESCE(v.fields->>1,c.fields->>1,''),COALESCE(v.fields->>0,c.fields->>0,''),
		d.label,d.due_on::text,d.left_paise,d.due_on<p.today,d.due_on=p.today
	FROM active_projects p CROSS JOIN LATERAL wedding_contract_dues(p.id) d
	JOIN wedding_contracts c ON c.id=d.contract_id
	LEFT JOIN wedding_vendors v ON v.wedding_id=c.wedding_id AND v.id=c.vendor_id
	WHERE p.money AND d.left_paise>0 AND d.due_on<=p.today+30 AND ($3='' OR p.id::text=$3)
	ORDER BY d.due_on,p.id,c.id,d.step LIMIT 50`, org, actor, project)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, data)
}
