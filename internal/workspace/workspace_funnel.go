package workspace

import (
	"context"
	"fmt"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// The invitation funnel, in the order a buyer moves through it. The browser
// reports each step at most once per visit; the server keeps daily totals
// only, so nothing here identifies a visitor, account or wedding.
var funnelSteps = []struct{ Key, Label string }{
	{"landing_view", "Opened the invitations page"},
	{"design_preview", "Previewed a design"},
	{"try_names", "Tried their own names"},
	{"start_click", "Chose to make one"},
	{"guest_edit", "Edited it without signing in"},
	{"guest_save", "Chose to save it (sign-in next)"},
	{"wedding_created", "Created a wedding"},
	{"studio_open", "Opened the invitation studio"},
	{"video_render", "Made a WhatsApp video"},
	{"preview_link", "Made a family preview link"},
	{"reminder_on", "Asked for a reminder email"},
	{"reminder_sent", "Were sent the reminder"},
	{"reminder_return", "Opened the studio after the reminder"},
	{"pack_checkout", "Started Invitation Pack checkout"},
	{"invitation_published", "Published an invitation"},
	{"upgrade_checkout", "Started the Family Pass upgrade"},
	// Guests, not organizers: how far shared invitations travel.
	{"share_view", "Guests opened a shared invitation"},
	{"preview_view", "Family opened a preview link"},
}

// serverFunnelSteps are counted by the server only.
var serverFunnelSteps = map[string]bool{"share_view": true, "preview_view": true,
	"reminder_on": true, "reminder_sent": true, "reminder_return": true}

var funnelSource = regexp.MustCompile(`^[a-z0-9_.-]{1,40}$`)

func knownFunnelStep(step string) bool {
	for _, known := range funnelSteps {
		if known.Key == step {
			return true
		}
	}
	return false
}

// countFunnelStep is open to signed-out visitors, so it accepts only known
// steps from this site's own pages and never fails loudly.
func (a *workspaceHTTP) countFunnelStep(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Header.Get("Origin") != a.origin {
		httpx.Fail(w, http.StatusForbidden, "Open the site from its configured address.")
		return
	}
	var input struct{ Step, Source string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !knownFunnelStep(input.Step) || serverFunnelSteps[input.Step] {
		httpx.Fail(w, http.StatusBadRequest, "Unknown step.")
		return
	}
	source := strings.ToLower(strings.TrimSpace(input.Source))
	if !funnelSource.MatchString(source) {
		source = ""
	}
	ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
	defer cancel()
	if err := a.store.countFunnelStep(ctx, input.Step, source); err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// funnelRowsPerDay caps how many step and source pairs one day can hold.
// Anyone can call the endpoint, so once a day is full, new sources are
// counted without their source rather than adding rows.
const funnelRowsPerDay = 500

func (s *workspaceStore) countFunnelStep(ctx context.Context, step, source string) error {
	_, err := s.db.ExecContext(ctx, `WITH today AS (SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS day)
		INSERT INTO invitation_funnel_daily (day, step, source, sessions)
		SELECT today.day, $1, CASE WHEN $2 = '' OR EXISTS (
				SELECT 1 FROM invitation_funnel_daily f WHERE f.day = today.day AND f.step = $1 AND f.source = $2)
			OR (SELECT count(*) FROM invitation_funnel_daily f WHERE f.day = today.day) < $3 THEN $2 ELSE '' END, 1
		FROM today
		ON CONFLICT (day, step, source) DO UPDATE SET sessions = invitation_funnel_daily.sessions + 1`, step, source, funnelRowsPerDay)
	return err
}

type analyticsFunnelStep struct {
	Label    string
	Sessions int64
	// Share of the first step's sessions, as a whole percentage.
	OfFirst string
}

type analyticsFunnelSource struct {
	Source                                                          string
	Views, Tries, Starts, Edits, Saves, Weddings, Videos, Checkouts int64
}

func (s *workspaceStore) funnelAnalytics(ctx context.Context, start, end time.Time) ([]analyticsFunnelStep, []analyticsFunnelSource, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT step, source, SUM(sessions) FROM invitation_funnel_daily
		WHERE day >= ($1 AT TIME ZONE 'Asia/Kolkata')::date AND day < ($2 AT TIME ZONE 'Asia/Kolkata')::date
		GROUP BY step, source`, start, end)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	totals := make(map[string]int64)
	bySource := make(map[string]*analyticsFunnelSource)
	for rows.Next() {
		var step, source string
		var sessions int64
		if err := rows.Scan(&step, &source, &sessions); err != nil {
			return nil, nil, err
		}
		totals[step] += sessions
		row := bySource[source]
		if row == nil {
			label := source
			if label == "" {
				label = "(direct or unknown)"
			}
			row = &analyticsFunnelSource{Source: label}
			bySource[source] = row
		}
		switch step {
		case "landing_view":
			row.Views += sessions
		case "try_names":
			row.Tries += sessions
		case "start_click":
			row.Starts += sessions
		case "guest_edit":
			row.Edits += sessions
		case "guest_save":
			row.Saves += sessions
		case "wedding_created":
			row.Weddings += sessions
		case "video_render":
			row.Videos += sessions
		case "pack_checkout":
			row.Checkouts += sessions
		}
	}
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}
	steps := make([]analyticsFunnelStep, len(funnelSteps))
	first := totals[funnelSteps[0].Key]
	for i, step := range funnelSteps {
		steps[i] = analyticsFunnelStep{Label: step.Label, Sessions: totals[step.Key], OfFirst: "–"}
		if first > 0 {
			steps[i].OfFirst = fmt.Sprintf("%d%%", totals[step.Key]*100/first)
		}
	}
	sources := make([]analyticsFunnelSource, 0, len(bySource))
	for _, row := range bySource {
		sources = append(sources, *row)
	}
	sort.Slice(sources, func(i, j int) bool {
		if sources[i].Views != sources[j].Views {
			return sources[i].Views > sources[j].Views
		}
		return sources[i].Source < sources[j].Source
	})
	return steps, sources, nil
}

// funnelByDay adds each day's invitation funnel steps to the daily rows, so
// the report shows progress day by day and for today so far.
func (s *workspaceStore) funnelByDay(ctx context.Context, start, end time.Time, byDay map[string]*analyticsDay, total *analyticsDay) error {
	rows, err := s.db.QueryContext(ctx, `SELECT to_char(day, 'YYYY-MM-DD'), step, SUM(sessions) FROM invitation_funnel_daily
		WHERE day >= ($1 AT TIME ZONE 'Asia/Kolkata')::date AND day < ($2 AT TIME ZONE 'Asia/Kolkata')::date
			AND step IN ('landing_view', 'try_names', 'start_click', 'wedding_created', 'video_render')
		GROUP BY 1, 2`, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var date, step string
		var sessions int64
		if err := rows.Scan(&date, &step, &sessions); err != nil {
			return err
		}
		for _, day := range []*analyticsDay{byDay[date], total} {
			if day == nil {
				continue
			}
			switch step {
			case "landing_view":
				day.Views += sessions
			case "try_names":
				day.Tries += sessions
			case "start_click":
				day.Starts += sessions
			case "wedding_created":
				day.Weddings += sessions
			case "video_render":
				day.Videos += sessions
			}
		}
	}
	return rows.Err()
}
