package workspace

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
	"github.com/jackc/pgx/v5/pgconn"
)

var rsvpToken = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

type rsvpLink struct {
	ID        string     `json:"id"`
	Label     string     `json:"label"`
	ExpiresAt time.Time  `json:"expiresAt"`
	RevokedAt *time.Time `json:"revokedAt"`
	SentAt    *time.Time `json:"sentAt"`
	Revision  int        `json:"revision"`
}

type rsvpInvitation struct {
	ID              string     `json:"id"`
	Guest           string     `json:"guest"`
	Function        string     `json:"function"`
	StartsAt        time.Time  `json:"startsAt"`
	Status          string     `json:"status"`
	Revision        int        `json:"revision"`
	LinkID          string     `json:"linkId,omitempty"`
	FunctionID      string     `json:"functionId,omitempty"`
	GuestID         string     `json:"guestId,omitempty"`
	Venue           string     `json:"venue,omitempty"`
	ReplySource     string     `json:"replySource,omitempty"`
	RepliedAt       *time.Time `json:"repliedAt,omitempty"`
	HiddenFromGuest bool       `json:"hiddenFromGuest,omitempty"`
}

type rsvpReply struct {
	Status   string `json:"status"`
	Revision int    `json:"revision"`
}

func (r rsvpReply) valid(organizer bool) bool {
	return r.Revision > 0 && (r.Status == "attending" || r.Status == "declined" || (organizer && r.Status == "pending"))
}

func newRSVPToken() string {
	var secret [32]byte
	rand.Read(secret[:])
	return base64.RawURLEncoding.EncodeToString(secret[:])
}

func (a *workspaceHTTP) rsvpOrganizer(w http.ResponseWriter, r *http.Request, actor string) bool {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return false
	}
	if err := a.store.requireOrganizer(r.Context(), wedding, actor); err != nil {
		workspaceFailure(w, err)
		return false
	}
	return true
}

// rsvpAddress finds a link by the address in $1: its own, or a further one made
// to send the same link again. The table is always wedding_rsvp_links l. The list
// of ids lets both indexes be used; the rest is checked again on a row being locked,
// so an address can't outlive a link replaced at the same moment.
const rsvpAddress = `l.id IN (SELECT id FROM wedding_rsvp_links WHERE token_hash=$1
	UNION ALL SELECT link_id FROM wedding_rsvp_link_addresses WHERE token_hash=$1)
	AND (l.token_hash=$1 OR EXISTS (SELECT 1 FROM wedding_rsvp_link_addresses a
	WHERE a.token_hash=$1 AND a.wedding_id=l.wedding_id AND a.link_id=l.id AND a.link_hash=l.token_hash))`

const rsvpInvitationDetails = `JOIN wedding_guests g ON g.wedding_id=i.wedding_id AND g.id=i.guest_id
	JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id`

const rsvpFunctionVisible = `(NOT f.family_only OR i.allow_family_only)`

func (a *workspaceHTTP) organizerRSVP(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	links, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, link *rsvpLink) error {
		return row.Scan(&link.ID, &link.Label, &link.ExpiresAt, &link.RevokedAt, &link.SentAt, &link.Revision)
	}, `SELECT id,label,expires_at,revoked_at,sent_at,revision FROM wedding_rsvp_links
		WHERE wedding_id=$1 AND `+planningOrganizer+` ORDER BY label,id`, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	invitations, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, i *rsvpInvitation) error {
		return row.Scan(&i.ID, &i.Guest, &i.Function, &i.StartsAt, &i.Status, &i.Revision,
			&i.LinkID, &i.FunctionID, &i.GuestID, &i.ReplySource, &i.RepliedAt, &i.HiddenFromGuest)
	}, `SELECT i.id,g.name,f.name,f.starts_at,i.status,i.revision,i.link_id,i.function_id,i.guest_id,
		COALESCE(i.reply_source,''),i.replied_at,NOT `+rsvpFunctionVisible+` FROM wedding_rsvp_invitations i `+rsvpInvitationDetails+`
		WHERE i.wedding_id=$1 AND `+planningOrganizer+` ORDER BY f.starts_at,g.name,i.id`, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	travel, err := listRSVPTravel(ctx, a.store.db, wedding, actor, "")
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]any{"links": links, "invitations": invitations, "travel": travel})
}

