package workspace

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// Households ask for songs on the couple page and vote for each other's until
// the wedding day is over. Organizers hide or check songs as they do wishes.

const (
	// maxCoupleSongs is how many songs one household can ask for, hidden ones included.
	maxCoupleSongs = 3
	// coupleSongList is how many songs guests are sent, the ones with the most votes first.
	coupleSongList = 200
)

var errCoupleSongLimit = errors.New("household has asked for every song it can")

type coupleSong struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Title string `json:"title"`
	// Votes counts households; Voted is this household's own.
	Votes int  `json:"votes"`
	Voted bool `json:"voted,omitempty"`
	// Mine is a song this household asked for, which it can remove.
	Mine    bool `json:"mine,omitempty"`
	Waiting bool `json:"waiting,omitempty"`
}

const coupleSongVotes = `(SELECT count(*) FROM wedding_couple_song_votes v WHERE v.song_id=s.id)`

func loadCoupleSongs(ctx context.Context, db workspaceRowsQueryer, wedding, link string) ([]coupleSong, error) {
	return queryWorkspace(ctx, db, func(row *sql.Rows, song *coupleSong) error {
		return row.Scan(&song.ID, &song.Name, &song.Title, &song.Votes, &song.Voted, &song.Mine, &song.Waiting)
	}, `SELECT s.id,s.name,s.title,`+coupleSongVotes+` AS votes,
			EXISTS (SELECT 1 FROM wedding_couple_song_votes v WHERE v.song_id=s.id AND v.link_id=$2),s.link_id=$2,s.status='waiting'
		FROM wedding_couple_songs s WHERE s.wedding_id=$1 AND (s.status='shown' OR s.status='waiting' AND s.link_id=$2)
		ORDER BY s.status='waiting',votes DESC,s.created_at,s.id LIMIT $3`, wedding, link, coupleSongList)
}

