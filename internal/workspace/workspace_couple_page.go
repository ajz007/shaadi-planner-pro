package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// The couple page is a playful page about the couple, painted like the back of
// a truck. Guests open it from their household's RSVP link, so it needs no
// address of its own and stops working when that link does.

const (
	maxCoupleFacts = 6
	maxCoupleWear  = 100
)

// coupleLooks are the drawn characters in web/src/couple/art.tsx.
var coupleLooks = []string{"bun", "long", "beard", "short", "turban"}

// coupleFact is one line of the biodata: what the parents wrote, crossed out,
// and the honest version. Said is optional.
type coupleFact struct {
	Label string `json:"label"`
	Said  string `json:"said"`
	Truth string `json:"truth"`
}

type couplePerson struct {
	Name  string       `json:"name"`
	City  string       `json:"city"`
	Look  string       `json:"look"`
	Skin  int          `json:"skin"`
	Facts []coupleFact `json:"facts"`
}

type couplePage struct {
	Bride      couplePerson `json:"bride"`
	Groom      couplePerson `json:"groom"`
	BrideFirst bool         `json:"brideFirst"`
	Headline   string       `json:"headline"`
	Welcome    string       `json:"welcome"`
	Place      string       `json:"place"`
	// Contest turns on the two sides; Forfeit is what the losing side does.
	Contest bool   `json:"contest"`
	Forfeit string `json:"forfeit"`
	// Wishes turns on the wall; CheckWishes holds each wish, and each song guests
	// ask for, until an organizer shows it.
	Wishes      bool `json:"wishes"`
	CheckWishes bool `json:"checkWishes"`
	// Songs turns on asking and voting for songs.
	Songs bool `json:"songs"`
	// Shoes turns on the game of finding the groom's shoes.
	Shoes bool `json:"shoes"`
	// Functions shows each household the functions it is invited to. Wear is what
	// to wear, by function; guests get only the lines of their own functions.
	Functions bool              `json:"functions"`
	Wear      map[string]string `json:"wear,omitempty"`
	// Quiz is empty for guests, who get their own view of it.
	Quiz []coupleQuestion `json:"quiz,omitempty"`
}

// clean tidies the page's text and reports whether it can be saved. Lines
// without the honest version are left out.
func (p *couplePage) clean() bool {
	ok := cleanText(&p.Headline, 80, false) && cleanText(&p.Welcome, 240, true) && cleanText(&p.Place, 80, false) && cleanText(&p.Forfeit, 120, false) && cleanCoupleQuiz(p.Quiz) && len(p.Wear) <= maxCoupleWear
	for id, line := range p.Wear {
		if !ok || !workspaceUUID.MatchString(id) || !cleanText(&line, 120, false) {
			return false
		}
		if p.Wear[id] = line; line == "" {
			delete(p.Wear, id)
		}
	}
	for _, person := range []*couplePerson{&p.Bride, &p.Groom} {
		ok = ok && cleanText(&person.Name, 30, false) && cleanText(&person.City, 60, false) &&
			slices.Contains(coupleLooks, person.Look) && person.Skin >= 1 && person.Skin <= 4 && len(person.Facts) <= maxCoupleFacts
		if !ok {
			return false
		}
		facts := []coupleFact{}
		for _, fact := range person.Facts {
			if !cleanText(&fact.Label, 30, false) || !cleanText(&fact.Said, 100, false) || !cleanText(&fact.Truth, 160, false) {
				return false
			}
			if fact.Truth != "" {
				facts = append(facts, fact)
			}
		}
		person.Facts = facts
	}
	return ok
}

func (a *workspaceHTTP) couplePageSettings(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	// Page is absent until the couple first saves it.
	var result struct {
		Page     *couplePage `json:"page,omitempty"`
		Enabled  bool        `json:"enabled"`
		Revision int         `json:"revision"`
		Score    coupleScore `json:"score"`
		Share    coupleShare `json:"share"`
	}
	var raw []byte
	var slug string
	err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `SELECT content,enabled,revision,COALESCE(share_slug,''),share_enabled FROM wedding_couple_pages
		WHERE wedding_id=$1 AND `+planningOrganizer, r.PathValue("wedding"), actor), &raw, &result.Enabled, &result.Revision, &slug, &result.Share.Enabled)
	result.Share.URL = a.coupleShareURL(slug)
	if err == nil {
		err = json.Unmarshal(raw, &result.Page)
	} else if errors.Is(err, errWorkspaceNotFound) {
		err = nil
	}
	if err == nil {
		result.Score, err = loadCoupleScore(r.Context(), a.store.db, r.PathValue("wedding"))
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, result)
}