func (a *workspaceHTTP) createRSVP(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	var input struct {
		Invitations []struct {
			GuestID, FunctionID string
			IncludeFamilyOnly   bool
		}
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if len(input.Invitations) == 0 || len(input.Invitations) > 1000 {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Select at least one guest for a function. Each link supports up to 1,000 guest and function pairs.")
		return
	}
	guests, functions := make([]string, 0, len(input.Invitations)), make([]string, 0, len(input.Invitations))
	explicit := make([]bool, 0, len(input.Invitations))
	seen := make(map[string]bool, len(input.Invitations))
	for _, invitation := range input.Invitations {
		pair := strings.ToLower(invitation.GuestID + invitation.FunctionID)
		if !workspaceUUID.MatchString(invitation.GuestID) || !workspaceUUID.MatchString(invitation.FunctionID) || seen[pair] {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		seen[pair] = true
		guests = append(guests, invitation.GuestID)
		functions = append(functions, invitation.FunctionID)
		explicit = append(explicit, invitation.IncludeFamilyOnly)
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	token := newRSVPToken()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var linkID string
	var savedCount int
	err = scanWorkspace(tx.QueryRowContext(ctx, `
		WITH selected AS (
			SELECT g.id AS guest_id,f.id AS function_id,g.name,g.household,(f.family_only AND pairs.explicit) AS allow_family_only
			FROM unnest($3::text[],$4::text[],$6::boolean[]) AS pairs(guest_id,function_id,explicit)
			JOIN wedding_guests g ON g.wedding_id=$1 AND g.id=pairs.guest_id::uuid
			JOIN wedding_functions f ON f.wedding_id=$1 AND f.id=pairs.function_id::uuid
			WHERE NOT f.family_only OR pairs.explicit
		), link AS (
			INSERT INTO wedding_rsvp_links(wedding_id,label,token_hash,expires_at)
			SELECT $1,COALESCE(NULLIF(min(household),''),min(name)),$5,`+rsvpAccessEnd+` FROM selected
			HAVING count(*)=cardinality($3::text[]) AND (count(DISTINCT guest_id)=1 OR
				(count(DISTINCT lower(btrim(household)))=1 AND bool_and(btrim(household)<>'')))
				AND `+planningOrganizer+`
			RETURNING id,wedding_id
		), invitations AS (
			INSERT INTO wedding_rsvp_invitations AS existing(wedding_id,link_id,guest_id,function_id,allow_family_only)
			SELECT link.wedding_id,link.id,selected.guest_id,selected.function_id,selected.allow_family_only FROM link CROSS JOIN selected WHERE true
			ON CONFLICT (wedding_id,guest_id,function_id) DO UPDATE
			SET link_id=EXCLUDED.link_id,allow_family_only=true,revision=existing.revision+1
			WHERE EXCLUDED.allow_family_only AND NOT existing.allow_family_only
			RETURNING id
		)
		SELECT id,(SELECT count(*) FROM invitations) FROM link`, wedding, actor, guests, functions, inviteHash(token), explicit), &linkID, &savedCount)
	var dbError *pgconn.PgError
	switch {
	case errors.Is(err, errWorkspaceNotFound):
		httpx.Fail(w, http.StatusUnprocessableEntity, "Choose guests from one household and explicitly include any family-only functions.")
	case (errors.As(err, &dbError) && dbError.Code == "23505") || (err == nil && savedCount != len(guests)):
		httpx.Fail(w, http.StatusConflict, "A selected guest already has an invitation for a selected function. Choose a different combination or manage the existing link.")
	case err != nil:
		workspaceFailure(w, err)
	default:
		if err := tx.Commit(); err != nil {
			workspaceFailure(w, err)
			return
		}
		a.sendRSVPLink(w, http.StatusCreated, linkID, token)
	}
}

func (a *workspaceHTTP) sendRSVPLink(w http.ResponseWriter, status int, id, token string) {
	httpx.Reply(w, status, map[string]string{"id": id, "url": a.origin + "/rsvp#" + token})
}

const rsvpAccessEnd = `GREATEST(now()+interval '30 days', (SELECT (wedding_date+3)::timestamp AT TIME ZONE time_zone FROM weddings WHERE id=$1))`

func (a *workspaceHTTP) changeRSVPLink(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	id := r.PathValue("id")
	if !workspaceUUID.MatchString(id) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		Action   string
		Revision int
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if input.Revision < 1 || !slices.Contains([]string{"revoke", "replace", "sent", "unsent", "resend"}, input.Action) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	wedding := r.PathValue("wedding")
	var updated string
	if input.Action == "sent" || input.Action == "unsent" {
		err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `
			UPDATE wedding_rsvp_links SET revision=revision+1,sent_at=CASE WHEN $5 THEN now() END
			WHERE wedding_id=$1 AND id=$3 AND revision=$4 AND revoked_at IS NULL AND `+planningOrganizer+` RETURNING id`,
			wedding, actor, id, input.Revision, input.Action == "sent"), &updated)
		if errors.Is(err, errWorkspaceNotFound) {
			err = errWorkspaceConflict
		}
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	token := newRSVPToken()
	if input.Action == "resend" {
		// Another address for the same link. The one already shared keeps working.
		err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `
			INSERT INTO wedding_rsvp_link_addresses(token_hash,wedding_id,link_id,link_hash)
			SELECT $5,wedding_id,id,token_hash FROM wedding_rsvp_links
			WHERE wedding_id=$1 AND id=$3 AND revision=$4 AND revoked_at IS NULL AND expires_at>now() AND `+planningOrganizer+`
			RETURNING link_id`, wedding, actor, id, input.Revision, inviteHash(token)), &updated)
		if errors.Is(err, errWorkspaceNotFound) {
			err = errWorkspaceConflict
		}
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		a.sendRSVPLink(w, http.StatusOK, updated, token)
		return
	}
	err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `
		UPDATE wedding_rsvp_links SET revision=revision+1,
			revoked_at=CASE WHEN $5 THEN now() ELSE NULL END,
			sent_at=CASE WHEN $5 THEN sent_at END,
			token_hash=CASE WHEN $5 THEN token_hash ELSE $6 END,
			expires_at=CASE WHEN $5 THEN expires_at ELSE `+rsvpAccessEnd+` END
		WHERE wedding_id=$1 AND id=$3 AND revision=$4 AND `+planningOrganizer+` RETURNING id`,
		wedding, actor, id, input.Revision, input.Action == "revoke", inviteHash(token)), &updated)
	if errors.Is(err, errWorkspaceNotFound) {
		err = errWorkspaceConflict
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if input.Action == "revoke" {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	a.sendRSVPLink(w, http.StatusOK, updated, token)
}

func (a *workspaceHTTP) organizerRSVPReply(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	id := r.PathValue("id")
	if !workspaceUUID.MatchString(id) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input rsvpReply
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !input.valid(true) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var updated string
	err = lockRSVPGuests(ctx, tx, wedding, []string{id})
	if err == nil {
		err = scanWorkspace(tx.QueryRowContext(ctx, `
		UPDATE wedding_rsvp_invitations SET status=$4, revision=revision+1, reply_source='organizer', replied_at=now()
		WHERE wedding_id=$1 AND id=$3 AND revision=$5 AND `+planningOrganizer+` RETURNING id`,
			wedding, actor, id, input.Status, input.Revision), &updated)
	}
	if errors.Is(err, errWorkspaceNotFound) {
		err = errWorkspaceConflict
	}
	if err == nil {
		err = applyRSVPReplies(ctx, tx, wedding, []string{id})
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *workspaceHTTP) guestRSVP(w http.ResponseWriter, r *http.Request) {
	if !a.matchesHost(r) || r.Header.Get("Origin") != a.origin {
		httpx.Fail(w, http.StatusForbidden, "Open the RSVP link from the wedding planner address.")
		return
	}
	var input struct {
		Token   string
		ID      string
		Reply   *rsvpReply
		Replies []guestRSVPUpdate
		Travel  *guestTravelReply
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !rsvpToken.MatchString(input.Token) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx, hash := r.Context(), inviteHash(input.Token)
	if input.Reply != nil {
		if err := a.store.saveGuestRSVP(ctx, hash, []guestRSVPUpdate{{ID: input.ID, rsvpReply: *input.Reply}}); err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, rsvpReply{Status: input.Reply.Status, Revision: input.Reply.Revision + 1})
		return
	}
	if input.Replies != nil {
		if err := a.store.saveGuestRSVP(ctx, hash, input.Replies); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if input.Travel != nil {
		if err := a.store.saveRSVPTravel(ctx, hash, *input.Travel); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	tx, err := a.store.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var page guestPageDetails
	err = scanGuestPage(tx.QueryRowContext(ctx, `SELECT `+guestPageColumns+`
		FROM weddings w JOIN wedding_rsvp_links l ON l.wedding_id=w.id
		WHERE `+rsvpAddress+` AND l.revoked_at IS NULL AND l.expires_at>now()
		AND w.plan='family'
		AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=l.wedding_id
			AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))`, hash), &page)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	var wedding, link string
	err = scanWorkspace(tx.QueryRowContext(ctx, "SELECT l.wedding_id,l.id FROM wedding_rsvp_links l WHERE "+rsvpAddress, hash), &wedding, &link)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	invitations, err := queryWorkspace(ctx, tx, func(row *sql.Rows, i *rsvpInvitation) error {
		return row.Scan(&i.ID, &i.GuestID, &i.Guest, &i.FunctionID, &i.Function, &i.StartsAt, &i.Venue, &i.Status, &i.Revision)
	}, `SELECT i.id,g.id,g.name,f.id,f.name,f.starts_at,`+guestVenue+`,i.status,i.revision
		FROM wedding_rsvp_invitations i `+rsvpInvitationDetails+` `+guestPlaceJoin+`
		WHERE i.wedding_id=$1 AND i.link_id=$2 AND `+rsvpFunctionVisible+` ORDER BY g.name,f.starts_at,i.id`, wedding, link)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if len(invitations) == 0 {
		httpx.Fail(w, http.StatusNotFound, "This RSVP link has expired or is unavailable. Ask the organizer for a new link.")
		return
	}
	travel, err := listRSVPTravel(ctx, tx, wedding, "", link)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	stays, err := listGuestStays(ctx, tx, wedding, link)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	functionIDs := make([]string, 0, len(invitations))
	for _, row := range invitations {
		if !slices.Contains(functionIDs, row.FunctionID) {
			functionIDs = append(functionIDs, row.FunctionID)
		}
	}
	invitation, err := loadPublicInvitation(ctx, tx, wedding, functionIDs)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	showInvitationPhoto(&page.Design, invitation, true)
	if page.Agency, err = a.guestBrand(ctx, tx, wedding); err != nil {
		workspaceFailure(w, err)
		return
	}
	couplePage, coupleWish, err := coupleOnRSVP(ctx, tx, wedding, link)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, struct {
		guestPageDetails
		Invitations []rsvpInvitation   `json:"invitations"`
		Travel      []guestTravelReply `json:"travel"`
		Stays       []guestStay        `json:"stays"`
		Invitation  *publicInvitation  `json:"invitation,omitempty"`
		CouplePage  bool               `json:"couplePage,omitempty"`
		CoupleWish  *coupleWishAsk     `json:"coupleWish,omitempty"`
	}{page, invitations, travel, stays, invitation, couplePage, coupleWish})
}

type guestRSVPUpdate struct {
	ID string `json:"id"`
	rsvpReply
}

func (s *workspaceStore) withRSVPLink(ctx context.Context, hash []byte, work func(*sql.Tx, string, string) error) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var wedding, link string
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT l.wedding_id,l.id FROM wedding_rsvp_links l
		WHERE `+rsvpAddress+` AND l.revoked_at IS NULL AND l.expires_at>now()
		AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=l.wedding_id
			AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))
		AND EXISTS (SELECT 1 FROM weddings pw WHERE pw.id=l.wedding_id AND pw.plan='family')
		FOR UPDATE OF l`, hash), &wedding, &link)
	if err != nil {
		return err
	}
	if err := work(tx, wedding, link); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *workspaceStore) saveGuestRSVP(ctx context.Context, hash []byte, replies []guestRSVPUpdate) error {
	if len(replies) == 0 || len(replies) > 1000 {
		return errWorkspaceInput
	}
	seen, ids := make(map[string]bool, len(replies)), make([]string, 0, len(replies))
	for _, reply := range replies {
		id := strings.ToLower(reply.ID)
		if !workspaceUUID.MatchString(id) || !reply.valid(false) || seen[id] {
			return errWorkspaceInput
		}
		seen[id] = true
		ids = append(ids, id)
	}
	payload, err := json.Marshal(replies)
	if err != nil {
		return err
	}
	return s.withRSVPLink(ctx, hash, func(tx *sql.Tx, wedding, link string) error {
		if err := lockRSVPGuests(ctx, tx, wedding, ids); err != nil {
			return err
		}
		result, err := tx.ExecContext(ctx, `UPDATE wedding_rsvp_invitations i
			SET status=r.status, revision=i.revision+1, reply_source='guest', replied_at=now()
			FROM jsonb_to_recordset($3::jsonb) AS r(id uuid,status text,revision integer), wedding_functions f
			WHERE i.wedding_id=$1 AND i.link_id=$2 AND i.id=r.id AND i.revision=r.revision
			AND f.wedding_id=i.wedding_id AND f.id=i.function_id AND `+rsvpFunctionVisible, wedding, link, payload)
		if err != nil {
			return err
		}
		if err := checkRSVPRows(result, int64(len(replies))); err != nil {
			return err
		}
		if err := applyRSVPReplies(ctx, tx, wedding, ids); err != nil {
			return err
		}
		// A reply shows the household has the link, even if nobody marked it as sent.
		_, err = tx.ExecContext(ctx, "UPDATE wedding_rsvp_links SET sent_at=now() WHERE wedding_id=$1 AND id=$2 AND sent_at IS NULL", wedding, link)
		return err
	})
}

// lockRSVPGuests takes the guests these invitations are for, in one order, so replies
// arriving together through two links are applied one after the other.
func lockRSVPGuests(ctx context.Context, tx *sql.Tx, wedding string, invitations []string) error {
	_, err := tx.ExecContext(ctx, `SELECT id FROM wedding_guests WHERE wedding_id=$1 AND id IN (
		SELECT guest_id FROM wedding_rsvp_invitations WHERE wedding_id=$1 AND id=ANY($2::text[]::uuid[])) ORDER BY id FOR NO KEY UPDATE`, wedding, invitations)
	return err
}

// applyRSVPReplies carries replies into the guest list, which the headcounts and the
// agency dashboard read: attending any function confirms the guest, and declining all
// of them declines. In between, the list keeps what it has. The latest answer wins,
// and an organizer can still change the guest afterwards.
func applyRSVPReplies(ctx context.Context, tx *sql.Tx, wedding string, invitations []string) error {
	_, err := tx.ExecContext(ctx, `UPDATE wedding_guests g SET wedding_rsvp=r.answer,revision=g.revision+1 FROM (
			SELECT i.guest_id,CASE WHEN bool_or(i.status='attending') THEN 'Confirmed' WHEN bool_and(i.status='declined') THEN 'Declined' END AS answer
			FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
			WHERE i.wedding_id=$1 AND `+rsvpFunctionVisible+` AND i.guest_id IN (
				SELECT guest_id FROM wedding_rsvp_invitations WHERE wedding_id=$1 AND id=ANY($2::text[]::uuid[]))
			GROUP BY i.guest_id
		) r WHERE g.wedding_id=$1 AND g.id=r.guest_id AND r.answer IS NOT NULL AND g.wedding_rsvp<>r.answer`, wedding, invitations)
	return err
}

func checkRSVPRows(result sql.Result, expected int64) error {
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count != expected {
		return errWorkspaceConflict
	}
	return nil
}

// guestStay is a room shown on a household's RSVP page: the hotel, its
// address and map, the room's dates, the room number, and who from the
// household stays there. Only confirmed rooms in hotels the organizers show
// to guests appear, and never the names of guests from other households
// sharing the room. A room's dates run from its first guest's arrival to its
// last guest's departure, with the hotel's dates for guests without them.
type guestStay struct {
	Hotel    string   `json:"hotel"`
	Address  string   `json:"address"`
	MapURL   string   `json:"mapUrl"`
	CheckIn  string   `json:"checkIn"`
	CheckOut string   `json:"checkOut"`
	Number   string   `json:"number"`
	Guests   []string `json:"guests"`
}

func listGuestStays(ctx context.Context, tx *sql.Tx, wedding, link string) ([]guestStay, error) {
	type row struct {
		room, guest string
		stay        guestStay
	}
	rows, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, item *row) error {
		return rows.Scan(&item.room, &item.stay.Hotel, &item.stay.Address, &item.stay.MapURL, &item.stay.CheckIn,
			&item.stay.CheckOut, &item.stay.Number, &item.guest)
		// The dates are this household's own: others may use the room before or after them.
	}, `SELECT r.id, COALESCE(p.name, h.name), COALESCE(p.address, ''), COALESCE(p.map_url, ''),
			COALESCE((SELECT min(COALESCE(o.arrival_date, r.check_in, h.check_in)) FROM wedding_room_guests ro
				JOIN wedding_guests o ON o.wedding_id = ro.wedding_id AND o.id = ro.guest_id WHERE ro.wedding_id = r.wedding_id AND ro.room_id = r.id
				AND ro.guest_id IN (SELECT i.guest_id FROM wedding_rsvp_invitations i WHERE i.wedding_id = $1 AND i.link_id = $2))::text, ''),
			COALESCE((SELECT max(COALESCE(o.departure_date, r.check_out, h.check_out)) FROM wedding_room_guests ro
				JOIN wedding_guests o ON o.wedding_id = ro.wedding_id AND o.id = ro.guest_id WHERE ro.wedding_id = r.wedding_id AND ro.room_id = r.id
				AND ro.guest_id IN (SELECT i.guest_id FROM wedding_rsvp_invitations i WHERE i.wedding_id = $1 AND i.link_id = $2))::text, ''),
			r.number, g.name
		FROM wedding_room_guests rg
		JOIN wedding_rooms r ON r.wedding_id = rg.wedding_id AND r.id = rg.room_id
		JOIN wedding_hotels h ON h.wedding_id = r.wedding_id AND h.id = r.hotel_id
		LEFT JOIN wedding_places p ON p.wedding_id = h.wedding_id AND p.id = h.place_id
		JOIN wedding_guests g ON g.wedding_id = rg.wedding_id AND g.id = rg.guest_id
		WHERE rg.wedding_id = $1 AND r.status = 'confirmed' AND h.show_guests
		AND rg.guest_id IN (SELECT i.guest_id FROM wedding_rsvp_invitations i WHERE i.wedding_id = $1 AND i.link_id = $2)
		ORDER BY h.position, r.number, r.id, g.name`, wedding, link)
	if err != nil {
		return nil, err
	}
	stays := []guestStay{}
	index := make(map[string]int)
	for _, item := range rows {
		at, ok := index[item.room]
		if !ok {
			at = len(stays)
			index[item.room] = at
			stays = append(stays, item.stay)
		}
		stays[at].Guests = append(stays[at].Guests, item.guest)
	}
	return stays, nil
}
