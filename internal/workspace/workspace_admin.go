package workspace

import (
	"bytes"
	"context"
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"html/template"
	"log"
	"net/http"
	"slices"
	"sort"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/commerce"
)

//go:embed admin_analytics.html
var analyticsHTML string

var analyticsPage = template.Must(template.New("analytics").Funcs(template.FuncMap{
	"rupees":    func(paise int64) string { return fmt.Sprintf("₹%d.%02d", paise/100, paise%100) },
	"emailLink": adminEmailLink,
	"phone":     adminPhone,
	// Cloudflare hides addresses behind a script, which this page's CSP blocks;
	// these markers tell it to leave the address as written.
	"emailOff": func(email string) template.HTML {
		return template.HTML("<!--email_off-->" + template.HTMLEscapeString(email) + "<!--/email_off-->")
	},
}).Parse(analyticsHTML))

var indiaTime = time.FixedZone("IST", 5*60*60+30*60)

type analyticsDay struct {
	Label                string
	NewAccounts, Signins int64
	// Google accounts that signed in that day, and those of them that were
	// created on an earlier day (people coming back).
	Active, Returning int64
	// Invitation funnel steps reached that day, counted once per browser tab.
	Views, Tries, Starts, Weddings, Videos int64
	commerce.AnalyticsCounts
}

type analyticsProduct struct {
	Label string
	commerce.AnalyticsCounts
}

type analyticsGoogleAccount struct {
	Name, Email string
	// Joined and LastSignin are India-time labels, empty when unknown.
	Joined, LastSignin           string
	Signins, ActiveDays          int64
	PlannerWeddings, Invitations int64
}

type analyticsReport struct {
	// Page is the admin page being shown; only its part of the report is filled in.
	Page, Title string
	HasRequests bool
	Overview    *adminOverview
	List        *adminAgencyList
	Agency      *adminAgencyDetail

	Range       string
	Period      string
	HasCommerce bool
	// Today points at the first entry of Days: today so far, India time.
	Today                   *analyticsDay
	Total                   analyticsDay
	Days                    []analyticsDay
	Products                []analyticsProduct
	GoogleAccounts          []analyticsGoogleAccount
	Funnel                  []analyticsFunnelStep
	FunnelSources           []analyticsFunnelSource
	Professional            *professionalAnalyticsReport
	ProfessionalUnavailable bool
}

// adminSession tells whether the request has a live session at all, and whether it
// belongs to the one Google account that may open the admin pages.
func (a *workspaceHTTP) adminSession(ctx context.Context, r *http.Request) (signedIn, admin bool, err error) {
	cookie, err := r.Cookie(workspaceSessionCookie)
	if a.login == nil || a.adminEmail == "" || err != nil || len(cookie.Value) != 43 {
		return false, false, nil
	}
	err = scanWorkspace(a.store.db.QueryRowContext(ctx, `SELECT COALESCE(admin_email = $2, false)
		FROM workspace_sessions WHERE token_hash = $1 AND expires_at > now()`,
		inviteHash(cookie.Value), a.adminEmail), &admin)
	if errors.Is(err, errWorkspaceNotFound) {
		return false, false, nil
	}
	return err == nil, admin, err
}

func (a *workspaceHTTP) RegisterAdmin(mux *http.ServeMux, shop *commerce.Shop) {
	a.registerProfessionalPilotReview(mux)
	page := func(name, title string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) { a.adminPage(w, r, shop, name, title) }
	}
	mux.HandleFunc("GET /admin", page("overview", "Overview"))
	mux.HandleFunc("GET /admin/agencies", page("agencies", "Agencies"))
	mux.HandleFunc("GET /admin/agencies/{agency}", page("agency", "Agency"))
	mux.HandleFunc("GET /admin/requests", page("requests", "Requests"))
	mux.HandleFunc("GET /admin/activity", page("activity", "Visits & sales"))
	mux.HandleFunc("GET /admin/accounts", page("accounts", "All accounts"))
}

