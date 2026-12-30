package workspace

import (
	"context"
	"database/sql"
	"fmt"
	"html/template"
	"net/url"
	"sort"
	"strings"
	"time"
)

// An agency nobody has opened for this long is worth a call.
const adminQuietDays = 14

type adminAgency struct {
	ID, Name, Owner, Email, Phone, Source string
	Created, Seen                         string
	Yours                                 bool // owned by the admin's own account
	OwnerID                               string
	Staff, Invited                        int64
	Weddings, Upcoming, Guests, WithGuest int64
	NewWeddings                           int64 // created in the last 7 days
	CreditsLeft, Bought                   int64
	created, seen                         time.Time
	quietDays                             int
}

// Quiet is empty while someone from the agency has been in recently.
func (a adminAgency) Quiet() string {
	if a.quietDays < adminQuietDays {
		return ""
	}
	return fmt.Sprintf("Quiet for %d days", a.quietDays)
}

func (a adminAgency) Stage() string {
	switch {
	case a.Weddings == 0:
		return "No wedding yet"
	case a.WithGuest == 0:
		return "No guests yet"
	}
	return "Planning"
}

// adminBar is one labelled bar: a count out of a whole.
type adminBar struct {
	Label        string
	Count, Whole int64
}

func (b adminBar) Percent() int64 {
	if b.Whole == 0 {
		return 0
	}
	return b.Count * 100 / b.Whole
}

type adminOverview struct {
	Agencies, NewAgencies, Owners, Staff, Users   int64
	Weddings, NewWeddings, Upcoming, Guests       int64
	GuestsPerWedding                              int64
	Waiting, NotSetUp, NoWedding, NoGuests, Quiet int64
	Journey, Features                             []adminBar
	Accounts, FamilyWeddings, Invitations         int64
	FamilyGuests                                  int64
	Latest                                        []adminAgency
}

type adminAgencyList struct {
	Agencies            []adminAgency
	Total               int
	Search, Show, Sort  string
	ShowOptions, Sorted []adminOption
}

type adminOption struct{ Value, Label string }

type adminAgencyDetail struct {
	adminAgency
	Team     []adminTeamMember
	Projects []adminProject
}

type adminTeamMember struct{ Name, Email, Phone, Joined, LastSignin string }

// adminProject has no wedding or client name: those are the agency's client details.
type adminProject struct {
	Date, Created                                     string
	Guests, Functions, Tasks, Vendors, Rooms, Pickups int64
	RSVPLinks                                         int64
	ClientPage                                        bool
}

var (
	adminShowOptions = []adminOption{{"", "All agencies"}, {"no-wedding", "No wedding yet"}, {"no-guests", "No guests yet"}, {"quiet", "Quiet for 14 days or more"}}
	adminSortOptions = []adminOption{{"", "Newest first"}, {"weddings", "Most weddings"}, {"guests", "Most guests"}, {"seen", "Last seen"}}
)

// adminProjectsCTE is every agency wedding that is still open: refunded weddings,
// and expired ones waiting to be removed, don't count.
const adminProjectsCTE = `WITH projects AS (
	SELECT p.organization_id, p.wedding_id, p.created_at, w.wedding_date
	FROM professional_organization_weddings p JOIN weddings w ON w.id = p.wedding_id
	WHERE NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id = p.wedding_id
		AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))
) `

func adminDate(at time.Time) string {
	if at.IsZero() {
		return ""
	}
	return at.In(indiaTime).Format("2 Jan 2006")
}

