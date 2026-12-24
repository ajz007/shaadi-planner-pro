package workspace

import (
	"context"
	"database/sql"
	"errors"
	"html"
	"net/http"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
	"github.com/jackc/pgx/v5/pgconn"
)

// A preview link, /p/{slug}, shows the family the latest saved draft so they
// can approve it before it is published or paid for. It must not stand in for
// the share link that comes with the Invitation Pack: the page is marked as a
// preview, leaves out contacts and music, and stops working after a week.

type invitationPreviewLink struct {
	URL       string     `json:"url,omitempty"`
	ExpiresAt *time.Time `json:"expiresAt,omitempty"`
}

func (a *workspaceHTTP) previewURL(slug string) string {
	if slug == "" {
		return ""
	}
	return a.origin + "/p/" + slug
}

// saveInvitationPreview makes the preview link, keeps a working one for
// another week, or turns it off.
func (a *workspaceHTTP) saveInvitationPreview(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	var input struct{ Enabled bool }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	if !input.Enabled {
		var id string
		err := scanWorkspace(a.store.db.QueryRowContext(ctx, `UPDATE wedding_invitations SET preview_slug=NULL,preview_expires_at=NULL
			WHERE wedding_id=$1 AND `+planningOrganizer+` RETURNING wedding_id`, wedding, actor), &id)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, invitationPreviewLink{})
		return
	}
	var name string
	if err := scanWorkspace(a.store.db.QueryRowContext(ctx, `SELECT name FROM weddings WHERE id=$1`, wedding), &name); err != nil {
		workspaceFailure(w, err)
		return
	}
	var slug string
	var expires time.Time
	for attempt := 0; ; attempt++ {
		err := scanWorkspace(a.store.db.QueryRowContext(ctx, `UPDATE wedding_invitations SET
			preview_slug=CASE WHEN preview_expires_at>now() THEN preview_slug ELSE $3 END,preview_expires_at=now()+interval '7 days'
			WHERE wedding_id=$1 AND `+planningOrganizer+` RETURNING preview_slug,preview_expires_at`,
			wedding, actor, newShareSlug(name)), &slug, &expires)
		var dbError *pgconn.PgError
		if err != nil && attempt < 2 && errors.As(err, &dbError) && dbError.Code == "23505" {
			continue
		}
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		break
	}
	httpx.Reply(w, http.StatusOK, invitationPreviewLink{URL: a.previewURL(slug), ExpiresAt: &expires})
}

// previewedInvitation is the wedding behind a working preview link.
type previewedInvitation struct{ Wedding, Name, Date, TimeZone, Design string }

func findPreviewedInvitation(ctx context.Context, db workspaceQueryer, slug string) (previewedInvitation, error) {
	var found previewedInvitation
	if !shareSlugPattern.MatchString(slug) {
		return found, errWorkspaceNotFound
	}
	err := scanWorkspace(db.QueryRowContext(ctx, `SELECT w.id,w.name,w.wedding_date::text,w.time_zone,i.template_id
		FROM wedding_invitations i JOIN weddings w ON w.id=i.wedding_id
		WHERE i.preview_slug=$1 AND i.preview_expires_at>now()
		AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=w.id
			AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))`, slug),
		&found.Wedding, &found.Name, &found.Date, &found.TimeZone, &found.Design)
	return found, err
}

// invitationPreviewPage answers the preview page with the saved draft.
func (a *workspaceHTTP) invitationPreviewPage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	found, err := findPreviewedInvitation(ctx, tx, r.PathValue("slug"))
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	page := guestPageDetails{Name: found.Name, Date: found.Date, TimeZone: found.TimeZone}
	var raw, options []byte
	var template string
	var version int
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT w.guest_page_heading,w.guest_page_welcome,w.guest_page_theme,
		i.content,i.template_id,i.template_version,i.template_options
		FROM weddings w JOIN wedding_invitations i ON i.wedding_id=w.id WHERE w.id=$1`, found.Wedding),
		&page.Design.Heading, &page.Design.Welcome, &page.Design.Theme, &raw, &template, &version, &options)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	functions, err := queryWorkspace(ctx, tx, func(row *sql.Rows, id *string) error { return row.Scan(id) },
		`SELECT id FROM wedding_functions WHERE wedding_id=$1 AND NOT family_only`, found.Wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	invitation := &publicInvitation{Content: decodeInvitationContent(raw), Template: storedDesign(template, version, options)}
	if err := invitation.loadEvents(ctx, tx, found.Wedding, functions); err != nil {
		workspaceFailure(w, err)
		return
	}
	showInvitationPhoto(&page.Design, invitation, true)
	if page.Agency, err = a.guestBrand(ctx, tx, found.Wedding); err != nil {
		workspaceFailure(w, err)
		return
	}
	invitation.Content.Contacts = []invitationContact{}
	// Counted like shared invitations: a total only, organizers included.
	counted, cancel := context.WithTimeout(ctx, time.Second)
	_ = a.store.countFunnelStep(counted, "preview_view", "")
	cancel()
	httpx.Reply(w, http.StatusOK, struct {
		guestPageDetails
		Invitation *publicInvitation `json:"invitation"`
	}{page, invitation})
}

// previewPage serves the app with the preview's link card in the page head.
func (a *workspaceHTTP) previewPage(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	found, err := previewedInvitation{}, errWorkspaceNotFound
	if shareSlugPattern.MatchString(slug) {
		found, err = findPreviewedInvitation(r.Context(), a.store.db, slug)
	}
	switch {
	case errors.Is(err, errWorkspaceNotFound):
		a.writeLinkPage(w, http.StatusNotFound, "Invitation preview", "This preview link has ended. Ask whoever sent it for a new one.", nil)
	case err != nil:
		a.writeLinkPage(w, http.StatusServiceUnavailable, "Invitation preview", "This preview can't be opened right now. Try again in a minute.", nil)
	default:
		a.writeLinkPage(w, http.StatusOK, found.Name+" · Invitation preview", "Have a look before it goes to guests, and reply with any changes.",
			append([]string{`<meta property="og:type" content="website" />`,
				`<meta property="og:url" content="` + html.EscapeString(a.previewURL(slug)) + `" />`}, a.designCardTags(found.Design)...))
	}
}