func (a *workspaceHTTP) adminPage(w http.ResponseWriter, r *http.Request, shop *commerce.Shop, page, title string) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
	w.Header().Set("Referrer-Policy", "same-origin")
	if a == nil || a.login == nil || a.adminEmail == "" || !a.matchesHost(r) {
		http.NotFound(w, r)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	signedIn, admin, err := a.adminSession(ctx, r)
	switch {
	case err != nil:
		http.Error(w, "Admin access could not be checked.", http.StatusServiceUnavailable)
	case !signedIn:
		http.Redirect(w, r, "/auth/google/start?admin=1", http.StatusSeeOther)
	case !admin:
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusForbidden)
		fmt.Fprint(w, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Admin access</title><h1>Admin access</h1><p>You are signed in with a different Google account.</p><p><a href="/auth/google/start?admin=1">Sign in with your admin Google account</a></p></html>`)
	default:
		a.renderAdmin(ctx, w, r, shop, page, title)
	}
}

func (a *workspaceHTTP) renderAdmin(ctx context.Context, w http.ResponseWriter, r *http.Request, shop *commerce.Shop, page, title string) {
	report := analyticsReport{}
	now := time.Now()
	var err error
	switch page {
	case "overview", "agencies", "agency":
		var agencies []adminAgency
		if agencies, err = a.store.adminAgencies(ctx, now, a.adminEmail, a.professionalCreditMode); err != nil {
			break
		}
		if page == "overview" {
			report.Overview, err = a.store.adminOverview(ctx, now, agencies, func(email string) bool {
				return a.professionalCreatorAllowlisted(professionalEmail(email))
			})
		} else if page == "agencies" {
			report.List = filterAdminAgencies(agencies, r.URL.Query())
		} else {
			at := slices.IndexFunc(agencies, func(agency adminAgency) bool { return agency.ID == r.PathValue("agency") })
			if at < 0 {
				http.NotFound(w, r)
				return
			}
			title = agencies[at].Name
			report.Agency, err = a.store.adminAgencyDetail(ctx, agencies[at])
		}
	case "requests":
		if !a.professionalPilot {
			http.NotFound(w, r)
			return
		}
		report.Professional, err = a.professionalReport(ctx, r, now, 30)
	case "activity":
		days := 30
		switch r.URL.Query().Get("days") {
		case "7":
			days = 7
		case "90":
			days = 90
		}
		report, err = a.store.analytics(ctx, shop, now, days)
		if err == nil && a.professionalPilot {
			// Keep the other analytics usable even if optional pilot analytics fail.
			pro, proErr := a.professionalReport(ctx, r, now, days)
			if proErr != nil {
				log.Printf("professional analytics unavailable: %T", proErr)
				report.ProfessionalUnavailable = true
			}
			report.Professional = pro
		}
	case "accounts":
		report.GoogleAccounts, err = a.store.googleAccountAnalytics(ctx)
	}
	report.Page, report.Title, report.HasRequests = page, title, a.professionalPilot
	var body bytes.Buffer
	if err == nil {
		err = analyticsPage.Execute(&body, report)
	}
	if err != nil {
		log.Printf("could not load admin %s: %v", page, err)
		http.Error(w, "This page could not be loaded. Please try again.", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	body.WriteTo(w)
}

// professionalReport is the pilot's requests and activity, with what the review form may do.
func (a *workspaceHTTP) professionalReport(ctx context.Context, r *http.Request, now time.Time, days int) (*professionalAnalyticsReport, error) {
	y, m, d := now.In(indiaTime).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, indiaTime)
	pro, err := a.store.professionalAnalytics(ctx, today.AddDate(0, 0, 1-days), today.AddDate(0, 0, 1), now, a.professionalCreditMode)
	if err != nil {
		return nil, err
	}
	for i := range pro.Applications {
		row := &pro.Applications[i]
		row.Allowlisted = a.professionalCreatorAllowlisted(professionalEmail(row.Email))
		row.Approved = row.Allowlisted || row.Status == "approved"
	}
	pro.ReviewEnabled = a.professionalOnboarding
	pro.CreditsEnabled = a.professionalCreditMode != ""
	pro.MailEnabled = a.professionalPilotNotifications
	pro.MailWorker = a.professionalPilotMailWorker
	switch r.URL.Query().Get("pilot") {
	case "reviewed":
		pro.ReviewMessage = "Pilot decision saved."
	case "free-wedding":
		pro.ReviewMessage = "Free wedding given. The planner can use it the next time they create a wedding."
	case "queued":
		pro.ReviewMessage = "Missing or definitively failed emails queued. Sent and uncertain deliveries are not resent."
	}
	campaignCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	campaigns, err := a.store.professionalCampaignAnalytics(campaignCtx, today.AddDate(0, 0, 1-days), today.AddDate(0, 0, 1), now)
	if err != nil {
		pro.CampaignsUnavailable = true
		log.Printf("professional campaign analysis unavailable: %T", err)
	} else {
		pro.Campaigns = campaigns
	}
	return pro, nil
}

func (s *workspaceStore) analytics(ctx context.Context, shop *commerce.Shop, now time.Time, days int) (analyticsReport, error) {
	year, month, day := now.In(indiaTime).Date()
	today := time.Date(year, month, day, 0, 0, 0, 0, indiaTime)
	start, end := today.AddDate(0, 0, 1-days), today.AddDate(0, 0, 1)
	report := analyticsReport{
		Range: fmt.Sprint(days), HasCommerce: shop != nil,
		Period: start.Format("2 Jan 2006") + " – " + today.Format("2 Jan 2006"),
		Days:   make([]analyticsDay, days),
	}
	report.Today = &report.Days[0]
	byDay := make(map[string]*analyticsDay, days)
	for i := range report.Days {
		date := today.AddDate(0, 0, -i)
		report.Days[i].Label = date.Format("2 Jan")
		byDay[date.Format(time.DateOnly)] = &report.Days[i]
	}
	if err := s.readAccountAnalytics(ctx, start, end, byDay, &report.Total); err != nil {
		return report, err
	}
	var err error
	if report.Funnel, report.FunnelSources, err = s.funnelAnalytics(ctx, start, end); err != nil {
		return report, err
	}
	if err := s.funnelByDay(ctx, start, end, byDay, &report.Total); err != nil {
		return report, err
	}
	if shop == nil {
		return report, nil
	}
	sales, err := shop.Analytics(ctx, start, end)
	if err != nil {
		return report, err
	}
	byProduct := make(map[string]commerce.AnalyticsCounts)
	for _, row := range sales {
		report.Total.AnalyticsCounts.Add(row.AnalyticsCounts)
		byDay[row.Day].AnalyticsCounts.Add(row.AnalyticsCounts)
		counts := byProduct[row.Product]
		counts.Add(row.AnalyticsCounts)
		byProduct[row.Product] = counts
	}
	for label, counts := range byProduct {
		report.Products = append(report.Products, analyticsProduct{label, counts})
	}
	sort.Slice(report.Products, func(i, j int) bool {
		left, right := report.Products[i], report.Products[j]
		if left.Purchases != right.Purchases {
			return left.Purchases > right.Purchases
		}
		return left.Label < right.Label
	})
	return report, nil
}

// googleAccountAnalytics lists every Google account, newest first, with its
// sign-in history and the weddings it manages.
func (s *workspaceStore) googleAccountAnalytics(ctx context.Context) ([]analyticsGoogleAccount, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT a.display_name, COALESCE(a.google_email, ''), a.created_at, a.last_signin_at, a.signin_count,
			(SELECT COUNT(*) FROM workspace_account_signin_days d WHERE d.account_id = a.id),
			COUNT(w.id) FILTER (WHERE w.plan = 'family'), COUNT(w.id) FILTER (WHERE w.plan = 'invitation')
		FROM workspace_accounts a
		LEFT JOIN wedding_memberships m ON m.account_id = a.id AND m.role IN ('owner', 'co-organizer')
		LEFT JOIN weddings w ON w.id = m.wedding_id
		WHERE a.identity_subject LIKE $1
		GROUP BY a.id
		ORDER BY a.created_at DESC NULLS LAST, lower(a.google_email) NULLS LAST, lower(a.display_name), a.id`, googleSubjectPrefix+"%")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	label := func(at sql.NullTime) string {
		if !at.Valid {
			return ""
		}
		return at.Time.In(indiaTime).Format("2 Jan 2006, 15:04")
	}
	var accounts []analyticsGoogleAccount
	for rows.Next() {
		var account analyticsGoogleAccount
		var joined, lastSignin sql.NullTime
		if err := rows.Scan(&account.Name, &account.Email, &joined, &lastSignin, &account.Signins, &account.ActiveDays,
			&account.PlannerWeddings, &account.Invitations); err != nil {
			return nil, err
		}
		account.Joined, account.LastSignin = label(joined), label(lastSignin)
		accounts = append(accounts, account)
	}
	return accounts, rows.Err()
}

