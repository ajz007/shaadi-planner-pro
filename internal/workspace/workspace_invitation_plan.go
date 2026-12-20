package workspace

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
)

// Invitation-only weddings are free to design. Until an invitation pass is
// linked to the wedding they can't be published, and their WhatsApp videos
// are watermarked previews that can be watched but not downloaded.
var (
	errInvitationDraftLimit = errors.New("an unpaid invitation-only wedding already exists")
	errInvitationUnpaid     = errors.New("invitation pack required")
)

// unpaidVideoRenders caps preview renders for an unpaid wedding, across both
// kinds of video, so free accounts can't run up rendering costs.
const unpaidVideoRenders = 10

func createInvitationWedding(ctx context.Context, tx *sql.Tx, account, name, date, zone string) (string, error) {
	// One account creating two weddings at once must not slip past the limit.
	if _, err := tx.ExecContext(ctx, "SELECT pg_advisory_xact_lock(hashtext('invitation-wedding:' || $1))", account); err != nil {
		return "", err
	}
	var expired, unpaid bool
	if err := tx.QueryRowContext(ctx, `SELECT (($1::date + 91)::timestamp AT TIME ZONE $2) <= now(), EXISTS (
			SELECT 1 FROM weddings w JOIN wedding_memberships m ON m.wedding_id = w.id AND m.role = 'owner'
			WHERE m.account_id = $3 AND w.plan = 'invitation'
			AND NOT EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id = w.id))`, date, zone, account).Scan(&expired, &unpaid); err != nil {
		return "", err
	}
	if expired {
		return "", errFamilyWeddingExpired
	}
	if unpaid {
		return "", errInvitationDraftLimit
	}
	wedding, err := createWorkspaceWedding(ctx, tx, account, name, date, zone)
	if err != nil {
		return "", err
	}
	_, err = tx.ExecContext(ctx, "UPDATE weddings SET plan = 'invitation' WHERE id = $1", wedding)
	return wedding, err
}

// weddingPlanQuery returns a wedding's plan and whether it is paid for. Full
// planner weddings count as paid: they were created with a pass, or before
// passes were required.
const weddingPlanQuery = `SELECT w.plan, w.plan = 'family' OR EXISTS (
	SELECT 1 FROM family_passes p WHERE p.wedding_id = w.id AND p.revoked_at IS NULL)
	FROM weddings w WHERE w.id = $1`

func (s *workspaceStore) weddingPlan(ctx context.Context, wedding string) (plan string, paid bool, err error) {
	err = scanWorkspace(s.db.QueryRowContext(ctx, weddingPlanQuery, wedding), &plan, &paid)
	return plan, paid, err
}

// invitationRoute reports whether an invitation-only wedding may use a
// route: the invitation studio, its videos and cover photo, the functions and
// places the invitation lists, and sharing the work with co-organizers.
func invitationRoute(r *http.Request) bool {
	const wedding = "/api/workspace/weddings/{wedding}"
	switch strings.TrimPrefix(r.Pattern, r.Method+" ") {
	case wedding, wedding + "/planning", wedding + "/team-access", wedding + "/team-access/{person}",
		wedding + "/guest-rsvp/page", wedding + "/guest-rsvp/invitation", wedding + "/guest-rsvp/invitation/music",
		wedding + "/guest-rsvp/invitation/publish", wedding + "/guest-rsvp/invitation/share",
		wedding + "/guest-rsvp/invitation/preview-link", wedding + "/guest-rsvp/invitation/reminder",
		wedding + "/guest-rsvp/invitation/photos",
		wedding + "/guest-rsvp/videos", wedding + "/guest-rsvp/videos/{kind}", wedding + "/guest-rsvp/videos/design", wedding + "/invitation-pack",
		wedding + "/invitation-upgrade":
		return true
	case wedding + "/{action}":
		return r.PathValue("action") == "functions"
	case wedding + "/planning/{kind}/{record}":
		kind := r.PathValue("kind")
		return kind == "functions" || kind == "places"
	}
	return false
}
