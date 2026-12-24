package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// Wishes are short notes guests leave on the couple page. Every household can
// write a few and react to the others with an emoji. Organizers can hide any
// of them, or have each one wait until they have read it.

const (
	// maxCoupleWishes is how many wishes one household can have, hidden ones included.
	maxCoupleWishes = 10
	// coupleWall is how many of the newest wishes guests are sent.
	coupleWall = 200
)

// coupleEmojis are the reactions in web/src/couple/model.ts.
var coupleEmojis = []string{"❤️", "😂", "👏", "🔥"}

var (
	errCoupleWishLimit = errors.New("household has written every wish it can")
	blankLines         = regexp.MustCompile(`\n\s*\n\s*`)
)

type coupleWish struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Message string `json:"message"`
	Side    string `json:"side,omitempty"`
	// Mine is a wish of the household that is looking, which it can remove.
	Mine    bool `json:"mine,omitempty"`
	Waiting bool `json:"waiting,omitempty"`
	// Reactions counts households by emoji; Reacted is this household's own.
	Reactions json.RawMessage `json:"reactions"`
	Reacted   json.RawMessage `json:"reacted"`
}

func loadCoupleWishes(ctx context.Context, db workspaceRowsQueryer, wedding, link string) ([]coupleWish, error) {
	return queryWorkspace(ctx, db, func(row *sql.Rows, wish *coupleWish) error {
		var reactions, reacted []byte
		err := row.Scan(&wish.ID, &wish.Name, &wish.Message, &wish.Side, &wish.Mine, &wish.Waiting, &reactions, &reacted)
		wish.Reactions, wish.Reacted = reactions, reacted
		return err
	}, `SELECT w.id,w.name,w.message,COALESCE(s.side,''),w.link_id=$2,w.status='waiting',
			COALESCE((SELECT jsonb_object_agg(emoji,families) FROM (SELECT emoji,count(*) AS families
				FROM wedding_couple_reactions WHERE wish_id=w.id GROUP BY emoji) counted),'{}')::text,
			COALESCE((SELECT jsonb_agg(emoji) FROM wedding_couple_reactions WHERE wish_id=w.id AND link_id=$2),'[]')::text
		FROM wedding_couple_wishes w LEFT JOIN wedding_couple_sides s ON s.wedding_id=w.wedding_id AND s.link_id=w.link_id
		WHERE w.wedding_id=$1 AND (w.status='shown' OR w.status='waiting' AND w.link_id=$2)
		ORDER BY w.created_at DESC,w.id LIMIT $3`, wedding, link, coupleWall)
}

