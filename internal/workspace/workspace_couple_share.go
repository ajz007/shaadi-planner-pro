package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"html"
	"net/http"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
	"github.com/jackc/pgx/v5/pgconn"
)

// The couple page's public link, /c/{slug}, opens for anyone. It shows what
// the couple wrote and the two sides' score. Wishes were written for the
// invited families, so they stay out of it, and picking a side, wishing and
// replying still need a household's own link.

type coupleShare struct {
	URL     string `json:"url,omitempty"`
	Enabled bool   `json:"enabled"`
}

func (a *workspaceHTTP) coupleShareURL(slug string) string {
	if slug == "" {
		return ""
	}
	return a.origin + "/c/" + slug
}

// names are the couple's, in the order the page has them.
func (p *couplePage) names(between string) string {
	if p.BrideFirst {
		return p.Bride.Name + between + p.Groom.Name
	}
	return p.Groom.Name + between + p.Bride.Name
}

// saveCoupleShare turns the public link on, making it the first time, or off,
// or replaces it with a new one so the old one stops working.
func (a *workspaceHTTP) saveCoupleShare(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	var input struct{ Enabled, Renew bool }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	var raw []byte
	var page couplePage
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, "SELECT content FROM wedding_couple_pages WHERE wedding_id=$1 AND "+planningOrganizer, wedding, actor), &raw)
	if err == nil {
		err = json.Unmarshal(raw, &page)
	}
	var share coupleShare
	var slug sql.NullString
	for attempt := 0; err == nil; attempt++ {
		err = scanWorkspace(a.store.db.QueryRowContext(ctx, `UPDATE wedding_couple_pages SET share_enabled=$3,
			share_slug=CASE WHEN $4 OR $3 AND share_slug IS NULL THEN $5 ELSE share_slug END
			WHERE wedding_id=$1 AND `+planningOrganizer+` RETURNING share_slug,share_enabled`,
			wedding, actor, input.Enabled, input.Renew, newShareSlug(page.names(" "))), &slug, &share.Enabled)
		var dbError *pgconn.PgError
		if err == nil {
			break
		}
		if attempt < 2 && errors.As(err, &dbError) && dbError.Code == "23505" {
			err = nil
		}
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	share.URL = a.coupleShareURL(slug.String)
	httpx.Reply(w, http.StatusOK, share)
}

type sharedCouplePage struct {
	wedding  string
	Date     string       `json:"date"`
	TimeZone string       `json:"timeZone"`
	Page     couplePage   `json:"page"`
	Score    *coupleScore `json:"score,omitempty"`
	Agency   *agencyBrand `json:"agency,omitempty"`
}

// findSharedCouplePage finds the page behind a working public link: the link
// and the page are on, and the wedding's access hasn't ended.
func findSharedCouplePage(ctx context.Context, db workspaceQueryer, slug string) (shared sharedCouplePage, err error) {
	if !shareSlugPattern.MatchString(slug) {
		return shared, errWorkspaceNotFound
	}
	var raw []byte
	err = scanWorkspace(db.QueryRowContext(ctx, `SELECT w.id,w.wedding_date::text,w.time_zone,c.content
		FROM wedding_couple_pages c JOIN weddings w ON w.id=c.wedding_id
		WHERE c.share_slug=$1 AND c.share_enabled AND c.enabled AND w.plan='family'
		AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=w.id
			AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))`, slug), &shared.wedding, &shared.Date, &shared.TimeZone, &raw)
	if err == nil {
		err = json.Unmarshal(raw, &shared.Page)
	}
	// Settings that aren't for visitors: the page doesn't show them, so its data doesn't have them either.
	// The quiz has the right answers in it, and only invited families can play.
	shared.Page.CheckWishes, shared.Page.Quiz = false, nil
	// Songs are asked for by guests, with their names on them.
	shared.Page.Songs = false
	// Functions are only for the families invited to them.
	shared.Page.Functions, shared.Page.Wear = false, nil
	if !shared.Page.Contest {
		shared.Page.Forfeit = ""
	}
	return shared, err
}

// sharedCouplePath is the public link's path when it works, for the public
// invitation to lead to. It is empty otherwise.
func sharedCouplePath(ctx context.Context, db workspaceQueryer, wedding string) (path string, err error) {
	err = db.QueryRowContext(ctx, `SELECT COALESCE((SELECT '/c/'||c.share_slug FROM wedding_couple_pages c JOIN weddings w ON w.id=c.wedding_id
		WHERE c.wedding_id=$1 AND c.share_enabled AND c.enabled AND w.plan='family'),'')`, wedding).Scan(&path)
	return path, err
}

// publicCouplePage answers the public link's page.
func (a *workspaceHTTP) publicCouplePage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	ctx := r.Context()
	shared, err := findSharedCouplePage(ctx, a.store.db, r.PathValue("slug"))
	if err == nil && shared.Page.Contest {
		var score coupleScore
		score, err = loadCoupleScore(ctx, a.store.db, shared.wedding)
		shared.Score = &score
	}
	if err == nil {
		shared.Agency, err = a.guestBrand(ctx, a.store.db, shared.wedding)
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, shared)
}

// coupleSharePage serves the app with the couple's names and a preview card in
// the page head, because WhatsApp reads those without running scripts.
func (a *workspaceHTTP) coupleSharePage(w http.ResponseWriter, r *http.Request) {
	slug := r.PathValue("slug")
	shared, err := findSharedCouplePage(r.Context(), a.store.db, slug)
	status := http.StatusOK
	title, description := "The couple’s page", "This link is unavailable. Ask the couple for a new one."
	var tags []string
	switch {
	case errors.Is(err, errWorkspaceNotFound):
		status = http.StatusNotFound
	case err != nil:
		status = http.StatusServiceUnavailable
		description = "This page can’t be opened right now. Try again in a minute."
	default:
		title = shared.Page.names(" weds ")
		description = "Meet the couple. Horn OK please!"
		if date, err := time.Parse(time.DateOnly, shared.Date); err == nil {
			description = date.Format("Monday, 2 January 2006") + " · " + description
		}
		tags = append(tags, `<meta property="og:type" content="website" />`,
			`<meta property="og:url" content="`+html.EscapeString(a.coupleShareURL(slug))+`" />`)
		tags = append(tags, a.designCardTags(coupleCard)...)
	}
	a.writeLinkPage(w, status, title, description, tags)
}
