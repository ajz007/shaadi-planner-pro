package workspace

import (
	"context"
	"time"
)

type professionalApplicationRow struct {
	AccountID, Email, BusinessName, Phone, Volume, Submitted, Updated                string
	Status, ReviewHistory, AdminNotice, ApplicantReceipt, ApprovedMail, RejectedMail string
	Version                                                                          int64
	HasOrganization, Approved, Allowlisted, FreeWeddingGiven                         bool
	FreeCredits, FreeCreditsUsed                                                     int64
}

type professionalAnalyticsReport struct {
	HomeVisitors, FirstVisitors, ApprovedVisitors, ReturningVisitors                                                                int64
	MaturedFirstVisitors, ReturnedWithinSevenDays                                                                                   int64
	RequestsSubmitted, OrganizationsOpened, OrganizationsOpenedMultipleDays                                                         int64
	NewOrganizations, WithProject, WithGuests, WithInvite, WithStaff, WithTemplate, WithPortal, WithRepeatProject, WithLivePurchase int64
	Applications                                                                                                                    []professionalApplicationRow
	Campaigns                                                                                                                       []professionalCampaignRow
	CampaignsUnavailable                                                                                                            bool
	ReviewEnabled, MailEnabled, MailWorker, CreditsEnabled                                                                          bool
	ReviewMessage                                                                                                                   string
}