// coupleGuestAction runs one guest's change to the couple page, and answers
// with what went wrong if it returns an error. The household's link is locked
// meanwhile, so its limits hold for requests arriving together.
func (a *workspaceHTTP) coupleGuestAction(w http.ResponseWriter, r *http.Request, token string, act func(tx *sql.Tx, wedding, link string, page couplePage) error) error {
	if !a.matchesHost(r) || r.Header.Get("Origin") != a.origin {
		httpx.Fail(w, http.StatusForbidden, "Open the couple’s page from your invitation link.")
		return errWorkspaceNotFound
	}
	if !rsvpToken.MatchString(token) {
		workspaceFailure(w, errWorkspaceNotFound)
		return errWorkspaceNotFound
	}
	ctx := r.Context()
	err := a.store.withRSVPLink(ctx, inviteHash(token), func(tx *sql.Tx, wedding, link string) error {
		var raw []byte
		var page couplePage
		err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT c.content FROM wedding_couple_pages c WHERE c.wedding_id=$1 AND c.enabled
			AND EXISTS (SELECT 1 FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
				WHERE i.wedding_id=c.wedding_id AND i.link_id=$2 AND `+rsvpFunctionVisible+`)`, wedding, link), &raw)
		if err == nil {
			err = json.Unmarshal(raw, &page)
		}
		if err == nil {
			err = act(tx, wedding, link, page)
		}
		return err
	})
	if errors.Is(err, errCoupleWishLimit) {
		httpx.Fail(w, http.StatusConflict, "Your family has written 10 wishes, which is all the wall can take from one family.")
	} else if errors.Is(err, errCoupleSongLimit) {
		httpx.Fail(w, http.StatusConflict, "Your family has asked for 3 songs, which is all the DJ can take from one family. You can still vote.")
	} else if err != nil {
		workspaceFailure(w, err)
	}
	return err
}

// coupleWallAction runs one guest's change to the wishes and answers with the
// wall and the score as they are after it.
func (a *workspaceHTTP) coupleWallAction(w http.ResponseWriter, r *http.Request, token string, act func(tx *sql.Tx, wedding, link string, page couplePage) error) {
	ctx := r.Context()
	var result struct {
		Wishes  []coupleWish   `json:"wishes"`
		Contest *coupleContest `json:"contest,omitempty"`
	}
	err := a.coupleGuestAction(w, r, token, func(tx *sql.Tx, wedding, link string, page couplePage) error {
		if !page.Wishes {
			return errWorkspaceNotFound
		}
		err := act(tx, wedding, link, page)
		if err == nil {
			result.Wishes, err = loadCoupleWishes(ctx, tx, wedding, link)
		}
		if err == nil && page.Contest {
			result.Contest, err = loadCoupleContest(ctx, tx, wedding, link)
		}
		return err
	})
	if err == nil {
		httpx.Reply(w, http.StatusOK, result)
	}
}

func (a *workspaceHTTP) guestCoupleWish(w http.ResponseWriter, r *http.Request) {
	var input struct{ Token, Name, Message string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !cleanText(&input.Name, 40, false) || !cleanText(&input.Message, 300, true) || input.Name == "" || input.Message == "" {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	input.Message = blankLines.ReplaceAllString(input.Message, "\n\n")
	a.coupleWallAction(w, r, input.Token, func(tx *sql.Tx, wedding, link string, page couplePage) error {
		status := "shown"
		if page.CheckWishes {
			status = "waiting"
		}
		result, err := tx.ExecContext(r.Context(), `INSERT INTO wedding_couple_wishes (wedding_id,link_id,name,message,status)
			SELECT $1,$2,$3,$4,$5 WHERE (SELECT count(*) FROM wedding_couple_wishes WHERE wedding_id=$1 AND link_id=$2)<$6`,
			wedding, link, input.Name, input.Message, status, maxCoupleWishes)
		if err != nil {
			return err
		}
		if count, err := result.RowsAffected(); err != nil || count == 0 {
			return errors.Join(err, errCoupleWishLimit)
		}
		return nil
	})
}

func (a *workspaceHTTP) guestRemoveCoupleWish(w http.ResponseWriter, r *http.Request) {
	var input struct{ Token, ID string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !workspaceUUID.MatchString(input.ID) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	a.coupleWallAction(w, r, input.Token, func(tx *sql.Tx, wedding, link string, _ couplePage) error {
		// Hidden wishes stay for the organizers. One already gone is no error, so a repeated press is safe.
		_, err := tx.ExecContext(r.Context(), "DELETE FROM wedding_couple_wishes WHERE wedding_id=$1 AND link_id=$2 AND id=$3 AND status<>'hidden'", wedding, link, input.ID)
		return err
	})
}

func (a *workspaceHTTP) guestCoupleReaction(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Token, ID, Emoji string
		On               bool
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !workspaceUUID.MatchString(input.ID) || !slices.Contains(coupleEmojis, input.Emoji) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	a.coupleWallAction(w, r, input.Token, func(tx *sql.Tx, wedding, link string, _ couplePage) error {
		query := `INSERT INTO wedding_couple_reactions (wish_id,link_id,emoji)
			SELECT id,$2,$4 FROM wedding_couple_wishes WHERE wedding_id=$1 AND id=$3 AND status='shown' ON CONFLICT DO NOTHING`
		if !input.On {
			query = `DELETE FROM wedding_couple_reactions WHERE link_id=$2 AND emoji=$4
				AND wish_id=(SELECT id FROM wedding_couple_wishes WHERE wedding_id=$1 AND id=$3)`
		}
		// A wish hidden or removed meanwhile is missing from the wall sent back.
		_, err := tx.ExecContext(r.Context(), query, wedding, link, input.ID, input.Emoji)
		return err
	})
}

// organizerWish is a wish as the organizers see it, with the household it came from.
type organizerWish struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Message   string    `json:"message"`
	Household string    `json:"household"`
	Status    string    `json:"status"`
	CreatedAt time.Time `json:"createdAt"`
}

func (a *workspaceHTTP) coupleWishes(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	// The ones waiting for an answer come first.
	wishes, err := queryWorkspace(r.Context(), a.store.db, func(row *sql.Rows, wish *organizerWish) error {
		return row.Scan(&wish.ID, &wish.Name, &wish.Message, &wish.Household, &wish.Status, &wish.CreatedAt)
	}, `SELECT w.id,w.name,w.message,l.label,w.status,w.created_at FROM wedding_couple_wishes w
		JOIN wedding_rsvp_links l ON l.wedding_id=w.wedding_id AND l.id=w.link_id
		WHERE w.wedding_id=$1 AND EXISTS (SELECT 1 FROM wedding_memberships m
			WHERE m.wedding_id=$1 AND m.account_id=$2 AND m.role IN ('owner', 'co-organizer'))
		ORDER BY w.status<>'waiting',w.created_at DESC,w.id`, r.PathValue("wedding"), actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, wishes)
}

// moderateCouple shows or hides one row of table, which is the wishes or the songs.
func (a *workspaceHTTP) moderateCouple(table string) workspaceRequest {
	return func(w http.ResponseWriter, r *http.Request, actor string) {
		if !a.rsvpOrganizer(w, r, actor) {
			return
		}
		var input struct{ Status string }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		id := r.PathValue("id")
		if !workspaceUUID.MatchString(id) || input.Status != "shown" && input.Status != "hidden" {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		var updated string
		err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `UPDATE `+table+` SET status=$4
			WHERE wedding_id=$1 AND id=$3 AND `+planningOrganizer+` RETURNING id`, r.PathValue("wedding"), actor, id, input.Status), &updated)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
