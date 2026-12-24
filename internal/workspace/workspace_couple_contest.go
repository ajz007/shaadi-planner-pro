package workspace

import (
	"context"
	"database/sql"
	"net/http"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// The contest between the bride's side and the groom's side on the couple
// page. A household joins one side and earns points once for each thing it
// does. A side's score is its average per household, so the bigger family has
// no head start.

const (
	coupleJoinPoints  = 10
	coupleReplyPoints = 20
	coupleWishPoints  = 15
)

type coupleTeam struct {
	Families int `json:"families"`
	Points   int `json:"points"`
}

func (t *coupleTeam) count(families, replied, wished int) {
	t.Families = families
	if families > 0 {
		t.Points = (families*coupleJoinPoints + replied*coupleReplyPoints + wished*coupleWishPoints + families/2) / families
	}
}

type coupleScore struct {
	Bride coupleTeam `json:"bride"`
	Groom coupleTeam `json:"groom"`
}

// coupleContest is the score with one household's own part in it. Side is
// empty until it joins; Suggested is its side in the guest list, if they agree.
type coupleContest struct {
	coupleScore
	Side      string `json:"side,omitempty"`
	Suggested string `json:"suggested,omitempty"`
	Replied   bool   `json:"replied"`
	Wished    bool   `json:"wished"`
}

// coupleReplied says whether link l has answered for anyone, coming or not.
const coupleReplied = `EXISTS (SELECT 1 FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
	WHERE i.wedding_id=l.wedding_id AND i.link_id=l.id AND i.status<>'pending' AND ` + rsvpFunctionVisible + `)`

// coupleWished says whether link l has a wish the organizers haven't hidden.
const coupleWished = `EXISTS (SELECT 1 FROM wedding_couple_wishes cw WHERE cw.wedding_id=l.wedding_id AND cw.link_id=l.id AND cw.status<>'hidden')`

func loadCoupleScore(ctx context.Context, db workspaceQueryer, wedding string) (score coupleScore, err error) {
	var bride, brideReplied, brideWished, groom, groomReplied, groomWished int
	err = db.QueryRowContext(ctx, `SELECT count(*) FILTER (WHERE side='bride'),count(*) FILTER (WHERE side='bride' AND replied),count(*) FILTER (WHERE side='bride' AND wished),
			count(*) FILTER (WHERE side='groom'),count(*) FILTER (WHERE side='groom' AND replied),count(*) FILTER (WHERE side='groom' AND wished)
		FROM (SELECT s.side,`+coupleReplied+` AS replied,`+coupleWished+` AS wished FROM wedding_couple_sides s
			JOIN wedding_rsvp_links l ON l.wedding_id=s.wedding_id AND l.id=s.link_id
			WHERE s.wedding_id=$1 AND l.revoked_at IS NULL) joined`, wedding).Scan(
		&bride, &brideReplied, &brideWished, &groom, &groomReplied, &groomWished)
	score.Bride.count(bride, brideReplied, brideWished)
	score.Groom.count(groom, groomReplied, groomWished)
	return score, err
}

func loadCoupleContest(ctx context.Context, db workspaceQueryer, wedding, link string) (*coupleContest, error) {
	score, err := loadCoupleScore(ctx, db, wedding)
	if err != nil {
		return nil, err
	}
	contest := &coupleContest{coupleScore: score}
	err = scanWorkspace(db.QueryRowContext(ctx, `SELECT COALESCE((SELECT side FROM wedding_couple_sides WHERE wedding_id=l.wedding_id AND link_id=l.id),''),
			COALESCE((SELECT CASE WHEN bool_and(g.side='Bride') THEN 'bride' WHEN bool_and(g.side='Groom') THEN 'groom' END
				FROM wedding_guests g WHERE g.wedding_id=l.wedding_id AND g.side<>''
				AND g.id IN (SELECT guest_id FROM wedding_rsvp_invitations WHERE wedding_id=l.wedding_id AND link_id=l.id)),''),`+coupleReplied+`,`+coupleWished+`
		FROM wedding_rsvp_links l WHERE l.wedding_id=$1 AND l.id=$2`, wedding, link), &contest.Side, &contest.Suggested, &contest.Replied, &contest.Wished)
	if err != nil {
		return nil, err
	}
	return contest, nil
}

// guestCoupleSide puts a guest's household on a side, or moves it to the other
// one, until the wedding day is over.
func (a *workspaceHTTP) guestCoupleSide(w http.ResponseWriter, r *http.Request) {
	if !a.matchesHost(r) || r.Header.Get("Origin") != a.origin {
		httpx.Fail(w, http.StatusForbidden, "Open the couple’s page from your invitation link.")
		return
	}
	var input struct{ Token, Side string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !rsvpToken.MatchString(input.Token) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if input.Side != "bride" && input.Side != "groom" {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	ctx := r.Context()
	var contest *coupleContest
	err := a.store.withRSVPLink(ctx, inviteHash(input.Token), func(tx *sql.Tx, wedding, link string) error {
		var joined string
		err := scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO wedding_couple_sides (wedding_id,link_id,side)
			SELECT w.id,$2,$3 FROM weddings w JOIN wedding_couple_pages c ON c.wedding_id=w.id AND c.enabled AND c.content->>'contest'='true'
			WHERE w.id=$1 AND w.wedding_date>=(now() AT TIME ZONE w.time_zone)::date
			AND EXISTS (SELECT 1 FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
				WHERE i.wedding_id=w.id AND i.link_id=$2 AND `+rsvpFunctionVisible+`)
			ON CONFLICT (wedding_id,link_id) DO UPDATE SET side=EXCLUDED.side RETURNING side`, wedding, link, input.Side), &joined)
		if err == nil {
			contest, err = loadCoupleContest(ctx, tx, wedding, link)
		}
		return err
	})
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, contest)
}