// adminAgencies reads every agency, newest first, with its contact details and totals.
func (s *workspaceStore) adminAgencies(ctx context.Context, now time.Time, adminEmail, creditMode string) ([]adminAgency, error) {
	rows, err := s.db.QueryContext(ctx, adminProjectsCTE+`, guests AS (
		SELECT p.wedding_id, count(*) AS total FROM projects p JOIN wedding_guests g ON g.wedding_id = p.wedding_id GROUP BY p.wedding_id
	), totals AS (
		SELECT p.organization_id, count(*) AS weddings, count(*) FILTER (WHERE p.wedding_date >= ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date) AS upcoming,
			count(*) FILTER (WHERE p.created_at > $1::timestamptz - interval '7 days') AS recent,
			COALESCE(sum(g.total), 0)::bigint AS guests, count(g.total) AS with_guests
		FROM projects p LEFT JOIN guests g ON g.wedding_id = p.wedding_id GROUP BY p.organization_id
	)
	SELECT o.id, o.name, o.owner_account_id, a.display_name, COALESCE(a.google_email, ''),
		COALESCE(NULLIF(o.phone, ''), NULLIF(r.phone, ''), ''),
		COALESCE(c.source || COALESCE(' / ' || NULLIF(c.campaign, ''), ''), ''), o.created_at,
		(SELECT max(day)::timestamp AT TIME ZONE 'Asia/Kolkata' FROM professional_organization_visit_days v WHERE v.organization_id = o.id),
		(SELECT count(*) FROM professional_organization_staff m WHERE m.organization_id = o.id),
		(SELECT count(*) FROM professional_organization_invites i WHERE i.organization_id = o.id AND i.state = 'pending' AND i.expires_at > now()),
		COALESCE(t.weddings, 0), COALESCE(t.upcoming, 0), COALESCE(t.recent, 0), COALESCE(t.guests, 0), COALESCE(t.with_guests, 0),
		(SELECT count(*) FROM professional_credit_grants g JOIN professional_wedding_credits k ON k.grant_id = g.id
			WHERE g.organization_id = o.id AND g.mode = $2 AND k.consumed_at IS NULL AND k.revoked_at IS NULL),
		COALESCE((SELECT sum(g.quantity) FROM professional_credit_grants g WHERE g.organization_id = o.id AND g.mode = 'live' AND g.kind = 'purchase'), 0)::bigint
	FROM professional_organizations o JOIN workspace_accounts a ON a.id = o.owner_account_id
	LEFT JOIN professional_pilot_requests r ON r.account_id = o.owner_account_id
	LEFT JOIN professional_campaign_attribution c ON c.account_id = o.owner_account_id
	LEFT JOIN totals t ON t.organization_id = o.id
	ORDER BY o.created_at DESC, o.id`, now, creditMode)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	year, month, day := now.In(indiaTime).Date()
	today := time.Date(year, month, day, 0, 0, 0, 0, indiaTime)
	var agencies []adminAgency
	for rows.Next() {
		var row adminAgency
		var seen sql.NullTime
		if err := rows.Scan(&row.ID, &row.Name, &row.OwnerID, &row.Owner, &row.Email, &row.Phone, &row.Source, &row.created, &seen,
			&row.Staff, &row.Invited, &row.Weddings, &row.Upcoming, &row.NewWeddings, &row.Guests, &row.WithGuest,
			&row.CreditsLeft, &row.Bought); err != nil {
			return nil, err
		}
		row.Yours = adminEmail != "" && strings.EqualFold(strings.TrimSpace(row.Email), adminEmail)
		row.seen = row.created
		if seen.Valid {
			row.seen, row.Seen = seen.Time, adminDate(seen.Time)
		}
		row.Created = adminDate(row.created)
		year, month, day := row.seen.In(indiaTime).Date()
		row.quietDays = int(today.Sub(time.Date(year, month, day, 0, 0, 0, 0, indiaTime)).Hours() / 24)
		agencies = append(agencies, row)
	}
	return agencies, rows.Err()
}

