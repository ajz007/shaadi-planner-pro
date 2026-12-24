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
	// For each quiz answer, right or wrong.
	coupleAnswerPoints = 5
	coupleShoesPoints  = 10
	// For voting for a song, once.
	coupleVotePoints = 5
)

type coupleTeam struct {
	Families int `json:"families"`
	Points   int `json:"points"`
}

// share sets the average of what the side's families have earned together.
func (t *coupleTeam) share(families, earned int) {
	t.Families = families
	if families > 0 {
		t.Points = (earned + families/2) / families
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
	Answered  int    `json:"answered"`
	Found     bool   `json:"found"`
	Voted     bool   `json:"voted"`
}

// coupleReplied says whether link l has answered for anyone, coming or not. A
// first answer after the wedding day doesn't count. replied_at is the latest
// answer's time, so an invitation answered more than once, which its revision
// shows, keeps counting when it is changed late.
const coupleReplied = `EXISTS (SELECT 1 FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
	WHERE i.wedding_id=l.wedding_id AND i.link_id=l.id AND i.status<>'pending' AND ` + rsvpFunctionVisible + `
	AND (i.revision>2 OR (i.replied_at<` + coupleScoreEnd + `) IS NOT FALSE))`

// coupleScoreEnd is the end of the wedding day, when link l's score is final.
const coupleScoreEnd = `(SELECT (cd.wedding_date+1)::timestamp AT TIME ZONE cd.time_zone FROM weddings cd WHERE cd.id=l.wedding_id)`

// coupleInTime leaves out what was added after the score was final.
const coupleInTime = `created_at<` + coupleScoreEnd

// coupleWished says whether link l has a wish the organizers haven't hidden.
const coupleWished = `EXISTS (SELECT 1 FROM wedding_couple_wishes cw WHERE cw.wedding_id=l.wedding_id AND cw.link_id=l.id AND cw.status<>'hidden' AND cw.` + coupleInTime + `)`

// coupleAnswered counts the questions now in the quiz that link l has answered.
const coupleAnswered = `(SELECT count(*) FROM wedding_couple_answers ca WHERE ca.wedding_id=l.wedding_id AND ca.link_id=l.id AND ca.` + coupleInTime + `
	AND ca.question_id::text IN (SELECT q->>'id' FROM wedding_couple_pages cp, jsonb_array_elements(cp.content->'quiz') q WHERE cp.wedding_id=l.wedding_id))`

// coupleFound says whether link l found the groom's shoes, while that game is on.
const coupleFound = `EXISTS (SELECT 1 FROM wedding_couple_finds cf JOIN wedding_couple_pages cp ON cp.wedding_id=cf.wedding_id AND cp.content->>'shoes'='true'
	WHERE cf.wedding_id=l.wedding_id AND cf.link_id=l.id AND cf.` + coupleInTime + `)`

// coupleVoted says whether link l has voted for a song that isn't hidden, while songs are on.
const coupleVoted = `EXISTS (SELECT 1 FROM wedding_couple_song_votes cv JOIN wedding_couple_songs cs ON cs.id=cv.song_id AND cs.status<>'hidden'
	JOIN wedding_couple_pages cp ON cp.wedding_id=cs.wedding_id AND cp.content->>'songs'='true'
	WHERE cs.wedding_id=l.wedding_id AND cv.link_id=l.id AND cv.` + coupleInTime + `)`

func loadCoupleScore(ctx context.Context, db workspaceQueryer, wedding string) (score coupleScore, err error) {
	var bride, brideEarned, groom, groomEarned int
	err = db.QueryRowContext(ctx, `SELECT count(*) FILTER (WHERE side='bride'),COALESCE(sum(earned) FILTER (WHERE side='bride'),0),
			count(*) FILTER (WHERE side='groom'),COALESCE(sum(earned) FILTER (WHERE side='groom'),0)
		FROM (SELECT s.side,$2::int+CASE WHEN `+coupleReplied+` THEN $3::int ELSE 0 END+CASE WHEN `+coupleWished+` THEN $4::int ELSE 0 END+$5::int*`+coupleAnswered+`+CASE WHEN `+coupleFound+` THEN $6::int ELSE 0 END+CASE WHEN `+coupleVoted+` THEN $7::int ELSE 0 END AS earned
			FROM wedding_couple_sides s JOIN wedding_rsvp_links l ON l.wedding_id=s.wedding_id AND l.id=s.link_id
			WHERE s.wedding_id=$1 AND l.revoked_at IS NULL) joined`,
		wedding, coupleJoinPoints, coupleReplyPoints, coupleWishPoints, coupleAnswerPoints, coupleShoesPoints, coupleVotePoints).Scan(&bride, &brideEarned, &groom, &groomEarned)
	score.Bride.share(bride, brideEarned)
	score.Groom.share(groom, groomEarned)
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
				AND g.id IN (SELECT guest_id FROM wedding_rsvp_invitations WHERE wedding_id=l.wedding_id AND link_id=l.id)),''),`+coupleReplied+`,`+coupleWished+`,`+coupleAnswered+`,`+coupleFound+`,`+coupleVoted+`
		FROM wedding_rsvp_links l WHERE l.wedding_id=$1 AND l.id=$2`, wedding, link), &contest.Side, &contest.Suggested, &contest.Replied, &contest.Wished, &contest.Answered, &contest.Found, &contest.Voted)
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

// guestCoupleShoes saves that a guest's household found the groom's shoes. The
// game is played in the browser, so the server takes its word for it.
func (a *workspaceHTTP) guestCoupleShoes(w http.ResponseWriter, r *http.Request) {
	var input struct{ Token string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	ctx := r.Context()
	var contest *coupleContest
	err := a.coupleGuestAction(w, r, input.Token, func(tx *sql.Tx, wedding, link string, page couplePage) error {
		if !page.Shoes || !page.Contest {
			return errWorkspaceNotFound
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO wedding_couple_finds (wedding_id,link_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", wedding, link)
		if err == nil {
			contest, err = loadCoupleContest(ctx, tx, wedding, link)
		}
		return err
	})
	if err == nil {
		httpx.Reply(w, http.StatusOK, contest)
	}
}