func (a *workspaceHTTP) saveCouplePage(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	var input struct {
		Page     couplePage
		Enabled  bool
		Revision int
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if input.Revision < 0 || !input.Page.clean() {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	if input.Enabled && (input.Page.Bride.Name == "" || input.Page.Groom.Name == "") {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Add both names before showing the page to guests.")
		return
	}
	content, err := json.Marshal(input.Page)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	// Revision 0 is a page never saved before; two first saves at once, or a
	// save over a newer version, are refused.
	query := `INSERT INTO wedding_couple_pages (wedding_id,content,enabled) SELECT id,$3,$4 FROM weddings
		WHERE id=$1 AND $5=0 AND ` + planningOrganizer + ` ON CONFLICT (wedding_id) DO NOTHING RETURNING revision`
	if input.Revision > 0 {
		query = `UPDATE wedding_couple_pages SET content=$3,enabled=$4,revision=revision+1,updated_at=now()
			WHERE wedding_id=$1 AND revision=$5 AND ` + planningOrganizer + ` RETURNING revision`
	}
	var revision int
	err = scanWorkspace(a.store.db.QueryRowContext(r.Context(), query, r.PathValue("wedding"), actor, content, input.Enabled, input.Revision), &revision)
	if err != nil {
		workspaceFailure(w, runSheetConflict(err))
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]int{"revision": revision})
}

// coupleWishAsk is what a household's RSVP page needs to ask for a wish.
type coupleWishAsk struct {
	Bride string `json:"bride"`
	Groom string `json:"groom"`
	// BrideFirst is the order the couple page has them in.
	BrideFirst bool `json:"brideFirst"`
	// CheckWishes says that a wish waits until an organizer shows it.
	CheckWishes bool `json:"checkWishes"`
}

// coupleOnRSVP says whether a household's RSVP page should lead to the couple
// page, and whether to ask for a wish there: wishes are on and the household
// hasn't written one yet, not even one that is hidden.
func coupleOnRSVP(ctx context.Context, db workspaceQueryer, wedding, link string) (shown bool, ask *coupleWishAsk, err error) {
	var raw []byte
	var wished bool
	err = scanWorkspace(db.QueryRowContext(ctx, `SELECT content,EXISTS (SELECT 1 FROM wedding_couple_wishes WHERE wedding_id=$1 AND link_id=$2)
		FROM wedding_couple_pages WHERE wedding_id=$1 AND enabled`, wedding, link), &raw, &wished)
	if errors.Is(err, errWorkspaceNotFound) {
		return false, nil, nil
	}
	var page couplePage
	if err == nil {
		err = json.Unmarshal(raw, &page)
	}
	if err != nil {
		return false, nil, err
	}
	if page.Wishes && !wished {
		ask = &coupleWishAsk{page.Bride.Name, page.Groom.Name, page.BrideFirst, page.CheckWishes}
	}
	return true, ask, nil
}

// coupleFunction is a function as an invited household sees it on the couple page.
type coupleFunction struct {
	guestScheduleEvent
	Wear string `json:"wear"`
}

// loadCoupleFunctions lists the functions that link's household is invited to, as its RSVP page does.
func loadCoupleFunctions(ctx context.Context, db workspaceRowsQueryer, wedding, link string, wear map[string]string) ([]coupleFunction, error) {
	return queryWorkspace(ctx, db, func(row *sql.Rows, f *coupleFunction) error {
		err := row.Scan(&f.ID, &f.Name, &f.StartsAt, &f.Venue, &f.MapURL)
		f.Wear = wear[f.ID]
		return err
	}, `SELECT f.id,f.name,f.starts_at,`+guestVenue+`,COALESCE(p.map_url,'') FROM wedding_functions f `+guestPlaceJoin+`
		WHERE f.wedding_id=$1 AND EXISTS (SELECT 1 FROM wedding_rsvp_invitations i
			WHERE i.wedding_id=f.wedding_id AND i.function_id=f.id AND i.link_id=$2 AND `+rsvpFunctionVisible+`)
		ORDER BY f.starts_at,f.id`, wedding, link)
}

// guestCouplePage answers a guest with the address of a working RSVP link.
func (a *workspaceHTTP) guestCouplePage(w http.ResponseWriter, r *http.Request) {
	if !a.matchesHost(r) || r.Header.Get("Origin") != a.origin {
		httpx.Fail(w, http.StatusForbidden, "Open the couple’s page from your invitation link.")
		return
	}
	var input struct{ Token string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !rsvpToken.MatchString(input.Token) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var wedding, link string
	var raw []byte
	var result struct {
		Date      string           `json:"date"`
		TimeZone  string           `json:"timeZone"`
		Page      couplePage       `json:"page"`
		Contest   *coupleContest   `json:"contest,omitempty"`
		Wishes    []coupleWish     `json:"wishes,omitempty"`
		Songs     []coupleSong     `json:"songs,omitempty"`
		Quiz      []guestQuestion  `json:"quiz,omitempty"`
		Functions []coupleFunction `json:"functions,omitempty"`
		Agency    *agencyBrand     `json:"agency,omitempty"`
	}
	// The same rules as the household's RSVP page, which has to show at least one function.
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT w.id,l.id,w.wedding_date::text,w.time_zone,c.content
		FROM wedding_rsvp_links l JOIN weddings w ON w.id=l.wedding_id JOIN wedding_couple_pages c ON c.wedding_id=w.id AND c.enabled
		WHERE `+rsvpAddress+` AND l.revoked_at IS NULL AND l.expires_at>now() AND `+activeGuestWedding+`
		AND EXISTS (SELECT 1 FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
			WHERE i.wedding_id=l.wedding_id AND i.link_id=l.id AND `+rsvpFunctionVisible+`)`, inviteHash(input.Token)),
		&wedding, &link, &result.Date, &result.TimeZone, &raw)
	if err == nil {
		err = json.Unmarshal(raw, &result.Page)
	}
	if err == nil && result.Page.Contest {
		result.Contest, err = loadCoupleContest(ctx, tx, wedding, link)
	}
	if err == nil && result.Page.Wishes {
		result.Wishes, err = loadCoupleWishes(ctx, tx, wedding, link)
	}
	if err == nil && result.Page.Songs {
		result.Songs, err = loadCoupleSongs(ctx, tx, wedding, link)
	}
	if err == nil {
		result.Quiz, err = loadCoupleQuiz(ctx, tx, wedding, link, result.Page.Quiz)
		// The page's own copy has the right answers in it.
		result.Page.Quiz = nil
	}
	if err == nil && result.Page.Functions {
		result.Functions, err = loadCoupleFunctions(ctx, tx, wedding, link, result.Page.Wear)
	}
	// All lines together would name functions this household isn't invited to.
	result.Page.Wear = nil
	if err == nil {
		result.Agency, err = a.guestBrand(ctx, tx, wedding)
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, result)
}