// coupleSongAction runs one guest's change to the songs and answers with the
// list and the score as they are after it.
func (a *workspaceHTTP) coupleSongAction(w http.ResponseWriter, r *http.Request, token string, act func(tx *sql.Tx, wedding, link string, page couplePage) error) {
	ctx := r.Context()
	var result struct {
		Songs   []coupleSong   `json:"songs"`
		Contest *coupleContest `json:"contest,omitempty"`
	}
	err := a.coupleGuestAction(w, r, token, func(tx *sql.Tx, wedding, link string, page couplePage) error {
		if !page.Songs {
			return errWorkspaceNotFound
		}
		err := act(tx, wedding, link, page)
		if err == nil {
			result.Songs, err = loadCoupleSongs(ctx, tx, wedding, link)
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

// coupleSongsOpen refuses songs and votes once the wedding day is over.
func coupleSongsOpen(ctx context.Context, tx *sql.Tx, wedding string) error {
	var open bool
	return scanWorkspace(tx.QueryRowContext(ctx, `SELECT true FROM weddings WHERE id=$1
		AND wedding_date>=(now() AT TIME ZONE time_zone)::date`, wedding), &open)
}

// voteCoupleSong counts link's vote for a song it can see. A song hidden or
// removed meanwhile is missing from the list sent back.
func voteCoupleSong(ctx context.Context, tx *sql.Tx, wedding, link, song string) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO wedding_couple_song_votes (song_id,link_id)
		SELECT id,$2 FROM wedding_couple_songs WHERE wedding_id=$1 AND id=$3 AND (status='shown' OR status='waiting' AND link_id=$2)
		ON CONFLICT DO NOTHING`, wedding, link, song)
	return err
}

// guestCoupleSong asks for a song, which is also the household's vote for it.
// Asking for one already on the list only votes for that one.
func (a *workspaceHTTP) guestCoupleSong(w http.ResponseWriter, r *http.Request) {
	var input struct{ Token, Name, Title string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !cleanText(&input.Name, 40, false) || !cleanText(&input.Title, 60, false) || input.Name == "" || input.Title == "" {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	input.Title = strings.Join(strings.Fields(input.Title), " ")
	ctx := r.Context()
	a.coupleSongAction(w, r, input.Token, func(tx *sql.Tx, wedding, link string, page couplePage) error {
		if err := coupleSongsOpen(ctx, tx, wedding); err != nil {
			return err
		}
		var song string
		err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT id FROM wedding_couple_songs WHERE wedding_id=$1 AND lower(title)=lower($3)
			AND (status='shown' OR status='waiting' AND link_id=$2) ORDER BY created_at,id LIMIT 1`, wedding, link, input.Title), &song)
		if errors.Is(err, errWorkspaceNotFound) {
			status := "shown"
			if page.CheckWishes {
				status = "waiting"
			}
			err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO wedding_couple_songs (wedding_id,link_id,name,title,status)
				SELECT $1,$2,$3,$4,$5 WHERE (SELECT count(*) FROM wedding_couple_songs WHERE wedding_id=$1 AND link_id=$2)<$6 RETURNING id`,
				wedding, link, input.Name, input.Title, status, maxCoupleSongs), &song)
			if errors.Is(err, errWorkspaceNotFound) {
				return errCoupleSongLimit
			}
		}
		if err != nil {
			return err
		}
		return voteCoupleSong(ctx, tx, wedding, link, song)
	})
}

func (a *workspaceHTTP) guestCoupleSongVote(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Token, ID string
		On        bool
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !workspaceUUID.MatchString(input.ID) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	ctx := r.Context()
	a.coupleSongAction(w, r, input.Token, func(tx *sql.Tx, wedding, link string, _ couplePage) error {
		if err := coupleSongsOpen(ctx, tx, wedding); err != nil {
			return err
		}
		if input.On {
			return voteCoupleSong(ctx, tx, wedding, link, input.ID)
		}
		_, err := tx.ExecContext(ctx, `DELETE FROM wedding_couple_song_votes WHERE link_id=$2
			AND song_id=(SELECT id FROM wedding_couple_songs WHERE wedding_id=$1 AND id=$3)`, wedding, link, input.ID)
		return err
	})
}

func (a *workspaceHTTP) guestRemoveCoupleSong(w http.ResponseWriter, r *http.Request) {
	var input struct{ Token, ID string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !workspaceUUID.MatchString(input.ID) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	a.coupleSongAction(w, r, input.Token, func(tx *sql.Tx, wedding, link string, _ couplePage) error {
		// As with wishes, hidden songs stay for the organizers and one already gone is no error.
		_, err := tx.ExecContext(r.Context(), "DELETE FROM wedding_couple_songs WHERE wedding_id=$1 AND link_id=$2 AND id=$3 AND status<>'hidden'", wedding, link, input.ID)
		return err
	})
}

// organizerSong is a song as the organizers see it, with the household that asked for it.
type organizerSong struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Title     string `json:"title"`
	Household string `json:"household"`
	Status    string `json:"status"`
	Votes     int    `json:"votes"`
}

func (a *workspaceHTTP) coupleSongs(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	// The ones waiting for an answer come first.
	songs, err := queryWorkspace(r.Context(), a.store.db, func(row *sql.Rows, song *organizerSong) error {
		return row.Scan(&song.ID, &song.Name, &song.Title, &song.Household, &song.Status, &song.Votes)
	}, `SELECT s.id,s.name,s.title,l.label,s.status,`+coupleSongVotes+` AS votes FROM wedding_couple_songs s
		JOIN wedding_rsvp_links l ON l.wedding_id=s.wedding_id AND l.id=s.link_id
		WHERE s.wedding_id=$1 AND EXISTS (SELECT 1 FROM wedding_memberships m
			WHERE m.wedding_id=$1 AND m.account_id=$2 AND m.role IN ('owner', 'co-organizer'))
		ORDER BY s.status<>'waiting',s.status='hidden',votes DESC,s.created_at,s.id`, r.PathValue("wedding"), actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, songs)
}
