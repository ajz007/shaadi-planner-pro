package workspace

import (
	"context"
	"net/http"
	"regexp"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

var professionalCampaignLabel = regexp.MustCompile("^[A-Za-z0-9_.-]{1,80}$")

// First observed professional visit only. A campaign is an optional, reported
// label, never identity, an entitlement, or a verified advertisement click.
func (a *workspaceHTTP) recordProfessionalCampaign(w http.ResponseWriter, r *http.Request, actor string) {
	var input struct {
		Source, Medium, Campaign string
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !professionalCampaignLabel.MatchString(input.Source) ||
		(input.Medium != "" && !professionalCampaignLabel.MatchString(input.Medium)) ||
		(input.Campaign != "" && !professionalCampaignLabel.MatchString(input.Campaign)) {
		httpx.Fail(w, 422, "Invalid campaign labels.")
		return
	}
	if a.localTest {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), time.Second)
	defer cancel()
	// The authenticated account must actually have opened the home page today,
	// and must not have any earlier observed home visit. Never overwrite.
	_, err := a.store.db.ExecContext(ctx, `INSERT INTO professional_campaign_attribution (account_id,source,medium,campaign)
 SELECT a.id,$2,$3,$4 FROM workspace_accounts a
 WHERE a.id=$1 AND a.identity_subject LIKE $5 AND COALESCE(a.google_email,'')<>''
 AND EXISTS (SELECT 1 FROM professional_home_visit_days h WHERE h.account_id=a.id AND h.day=(now() AT TIME ZONE 'Asia/Kolkata')::date)
 AND NOT EXISTS (SELECT 1 FROM professional_home_visit_days h WHERE h.account_id=a.id AND h.day<(now() AT TIME ZONE 'Asia/Kolkata')::date)
 ON CONFLICT(account_id) DO NOTHING`, actor, input.Source, input.Medium, input.Campaign, googleSubjectPrefix+"%")
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type professionalCampaignRow struct {
	Source, Medium, Campaign                                                                                                string
	Visitors, NoRequest, Pending, ApprovedNoOrg, TeamOnly, OrganizationNoProject, ProjectNoGuests, WithGuests, Repeat, Paid int64
}

// Same denominator throughout: verified accounts whose first *observed*
// professional home day lies within the selected time window. Each account
// has exactly one current activation state. Existing organizations count;
// this is not a chronological funnel or confirmed click-to-purchase attribution.
func (s *workspaceStore) professionalCampaignAnalytics(ctx context.Context, start, end, now time.Time) ([]professionalCampaignRow, error) {
	rows, err := s.db.QueryContext(ctx, `WITH first_visits AS (
   SELECT account_id,min(day) AS first_day FROM professional_home_visit_days GROUP BY account_id
 ), cohort AS (
   SELECT f.account_id,COALESCE(c.source,'') AS source,COALESCE(c.medium,'') AS medium,COALESCE(c.campaign,'') AS campaign
   FROM first_visits f LEFT JOIN professional_campaign_attribution c ON c.account_id=f.account_id
   WHERE f.first_day>=($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
     AND f.first_day<($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
 ), owned AS (
   SELECT o.id,o.owner_account_id FROM professional_organizations o JOIN cohort c ON c.account_id=o.owner_account_id
 ), projects AS (
   SELECT o.owner_account_id,p.wedding_id FROM owned o JOIN professional_organization_weddings p ON p.organization_id=o.id
   WHERE NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=p.wedding_id AND (a.delete_at<=$3 OR a.revoked_at IS NOT NULL))
 ), snapshots AS (
   SELECT c.*,
     EXISTS (SELECT 1 FROM professional_pilot_requests r WHERE r.account_id=c.account_id) AS requested,
     EXISTS (SELECT 1 FROM professional_home_visit_days h WHERE h.account_id=c.account_id AND h.approved) AS approved,
     EXISTS (SELECT 1 FROM owned o WHERE o.owner_account_id=c.account_id) AS owns,
     EXISTS (SELECT 1 FROM professional_organization_staff s WHERE s.account_id=c.account_id) AS staff,
     EXISTS (SELECT 1 FROM projects p WHERE p.owner_account_id=c.account_id) AS has_project,
     EXISTS (SELECT 1 FROM projects p JOIN wedding_guests g ON g.wedding_id=p.wedding_id WHERE p.owner_account_id=c.account_id) AS has_guests,
     (SELECT count(*) FROM projects p WHERE p.owner_account_id=c.account_id)>1 AS repeated,
     EXISTS (SELECT 1 FROM owned o JOIN professional_credit_grants g ON g.organization_id=o.id WHERE o.owner_account_id=c.account_id AND g.kind='purchase' AND g.mode='live') AS paid
   FROM cohort c
 ), classified AS (
   SELECT *, CASE WHEN has_guests THEN 'guests' WHEN has_project THEN 'project' WHEN owns THEN 'organization'
     WHEN approved THEN 'approved' WHEN staff THEN 'staff' WHEN requested THEN 'request' ELSE 'no_request' END AS stage
   FROM snapshots
 )
 SELECT source,medium,campaign,count(*),
   count(*) FILTER (WHERE stage='no_request'),count(*) FILTER (WHERE stage='request'),
   count(*) FILTER (WHERE stage='approved'),count(*) FILTER (WHERE stage='staff'),
   count(*) FILTER (WHERE stage='organization'),count(*) FILTER (WHERE stage='project'),count(*) FILTER (WHERE stage='guests'),
   count(*) FILTER (WHERE repeated),count(*) FILTER (WHERE paid)
 FROM classified GROUP BY source,medium,campaign ORDER BY count(*) DESC,source,medium,campaign LIMIT 50`, start, end, now)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var result []professionalCampaignRow
	for rows.Next() {
		var row professionalCampaignRow
		if err := rows.Scan(&row.Source, &row.Medium, &row.Campaign, &row.Visitors, &row.NoRequest, &row.Pending, &row.ApprovedNoOrg, &row.TeamOnly, &row.OrganizationNoProject, &row.ProjectNoGuests, &row.WithGuests, &row.Repeat, &row.Paid); err != nil {
			return nil, err
		}
		result = append(result, row)
	}
	return result, rows.Err()
}
