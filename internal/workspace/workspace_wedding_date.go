package workspace

import (
	"context"
	"errors"
	"strings"
	"time"
)

// errWeddingDateRange: a new wedding date must be between today and two
// years from today, in the wedding's time zone.
var errWeddingDateRange = errors.New("wedding date out of range")

// weddingDateYearsAhead caps how far a wedding can be moved. The date sets
// when RSVP links, paid access and unpaid drafts end, so an open-ended date
// would let access run on indefinitely.
const weddingDateYearsAhead = 2

// changeWeddingDate moves a wedding to a new date, for its owner or a
// co-organizer. Every function moves by the same number of days and keeps its
// local time. Access periods follow on their own: they are worked out from
// the wedding date whenever they are checked (see family_wedding_access).
// The couple's names and the published invitation's design are untouched;
// guests see the new date at once, since dates are read live. Links they
// already have are extended to match.
func (s *workspaceStore) changeWeddingDate(ctx context.Context, wedding, actor, date string) error {
	next, err := time.Parse(time.DateOnly, date)
	if err != nil || next.Format(time.DateOnly) != date {
		return errWorkspaceInput
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var current, zone string
	if err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT w.wedding_date::text, w.time_zone FROM weddings w
		WHERE w.id = $1 AND `+planningOrganizer+` FOR UPDATE OF w`, wedding, actor), &current, &zone); err != nil {
		return err
	}
	location, err := time.LoadLocation(zone)
	if err != nil {
		return err
	}
	year, month, day := time.Now().In(location).Date()
	today := time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
	if next.Before(today) || next.After(today.AddDate(weddingDateYearsAhead, 0, 0)) {
		return errWeddingDateRange
	}
	previous, err := time.Parse(time.DateOnly, current)
	if err != nil {
		return err
	}
	days := int(next.Sub(previous).Hours() / 24)
	if days == 0 {
		return tx.Commit()
	}
	if _, err := tx.ExecContext(ctx, `UPDATE weddings SET wedding_date = $2 WHERE id = $1`, wedding, date); err != nil {
		return err
	}
	// Shift in local time, so a 7 PM function stays at 7 PM.
	if _, err := tx.ExecContext(ctx, `UPDATE wedding_functions
		SET starts_at = ((starts_at AT TIME ZONE $3) + make_interval(days => $2::int)) AT TIME ZONE $3
		WHERE wedding_id = $1`, wedding, days, zone); err != nil {
		return err
	}
	// Links guests already have last as long as ones made today would, and never
	// less than they did. Links that were turned off or have ended stay that way.
	if _, err := tx.ExecContext(ctx, `UPDATE wedding_rsvp_links
		SET expires_at = GREATEST(expires_at, ($2::date + 3)::timestamp AT TIME ZONE $3)
		WHERE wedding_id = $1 AND revoked_at IS NULL AND expires_at > now()`, wedding, date, zone); err != nil {
		return err
	}
	// A link to one day's schedule follows that day's functions to their new date.
	if _, err := tx.ExecContext(ctx, `UPDATE wedding_guest_schedule_links l
		SET scope_date = l.scope_date + $2::int, expires_at = GREATEST(l.expires_at, (
			SELECT max(f.starts_at) + interval '2 days' FROM wedding_functions f WHERE f.wedding_id = l.wedding_id
			AND (l.scope_date IS NULL OR (f.starts_at AT TIME ZONE $3)::date = l.scope_date + $2::int)
			AND (l.function_id IS NULL OR f.id = l.function_id)
			AND (NOT f.family_only OR f.id = ANY(l.family_function_ids))))
		WHERE l.wedding_id = $1 AND l.revoked_at IS NULL AND l.expires_at > now()`, wedding, days, zone); err != nil {
		return err
	}
	return tx.Commit()
}

// renameWedding changes the wedding's name, for its owner or a co-organizer.
// The couple's names on the invitation are its own content and stay as they are.
func (s *workspaceStore) renameWedding(ctx context.Context, wedding, actor, name string) error {
	name = strings.TrimSpace(name)
	if !validLabel(name, 120) {
		return errWorkspaceInput
	}
	return scanWorkspace(s.db.QueryRowContext(ctx, `UPDATE weddings SET name = $3 WHERE id = $1 AND `+planningOrganizer+` RETURNING id`,
		wedding, actor, name), &wedding)
}