func (s *workspaceStore) readAccountAnalytics(ctx context.Context, start, end time.Time, byDay map[string]*analyticsDay, total *analyticsDay) error {
	rows, err := s.db.QueryContext(ctx, `WITH accounts AS (
		SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS day, COUNT(*) AS signups
		FROM workspace_accounts WHERE created_at >= $1 AND created_at < $2 AND identity_subject LIKE $3
		GROUP BY 1
	), logins AS (
		SELECT day, signins FROM workspace_daily_signins WHERE
			day >= ($1 AT TIME ZONE 'Asia/Kolkata')::date AND day < ($2 AT TIME ZONE 'Asia/Kolkata')::date
	), active AS (
		SELECT d.day, COUNT(*) AS active, COUNT(*) FILTER (
				WHERE a.created_at IS NULL OR (a.created_at AT TIME ZONE 'Asia/Kolkata')::date < d.day) AS returners
		FROM workspace_account_signin_days d JOIN workspace_accounts a ON a.id = d.account_id
		WHERE d.day >= ($1 AT TIME ZONE 'Asia/Kolkata')::date AND d.day < ($2 AT TIME ZONE 'Asia/Kolkata')::date
			AND a.identity_subject LIKE $3
		GROUP BY d.day
	)
	SELECT to_char(day, 'YYYY-MM-DD'), COALESCE(signups, 0), COALESCE(signins, 0), COALESCE(active, 0), COALESCE(returners, 0)
	FROM accounts FULL JOIN logins USING (day) FULL JOIN active USING (day)`, start, end, googleSubjectPrefix+"%")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var date string
		var accounts, signins, active, returning int64
		if err := rows.Scan(&date, &accounts, &signins, &active, &returning); err != nil {
			return err
		}
		day := byDay[date]
		if day == nil {
			continue
		}
		day.NewAccounts, day.Signins, day.Active, day.Returning = accounts, signins, active, returning
		total.NewAccounts += accounts
		total.Signins += signins
		// Total.Active and Total.Returning add up account-days, not distinct
		// people: the daily table is where they are read.
		total.Active += active
		total.Returning += returning
	}
	return rows.Err()
}
