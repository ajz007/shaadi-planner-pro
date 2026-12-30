package workspace

import (
	"context"
	"database/sql"
	"net/http"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

type guestTravelReply struct {
	GuestID     string `json:"guestId"`
	Guest       string `json:"guest,omitempty"`
	ArrivalDate string `json:"arrivalDate"`
	ArrivalTime string `json:"arrivalTime"`
	// Changes only when sent, so a guest page opened before this field
	// existed never clears a departure date saved from a newer one.
	DepartureDate *string `json:"departureDate,omitempty"`
	// The station, airport or stop, sent and kept in the same way.
	ArrivalPlace *string    `json:"arrivalPlace,omitempty"`
	Pickup       string     `json:"pickup"`
	Stay         string     `json:"stay"`
	Revision     int        `json:"revision"`
	UpdatedAt    *time.Time `json:"updatedAt,omitempty"`
	// For organizers: this version of the reply was copied into the guest.
	Applied bool `json:"applied,omitempty"`
}

func listRSVPTravel(ctx context.Context, db workspaceRowsQueryer, wedding, actor, link string) ([]guestTravelReply, error) {
	query := `SELECT g.id,g.name,COALESCE(t.arrival_date::text,''),COALESCE(to_char(t.arrival_time,'HH24:MI'),''),
		COALESCE(t.departure_date::text,''),COALESCE(t.pickup,''),COALESCE(t.stay,''),COALESCE(t.revision,0),t.updated_at,
		COALESCE(t.applied_revision = t.revision, false) AND $3,COALESCE(t.arrival_place,'')
		FROM wedding_guests g LEFT JOIN wedding_guest_travel_replies t ON t.wedding_id=g.wedding_id AND t.guest_id=g.id
		WHERE g.wedding_id=$1 AND `
	filter, actorOrLink := "t.guest_id IS NOT NULL AND "+planningOrganizer, actor
	if link != "" {
		filter, actorOrLink = `EXISTS (SELECT 1 FROM wedding_rsvp_invitations i
			JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
			WHERE i.wedding_id=g.wedding_id AND i.guest_id=g.id AND i.link_id=$2 AND `+rsvpFunctionVisible+`)`, link
	}
	return queryWorkspace(ctx, db, func(row *sql.Rows, reply *guestTravelReply) error {
		var departure, place string
		if err := row.Scan(&reply.GuestID, &reply.Guest, &reply.ArrivalDate, &reply.ArrivalTime, &departure,
			&reply.Pickup, &reply.Stay, &reply.Revision, &reply.UpdatedAt, &reply.Applied, &place); err != nil {
			return err
		}
		reply.DepartureDate, reply.ArrivalPlace = &departure, &place
		return nil
	}, query+filter+" ORDER BY g.name,g.id", wedding, actorOrLink, link == "")
}

func (s *workspaceStore) saveRSVPTravel(ctx context.Context, hash []byte, reply guestTravelReply) error {
	if !workspaceUUID.MatchString(reply.GuestID) || reply.Revision < 0 {
		return errWorkspaceInput
	}
	for _, value := range []string{reply.Pickup, reply.Stay} {
		if value != "" && value != "yes" && value != "no" {
			return errWorkspaceInput
		}
	}
	if reply.ArrivalDate != "" {
		if _, err := time.Parse(time.DateOnly, reply.ArrivalDate); err != nil {
			return errWorkspaceInput
		}
	}
	if reply.ArrivalTime != "" {
		if _, err := time.Parse("15:04", reply.ArrivalTime); err != nil || reply.ArrivalDate == "" {
			return errWorkspaceInput
		}
	}
	var departure any
	if reply.DepartureDate != nil {
		if *reply.DepartureDate != "" {
			if _, err := time.Parse(time.DateOnly, *reply.DepartureDate); err != nil {
				return errWorkspaceInput
			}
			// Dates as YYYY-MM-DD compare in order.
			if reply.ArrivalDate != "" && *reply.DepartureDate < reply.ArrivalDate {
				return errWorkspaceInput
			}
		}
		departure = *reply.DepartureDate
	}
	var place any
	if reply.ArrivalPlace != nil {
		value := strings.TrimSpace(*reply.ArrivalPlace)
		if !validArrivalPlace(value) {
			return errWorkspaceInput
		}
		place = value
	}
	return s.withRSVPLink(ctx, hash, func(tx *sql.Tx, wedding, link string) error {
		const invited = `EXISTS (SELECT 1 FROM wedding_rsvp_invitations i
			JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
			WHERE i.wedding_id=$1 AND i.link_id=$2 AND i.guest_id=$3 AND ` + rsvpFunctionVisible + `)`
		if reply.Revision == 0 {
			result, err := tx.ExecContext(ctx, `INSERT INTO wedding_guest_travel_replies(wedding_id,guest_id,arrival_date,arrival_time,pickup,stay,departure_date,arrival_place)
				SELECT $1,$3,NULLIF($4,'')::date,NULLIF($5,'')::time,$6,$7,NULLIF($8::text,'')::date,COALESCE($9::text,'') WHERE `+invited+`
				ON CONFLICT (wedding_id,guest_id) DO NOTHING`, wedding, link, reply.GuestID, reply.ArrivalDate, reply.ArrivalTime, reply.Pickup, reply.Stay, departure, place)
			if err != nil {
				return err
			}
			return checkRSVPRows(result, 1)
		}
		// An older page that doesn't send departure keeps the saved one, unless
		// the new arrival is after it: then it is cleared rather than refused.
		result, err := tx.ExecContext(ctx, `UPDATE wedding_guest_travel_replies SET arrival_date=NULLIF($4,'')::date,arrival_time=NULLIF($5,'')::time,
			pickup=$6,stay=$7,
			departure_date=CASE WHEN $9::text IS NOT NULL THEN NULLIF($9::text,'')::date
				WHEN departure_date < NULLIF($4,'')::date THEN NULL ELSE departure_date END,
			arrival_place=COALESCE($10::text,arrival_place),
			revision=revision+1,updated_at=now() WHERE wedding_id=$1 AND guest_id=$3 AND revision=$8 AND `+invited,
			wedding, link, reply.GuestID, reply.ArrivalDate, reply.ArrivalTime, reply.Pickup, reply.Stay, reply.Revision, departure, place)
		if err != nil {
			return err
		}
		return checkRSVPRows(result, 1)
	})
}

// applyRSVPTravel copies a guest's reviewed arrival plans into their record:
// dates and time, arrival place, and pickup and accommodation answers as Yes or No. Answers
// the guest left blank keep what the organizer already has.
func (a *workspaceHTTP) applyRSVPTravel(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, guest := r.PathValue("wedding"), r.PathValue("guest")
	if !workspaceUUID.MatchString(wedding) || !workspaceUUID.MatchString(guest) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		Revision int `json:"revision"`
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	var fits bool
	err = scanWorkspace(tx.QueryRowContext(ctx, `
		SELECT COALESCE(t.departure_date, g.departure_date) IS NULL OR COALESCE(t.arrival_date, g.arrival_date) IS NULL
			OR COALESCE(t.departure_date, g.departure_date) >= COALESCE(t.arrival_date, g.arrival_date)
		FROM wedding_guest_travel_replies t JOIN wedding_guests g ON g.wedding_id = t.wedding_id AND g.id = t.guest_id
		WHERE t.wedding_id = $1 AND t.guest_id = $2 AND t.revision = $3 FOR UPDATE OF t, g`, wedding, guest, input.Revision), &fits)
	if err == errWorkspaceNotFound {
		// Gone, or the guest changed the reply since the page loaded.
		err = errWorkspaceConflict
	}
	if err == nil && !fits {
		httpx.Fail(w, http.StatusUnprocessableEntity, "The guest's departure would be before their arrival. Update the dates in the Guest List.")
		return
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE wedding_guests g SET
			arrival_date = COALESCE(t.arrival_date, g.arrival_date),
			-- A new arrival date comes with its own time, or none if the guest gave none.
			arrival_time = CASE WHEN t.arrival_date IS NULL THEN g.arrival_time ELSE t.arrival_time END,
			arrival_place = COALESCE(NULLIF(t.arrival_place, ''), g.arrival_place),
			departure_date = COALESCE(t.departure_date, g.departure_date),
			transport_required = CASE t.pickup WHEN 'yes' THEN 'Yes' WHEN 'no' THEN 'No' ELSE g.transport_required END,
			stay_required = CASE t.stay WHEN 'yes' THEN 'Yes' WHEN 'no' THEN 'No' ELSE g.stay_required END,
			revision = g.revision + 1
		FROM wedding_guest_travel_replies t
		WHERE t.wedding_id = g.wedding_id AND t.guest_id = g.id AND g.wedding_id = $1 AND g.id = $2`, wedding, guest); err != nil {
		workspaceFailure(w, err)
		return
	}
	if _, err := tx.ExecContext(ctx, `UPDATE wedding_guest_travel_replies SET applied_revision = revision
		WHERE wedding_id = $1 AND guest_id = $2`, wedding, guest); err != nil {
		workspaceFailure(w, err)
		return
	}
	if err := tx.Commit(); err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]bool{"applied": true})
}