func (s *workspaceStore) adminOverview(ctx context.Context, now time.Time, agencies []adminAgency, allowlisted func(string) bool) (*adminOverview, error) {
	result := &adminOverview{Agencies: int64(len(agencies)), Latest: agencies[:min(5, len(agencies))]}
	owners := map[string]*adminAgency{} // one entry per owner, adding up their agencies
	for _, agency := range agencies {
		if agency.created.After(now.AddDate(0, 0, -7)) {
			result.NewAgencies++
		}
		result.Weddings += agency.Weddings
		result.NewWeddings += agency.NewWeddings
		result.Upcoming += agency.Upcoming
		result.Guests += agency.Guests
		switch agency.Stage() {
		case "No wedding yet":
			result.NoWedding++
		case "No guests yet":
			result.NoGuests++
		}
		if agency.Quiet() != "" {
			result.Quiet++
		}
		owner := owners[agency.OwnerID]
		if owner == nil {
			owner = &adminAgency{}
			owners[agency.OwnerID] = owner
		}
		owner.Weddings += agency.Weddings
		owner.WithGuest += agency.WithGuest
		owner.Bought += agency.Bought
	}
	result.Owners = int64(len(owners))
	if result.Weddings > 0 {
		result.GuestsPerWedding = (result.Guests + result.Weddings/2) / result.Weddings
	}

	// How far each planner got: everyone who asked for access or already has an agency.
	asked, approved := result.Owners, result.Owners
	rows, err := s.db.QueryContext(ctx, `SELECT r.account_id, COALESCE(a.google_email, ''),
			COALESCE((SELECT d.decision FROM professional_pilot_decisions d WHERE d.account_id = r.account_id ORDER BY d.id DESC LIMIT 1), 'pending')
		FROM professional_pilot_requests r JOIN workspace_accounts a ON a.id = r.account_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var account, email, decision string
		if err := rows.Scan(&account, &email, &decision); err != nil {
			return nil, err
		}
		if owners[account] != nil {
			continue
		}
		asked++
		if decision == "approved" || allowlisted(email) {
			approved++
			result.NotSetUp++
		} else if decision == "pending" {
			result.Waiting++
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	var withWedding, withGuests, repeat, paid int64
	for _, owner := range owners {
		if owner.Weddings > 0 {
			withWedding++
		}
		if owner.WithGuest > 0 {
			withGuests++
		}
		if owner.Weddings > 1 {
			repeat++
		}
		if owner.Bought > 0 {
			paid++
		}
	}
	result.Journey = []adminBar{{"Asked for access", asked, asked}, {"Approved", approved, asked}, {"Created their agency", result.Owners, asked},
		{"Added a wedding", withWedding, asked}, {"Added guests", withGuests, asked}, {"Has two or more weddings", repeat, asked}, {"Bought wedding credits", paid, asked}}

	// Which parts of the planner agencies' weddings actually use.
	features := []struct{ label, table string }{
		{"Guest list", "wedding_guests"}, {"Functions", "wedding_functions"}, {"Tasks", "wedding_tasks"}, {"Vendors", "wedding_vendors"},
		{"Rooms", "wedding_rooms"}, {"Pickups", "wedding_pickups"}, {"RSVP links", "wedding_rsvp_links"}, {"Day schedule", "wedding_run_sheet"},
	}
	columns, used := "", make([]int64, len(features)+1)
	targets := make([]any, len(used))
	for i := range used {
		targets[i] = &used[i]
	}
	for _, feature := range features {
		columns += "count(*) FILTER (WHERE EXISTS (SELECT 1 FROM " + feature.table + " x WHERE x.wedding_id = p.wedding_id)), "
	}
	if err := s.db.QueryRowContext(ctx, adminProjectsCTE+"SELECT "+columns+
		"count(*) FILTER (WHERE EXISTS (SELECT 1 FROM professional_client_portals x WHERE x.wedding_id = p.wedding_id AND x.published)) FROM projects p").Scan(targets...); err != nil {
		return nil, err
	}
	for i, feature := range features {
		result.Features = append(result.Features, adminBar{feature.label, used[i], result.Weddings})
	}
	result.Features = append(result.Features, adminBar{"Client page", used[len(features)], result.Weddings})
	sort.SliceStable(result.Features, func(i, j int) bool { return result.Features[i].Count > result.Features[j].Count })

	// Families are everyone whose wedding isn't run by an agency.
	err = s.db.QueryRowContext(ctx, `WITH families AS (
			SELECT w.id, w.plan FROM weddings w WHERE NOT EXISTS (SELECT 1 FROM professional_organization_weddings p WHERE p.wedding_id = w.id)
				AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id = w.id AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))
		)
		SELECT (SELECT count(*) FROM professional_organization_staff),
			(SELECT count(*) FROM (SELECT owner_account_id FROM professional_organizations UNION SELECT account_id FROM professional_organization_staff) u),
			(SELECT count(*) FROM workspace_accounts WHERE identity_subject LIKE $1),
			(SELECT count(*) FROM families WHERE plan = 'family'), (SELECT count(*) FROM families WHERE plan = 'invitation'),
			(SELECT count(*) FROM wedding_guests g JOIN families f ON f.id = g.wedding_id)`, googleSubjectPrefix+"%").
		Scan(&result.Staff, &result.Users, &result.Accounts, &result.FamilyWeddings, &result.Invitations, &result.FamilyGuests)
	return result, err
}

// filterAdminAgencies applies the list's search, filter and order. An unknown value is ignored.
func filterAdminAgencies(agencies []adminAgency, query url.Values) *adminAgencyList {
	known := func(options []adminOption, value string) string {
		for _, option := range options {
			if option.Value == value {
				return value
			}
		}
		return ""
	}
	list := &adminAgencyList{Total: len(agencies), Search: strings.TrimSpace(query.Get("q")),
		Show: known(adminShowOptions, query.Get("show")), Sort: known(adminSortOptions, query.Get("sort")),
		ShowOptions: adminShowOptions, Sorted: adminSortOptions}
	search := strings.ToLower(list.Search)
	digits := phoneDigits(search)
	for _, agency := range agencies {
		if search != "" && !strings.Contains(strings.ToLower(agency.Name+"\n"+agency.Owner+"\n"+agency.Email), search) &&
			(len(digits) < 3 || !strings.Contains(phoneDigits(agency.Phone), digits)) {
			continue
		}
		if list.Show == "no-wedding" && agency.Stage() != "No wedding yet" || list.Show == "no-guests" && agency.Stage() != "No guests yet" ||
			list.Show == "quiet" && agency.Quiet() == "" {
			continue
		}
		list.Agencies = append(list.Agencies, agency)
	}
	sort.SliceStable(list.Agencies, func(i, j int) bool {
		left, right := list.Agencies[i], list.Agencies[j]
		switch list.Sort {
		case "weddings":
			return left.Weddings > right.Weddings
		case "guests":
			return left.Guests > right.Guests
		case "seen":
			return left.seen.After(right.seen)
		}
		return false
	})
	return list
}

func (s *workspaceStore) adminAgencyDetail(ctx context.Context, agency adminAgency) (*adminAgencyDetail, error) {
	result := &adminAgencyDetail{adminAgency: agency}
	team, err := s.db.QueryContext(ctx, `SELECT a.display_name, COALESCE(a.google_email, ''), m.phone, m.joined_at, a.last_signin_at
		FROM professional_organization_staff m JOIN workspace_accounts a ON a.id = m.account_id
		WHERE m.organization_id = $1 ORDER BY m.joined_at, a.id`, agency.ID)
	if err != nil {
		return nil, err
	}
	defer team.Close()
	for team.Next() {
		var member adminTeamMember
		var joined time.Time
		var signin sql.NullTime
		if err := team.Scan(&member.Name, &member.Email, &member.Phone, &joined, &signin); err != nil {
			return nil, err
		}
		member.Joined, member.LastSignin = adminDate(joined), adminDate(signin.Time)
		result.Team = append(result.Team, member)
	}
	if err := team.Err(); err != nil {
		return nil, err
	}
	count := func(table string) string {
		return "(SELECT count(*) FROM " + table + " x WHERE x.wedding_id = p.wedding_id), "
	}
	projects, err := s.db.QueryContext(ctx, adminProjectsCTE+"SELECT p.wedding_date, p.created_at, "+
		count("wedding_guests")+count("wedding_functions")+count("wedding_tasks")+count("wedding_vendors")+count("wedding_rooms")+
		count("wedding_pickups")+count("wedding_rsvp_links")+
		`EXISTS (SELECT 1 FROM professional_client_portals x WHERE x.wedding_id = p.wedding_id AND x.published)
		FROM projects p WHERE p.organization_id = $1 ORDER BY p.wedding_date, p.wedding_id`, agency.ID)
	if err != nil {
		return nil, err
	}
	defer projects.Close()
	for projects.Next() {
		var project adminProject
		var date, created time.Time
		if err := projects.Scan(&date, &created, &project.Guests, &project.Functions, &project.Tasks, &project.Vendors, &project.Rooms,
			&project.Pickups, &project.RSVPLinks, &project.ClientPage); err != nil {
			return nil, err
		}
		project.Date, project.Created = date.Format("2 Jan 2006"), adminDate(created)
		result.Projects = append(result.Projects, project)
	}
	return result, projects.Err()
}

func phoneDigits(phone string) string {
	return strings.Map(func(r rune) rune {
		if r < '0' || r > '9' {
			return -1
		}
		return r
	}, phone)
}

// adminPhone links a saved number to a call and, when it is complete, to WhatsApp.
// A ten-digit number is an Indian mobile.
func adminPhone(phone string) template.HTML {
	digits := phoneDigits(phone)
	shown := template.HTMLEscapeString(phone)
	if len(digits) < 5 {
		return template.HTML(shown)
	}
	dial := digits
	if strings.HasPrefix(strings.TrimSpace(phone), "+") {
		dial = "+" + digits
	}
	link := `<a href="tel:` + dial + `">` + shown + `</a>`
	if trimmed := strings.TrimLeft(digits, "0"); len(trimmed) == 10 {
		digits = "91" + trimmed
	}
	if len(digits) >= 11 && len(digits) <= 15 && digits[0] != '0' {
		link += ` · <a href="https://wa.me/` + digits + `" rel="noreferrer">WhatsApp</a>`
	}
	return template.HTML(link)
}

func adminEmailLink(email string) template.HTML {
	return template.HTML(`<!--email_off--><a href="mailto:` + template.HTMLEscapeString(url.PathEscape(email)) + `">` + template.HTMLEscapeString(email) + `</a><!--/email_off-->`)
}