// Distinguish tracked account activity from an organization creation cohort.
// Never infer a conversion rate across these different denominators.
func (s *workspaceStore) professionalAnalytics(ctx context.Context, start, end, now time.Time, creditMode string) (*professionalAnalyticsReport, error) {
	result := &professionalAnalyticsReport{}
	err := s.db.QueryRowContext(ctx, `WITH period_visits AS (
		SELECT account_id, count(*) AS days, bool_or(approved) AS approved
		FROM professional_home_visit_days
		WHERE day >= ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date AND day < ($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
		GROUP BY account_id
	), first_visits AS (
		SELECT p.account_id,p.days,p.approved,min(v.day) AS first_day FROM period_visits p
		JOIN professional_home_visit_days v ON v.account_id=p.account_id
		GROUP BY p.account_id,p.days,p.approved
	)
	SELECT count(*),
		count(*) FILTER (WHERE first_day >= ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date),
		count(*) FILTER (WHERE approved),
		count(*) FILTER (WHERE days>1 OR first_day<($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date),
		count(*) FILTER (WHERE first_day>=($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
			AND first_day+7<($3::timestamptz AT TIME ZONE 'Asia/Kolkata')::date),
		count(*) FILTER (WHERE first_day>=($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
			AND first_day+7<($3::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
			AND EXISTS (SELECT 1 FROM professional_home_visit_days r WHERE r.account_id=f.account_id
				AND r.day>f.first_day AND r.day<=f.first_day+7))
	FROM first_visits f`, start, end, now).Scan(&result.HomeVisitors, &result.FirstVisitors, &result.ApprovedVisitors, &result.ReturningVisitors,
		&result.MaturedFirstVisitors, &result.ReturnedWithinSevenDays)
	if err != nil {
		return nil, err
	}
	err = s.db.QueryRowContext(ctx, `WITH opened AS (
		SELECT organization_id,count(*) AS days FROM professional_organization_visit_days
		WHERE day>=($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date AND day<($2::timestamptz AT TIME ZONE 'Asia/Kolkata')::date
		GROUP BY organization_id
	)
	SELECT (SELECT count(*) FROM professional_pilot_requests WHERE submitted_at >= $1 AND submitted_at < $2),
		count(*),count(*) FILTER (WHERE days>1) FROM opened`, start, end).
		Scan(&result.RequestsSubmitted, &result.OrganizationsOpened, &result.OrganizationsOpenedMultipleDays)
	if err != nil {
		return nil, err
	}

	// Snapshot of retained organization projects and current data, not
	// historical events. Expired/refunded projects don't count as active
	// activation; a purchased grant is durable even if later refunded.
	err = s.db.QueryRowContext(ctx, `WITH cohort AS (
		SELECT o.id FROM professional_organizations o WHERE o.created_at >= $1 AND o.created_at < $2
	), projects AS (
		SELECT p.organization_id,p.wedding_id FROM professional_organization_weddings p JOIN cohort o ON o.id=p.organization_id
		WHERE NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=p.wedding_id
			AND (a.delete_at<=$3 OR a.revoked_at IS NOT NULL))
	), snapshot AS (
		SELECT c.id,
			(SELECT count(*) FROM projects p WHERE p.organization_id=c.id) AS project_count,
			EXISTS (SELECT 1 FROM projects p JOIN wedding_guests g ON g.wedding_id=p.wedding_id WHERE p.organization_id=c.id) AS guests,
			EXISTS (SELECT 1 FROM professional_organization_invites i WHERE i.organization_id=c.id) AS invite,
			EXISTS (SELECT 1 FROM professional_organization_staff s WHERE s.organization_id=c.id) AS staff,
			EXISTS (SELECT 1 FROM professional_wedding_templates t WHERE t.organization_id=c.id) AS template,
			EXISTS (SELECT 1 FROM projects p JOIN professional_client_portals cp ON cp.wedding_id=p.wedding_id AND cp.published
				WHERE p.organization_id=c.id) AS portal,
			EXISTS (SELECT 1 FROM professional_credit_grants g WHERE g.organization_id=c.id AND g.kind='purchase' AND g.mode='live') AS paid
		FROM cohort c
	)
	SELECT count(*),count(*) FILTER (WHERE project_count>0),count(*) FILTER (WHERE guests),
		count(*) FILTER (WHERE invite),count(*) FILTER (WHERE staff),count(*) FILTER (WHERE template),
		count(*) FILTER (WHERE portal),count(*) FILTER (WHERE project_count>1), count(*) FILTER (WHERE paid)
	FROM snapshot`, start, end, now).Scan(&result.NewOrganizations, &result.WithProject, &result.WithGuests, &result.WithInvite,
		&result.WithStaff, &result.WithTemplate, &result.WithPortal, &result.WithRepeatProject, &result.WithLivePurchase)
	if err != nil {
		return nil, err
	}

	rows, err := s.db.QueryContext(ctx, `SELECT r.account_id,COALESCE(a.google_email,''),r.business_name,
		COALESCE(NULLIF(r.phone,''),(SELECT o.phone FROM professional_organizations o WHERE o.owner_account_id=r.account_id AND o.phone<>'' ORDER BY o.created_at,o.id LIMIT 1),''),r.wedding_volume,r.submitted_at,r.updated_at,
		EXISTS (SELECT 1 FROM professional_organizations o WHERE o.owner_account_id=r.account_id),
		COALESCE(latest.decision,'pending'),COALESCE(latest.id,0),
		COALESCE((SELECT string_agg(d.decision || ' · ' || to_char(d.reviewed_at AT TIME ZONE 'Asia/Kolkata','DD Mon YYYY HH24:MI') || ' IST' ||
			COALESCE(' · ' || reviewer.google_email,''),'; ' ORDER BY d.id)
			FROM professional_pilot_decisions d LEFT JOIN workspace_accounts reviewer ON reviewer.id=d.reviewed_by WHERE d.account_id=r.account_id),''),
		COALESCE((SELECT m.status FROM professional_pilot_mail m WHERE m.account_id=r.account_id AND m.kind='admin_request'),'not queued'),
		COALESCE((SELECT m.status FROM professional_pilot_mail m WHERE m.account_id=r.account_id AND m.kind='applicant_received'),'not queued'),
		COALESCE((SELECT m.status FROM professional_pilot_mail m WHERE m.account_id=r.account_id AND m.kind='applicant_approved'),'not queued'),
		COALESCE((SELECT m.status FROM professional_pilot_mail m WHERE m.account_id=r.account_id AND m.kind='applicant_rejected'),'not queued'),
		EXISTS (SELECT 1 FROM professional_credit_grants g WHERE g.source=$3::text || r.account_id::text),free.given,free.used
		FROM professional_pilot_requests r JOIN workspace_accounts a ON a.id=r.account_id
		LEFT JOIN LATERAL (SELECT id,decision FROM professional_pilot_decisions d WHERE d.account_id=r.account_id ORDER BY d.id DESC LIMIT 1) latest ON true
		CROSS JOIN LATERAL (SELECT count(*) AS given,count(c.consumed_at) AS used FROM professional_organizations o
			JOIN professional_credit_grants g ON g.organization_id=o.id AND g.mode=$2 AND g.kind='complimentary'
			JOIN professional_wedding_credits c ON c.grant_id=g.id AND c.revoked_at IS NULL WHERE o.owner_account_id=r.account_id) free
		WHERE a.identity_subject LIKE $1 ORDER BY (latest.id IS NULL) DESC,r.updated_at DESC,r.account_id LIMIT 100`, googleSubjectPrefix+"%", creditMode, freeWeddingSource(creditMode, ""))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var row professionalApplicationRow
		var submitted, updated time.Time
		if err := rows.Scan(&row.AccountID, &row.Email, &row.BusinessName, &row.Phone, &row.Volume, &submitted, &updated, &row.HasOrganization,
			&row.Status, &row.Version, &row.ReviewHistory, &row.AdminNotice, &row.ApplicantReceipt, &row.ApprovedMail, &row.RejectedMail,
			&row.FreeWeddingGiven, &row.FreeCredits, &row.FreeCreditsUsed); err != nil {
			return nil, err
		}
		row.Submitted = submitted.In(indiaTime).Format("2 Jan 2006, 15:04")
		row.Updated = updated.In(indiaTime).Format("2 Jan 2006, 15:04")
		result.Applications = append(result.Applications, row)
	}
	return result, rows.Err()
}
