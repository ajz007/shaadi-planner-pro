package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

type liveGuest struct {
	ID                string `json:"id"`
	WorkbookID        string `json:"workbookId"`
	Name              string `json:"name"`
	Household         string `json:"household"`
	Side              string `json:"side"`
	RSVP              string `json:"rsvp"`
	ArrivalDate       string `json:"arrivalDate"`
	DepartureDate     string `json:"departureDate"`
	Phone             string `json:"phone"`
	ArrivalTime       string `json:"arrivalTime"`
	ArrivalMode       string `json:"arrivalMode"`
	ArrivalPlace      string `json:"arrivalPlace"`
	TransportRequired string `json:"transportRequired"`
	StayRequired      string `json:"stayRequired"`
	// Gender is "", "male" or "female"; Child means under 16. Both are
	// optional and only guide room sharing.
	Gender   string          `json:"gender"`
	Child    bool            `json:"child"`
	Revision int             `json:"revision"`
	Links    []guestPlanLink `json:"links,omitempty"`
	Labels   []string        `json:"labels,omitempty"`
}

type guestPlanLink struct {
	Section string `json:"section"`
	Label   string `json:"label"`
	Detail  string `json:"detail"`
}

const guestColumns = `g.id, g.workbook_id, g.name, g.household, g.side, g.wedding_rsvp,
	COALESCE(g.arrival_date::text, ''), COALESCE(g.departure_date::text, ''), g.phone, COALESCE(to_char(g.arrival_time, 'HH24:MI'), ''),
	g.arrival_mode, g.arrival_place, g.transport_required, g.stay_required, g.gender, g.child, g.revision,
	COALESCE((SELECT jsonb_agg(l.name ORDER BY lower(l.name), l.name)
		FROM wedding_guest_label_assignments a JOIN wedding_guest_labels l ON l.wedding_id=a.wedding_id AND l.id=a.label_id
		WHERE a.wedding_id=g.wedding_id AND a.guest_id=g.id), '[]'::jsonb)`

func scanGuest(row *sql.Rows, guest *liveGuest) error {
	var labels []byte
	if err := row.Scan(&guest.ID, &guest.WorkbookID, &guest.Name, &guest.Household, &guest.Side, &guest.RSVP,
		&guest.ArrivalDate, &guest.DepartureDate, &guest.Phone, &guest.ArrivalTime, &guest.ArrivalMode, &guest.ArrivalPlace, &guest.TransportRequired, &guest.StayRequired, &guest.Gender, &guest.Child, &guest.Revision, &labels); err != nil {
		return err
	}
	return json.Unmarshal(labels, &guest.Labels)
}

func listLiveGuests(ctx context.Context, db workspaceRowsQueryer, wedding, actor string) ([]liveGuest, error) {
	return queryWorkspace(ctx, db, scanGuest, `SELECT `+guestColumns+`
		FROM wedding_guests g JOIN wedding_memberships m ON m.wedding_id = g.wedding_id
		WHERE g.wedding_id = $1 AND m.account_id = $2 AND m.role IN ('owner', 'co-organizer')
		ORDER BY g.name, g.workbook_id`, wedding, actor)
}

func (a *workspaceHTTP) guests(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if err := a.store.requireOrganizer(r.Context(), wedding, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	guests, err := listLiveGuests(r.Context(), a.store.db, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	links, err := a.guestPlanLinks(r.Context(), wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	for i := range guests {
		guests[i].Links = links[guests[i].WorkbookID]
	}
	httpx.Reply(w, http.StatusOK, guests)
}

func (a *workspaceHTTP) guestPlanLinks(ctx context.Context, wedding, actor string) (map[string][]guestPlanLink, error) {
	records, err := listLogistics(ctx, a.store.db, wedding, actor, "")
	if err != nil {
		return nil, err
	}
	links := make(map[string][]guestPlanLink)
	// Rooms in the room planner, and older-list rooms not brought into it:
	// a brought-in room shows once, from the planner.
	broughtIn, err := a.plannerRoomLinks(ctx, wedding, links)
	if err != nil {
		return nil, err
	}
	for _, record := range records {
		if record.Section == roomSection && broughtIn[record.ID] {
			continue
		}
		values := record.Values
		link := guestPlanLink{Section: record.Section}
		switch record.Section {
		case roomSection:
			link.Label = values[0] + " · Room " + values[1]
			link.Detail = strings.Trim(strings.Join([]string{values[10], values[11]}, " – "), " –")
		case followupSection:
			link.Label, link.Detail = values[7], strings.TrimSpace(values[4]+" "+values[5])
		}
		seen := make(map[string]bool)
		for _, id := range record.Guests {
			if !seen[id] {
				links[id] = append(links[id], link)
				seen[id] = true
			}
		}
	}
	pickups, err := listPickups(ctx, a.store.db, wedding, actor)
	if err != nil {
		return nil, err
	}
	for _, pickup := range pickups {
		if pickup.Status == "Cancelled" {
			continue
		}
		detail := strings.TrimSpace(pickup.Date + " " + pickup.Time)
		if pickup.NeedsReview {
			detail += " · Needs review"
		}
		link := guestPlanLink{Section: "Transportation", Label: pickup.PickupPoint + " → " + pickup.DropPoint, Detail: detail}
		for _, passenger := range pickup.Passengers {
			links[passenger.WorkbookID] = append(links[passenger.WorkbookID], link)
		}
	}
	return links, nil
}

func (guest *liveGuest) valid() bool {
	for _, field := range []*string{&guest.Name, &guest.Household, &guest.Side, &guest.RSVP, &guest.ArrivalDate,
		&guest.ArrivalTime, &guest.ArrivalMode, &guest.TransportRequired} {
		*field = strings.TrimSpace(*field)
		if utf8.RuneCountInString(*field) > 120 {
			return false
		}
	}
	if guest.Name == "" {
		return false
	}
	if guest.ArrivalDate != "" {
		if _, err := time.Parse(time.DateOnly, guest.ArrivalDate); err != nil {
			return false
		}
	}
	if guest.ArrivalTime != "" {
		if parsed, err := time.Parse("15:04", guest.ArrivalTime); err != nil || parsed.Format("15:04") != guest.ArrivalTime {
			return false
		}
	}
	return true
}

func (a *workspaceHTTP) saveGuest(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, id := r.PathValue("wedding"), r.PathValue("guest")
	if !workspaceUUID.MatchString(wedding) || (id != "" && !workspaceUUID.MatchString(id)) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		liveGuest
		StayRequired *string `json:"stayRequired"`
		// Gender and Child change only when sent, so a form or tab that
		// doesn't show them never clears what the room planner recorded.
		Gender *string `json:"gender"`
		Child  *bool   `json:"child"`
		// Changes only when sent, like gender: an older tab never clears it.
		DepartureDate *string `json:"departureDate"`
		Phone         *string `json:"phone"`
		ArrivalPlace  *string `json:"arrivalPlace"`
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	guest := input.liveGuest
	if input.StayRequired != nil {
		*input.StayRequired = strings.TrimSpace(*input.StayRequired)
		if utf8.RuneCountInString(*input.StayRequired) > 120 {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
	}
	if input.Gender != nil && *input.Gender != "" && *input.Gender != "male" && *input.Gender != "female" {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	var phone any
	if input.Phone != nil {
		value := strings.TrimSpace(*input.Phone)
		if !validGuestPhone(value) {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		phone = value
	}
	var place any
	if input.ArrivalPlace != nil {
		value := strings.TrimSpace(*input.ArrivalPlace)
		if !validArrivalPlace(value) {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		place = value
	}
	arrival := strings.TrimSpace(input.ArrivalDate)
	if !validGuestDate(arrival) {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Check the arrival date. It isn’t a valid date.")
		return
	}
	var departure any
	if input.DepartureDate != nil {
		value := strings.TrimSpace(*input.DepartureDate)
		if !validGuestDate(value) {
			httpx.Fail(w, http.StatusUnprocessableEntity, "Check the departure date. It isn’t a valid date.")
			return
		}
		// Dates as YYYY-MM-DD compare in order.
		if value != "" && arrival != "" && value < arrival {
			httpx.Fail(w, http.StatusUnprocessableEntity, "The departure date is before the arrival date. Choose a departure date on or after the arrival date.")
			return
		}
		departure = value
	}
	if !guest.valid() || (id != "" && guest.Revision < 1) || guest.ID != "" || guest.WorkbookID != "" || guest.Links != nil {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	if err := lockGuestIdentity(ctx, tx, wedding, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	args := []any{wedding, actor, guest.Name, guest.Household, guest.Side, guest.RSVP, guest.ArrivalDate,
		guest.ArrivalTime, guest.ArrivalMode, guest.TransportRequired, input.StayRequired}
	var gender, child any
	if input.Gender != nil {
		gender = *input.Gender
	}
	if input.Child != nil {
		child = *input.Child
	}
	if id == "" {
		err = scanWorkspace(tx.QueryRowContext(ctx, `
			INSERT INTO wedding_guests (wedding_id, workbook_id, name, household, side, wedding_rsvp,
				arrival_date, arrival_time, arrival_mode, transport_required, stay_required, gender, child, departure_date, phone, arrival_place)
			SELECT wedding_id, 'G-' || gen_random_uuid()::text, $3, $4, $5, $6,
				NULLIF($7, '')::date, NULLIF($8, '')::time, $9, $10, COALESCE($11, ''), COALESCE($12::text, ''), COALESCE($13::boolean, false),
				NULLIF($14::text, '')::date, COALESCE($15::text, ''), COALESCE($16::text, '')
			FROM wedding_memberships WHERE wedding_id = $1 AND account_id = $2 AND role IN ('owner', 'co-organizer')
			RETURNING id`, append(args, gender, child, departure, phone, place)...), &id)
		if err == nil {
			err = tx.Commit()
		}
		workspaceCreated(w, id, err)
		return
	}
	args = append(args, id, guest.Revision, gender, child, departure, phone, place)
	var revision int
	err = scanWorkspace(tx.QueryRowContext(ctx, `
		UPDATE wedding_guests g SET name = $3, household = $4, side = $5, wedding_rsvp = $6,
			arrival_date = NULLIF($7, '')::date, arrival_time = NULLIF($8, '')::time,
			arrival_mode = $9, transport_required = $10, stay_required = COALESCE($11, g.stay_required),
			gender = COALESCE($14::text, g.gender), child = COALESCE($15::boolean, g.child),
			departure_date = CASE WHEN $16::text IS NULL THEN g.departure_date ELSE NULLIF($16::text, '')::date END,
			phone = COALESCE($17::text, g.phone),
			arrival_place = COALESCE($18::text, g.arrival_place),
			revision = g.revision + 1
		FROM wedding_memberships m
		WHERE g.wedding_id = $1 AND g.id = $12 AND g.revision = $13
		AND m.wedding_id = g.wedding_id AND m.account_id = $2 AND m.role IN ('owner', 'co-organizer')
		RETURNING g.revision`, args...), &revision)
	if err == errWorkspaceNotFound {
		err = scanWorkspace(tx.QueryRowContext(ctx, `
			SELECT g.revision FROM wedding_guests g JOIN wedding_memberships m ON m.wedding_id = g.wedding_id
			WHERE g.wedding_id = $1 AND m.account_id = $2 AND g.id = $3 AND m.role IN ('owner', 'co-organizer')`, wedding, actor, id), &revision)
		if err == nil {
			err = errWorkspaceConflict
		}
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if err := tx.Commit(); err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]int{"revision": revision})
}

// plannerRoomLinks adds each guest's room from the room planner to links, by
// workbook ID, with the guest's own check-in and check-out (their arrival and
// departure, or the hotel's dates), and returns the older-list rows brought
// into the planner.
func (a *workspaceHTTP) plannerRoomLinks(ctx context.Context, wedding string, links map[string][]guestPlanLink) (map[string]bool, error) {
	type roomLink struct{ workbookID, label, number, hotel, checkIn, checkOut, status string }
	rooms, err := queryWorkspace(ctx, a.store.db, func(rows *sql.Rows, room *roomLink) error {
		return rows.Scan(&room.workbookID, &room.label, &room.number, &room.hotel, &room.checkIn, &room.checkOut, &room.status)
	}, `SELECT g.workbook_id, r.label, r.number, COALESCE(p.name, h.name, ''),
			COALESCE(CASE WHEN h.id IS NULL THEN NULL ELSE COALESCE(rs.from_night, g.arrival_date, r.check_in, h.check_in) END::text, ''),
			COALESCE(CASE WHEN h.id IS NULL THEN NULL ELSE COALESCE(rs.until_night, g.departure_date, r.check_out, h.check_out) END::text, ''), r.status
		FROM wedding_room_stays rs
		JOIN wedding_rooms r ON r.wedding_id = rs.wedding_id AND r.id = rs.room_id
		JOIN wedding_guests g ON g.wedding_id = rs.wedding_id AND g.id = rs.guest_id
		LEFT JOIN wedding_hotels h ON h.wedding_id = r.wedding_id AND h.id = r.hotel_id
		LEFT JOIN wedding_places p ON p.wedding_id = h.wedding_id AND p.id = h.place_id
		WHERE rs.wedding_id = $1 AND `+nightsIn+` ORDER BY g.id, rs.from_night NULLS FIRST`, wedding)
	if err != nil {
		return nil, err
	}
	for _, room := range rooms {
		link := guestPlanLink{Section: roomSection}
		switch {
		case room.hotel == "":
			link.Label = room.label + " · not booked yet"
		case room.number != "":
			link.Label = room.hotel + " · Room " + room.number
		default:
			link.Label = room.hotel + " · " + room.label
		}
		var detail []string
		if dates := strings.Trim(strings.Join([]string{room.checkIn, room.checkOut}, " – "), " –"); dates != "" {
			detail = append(detail, dates)
		}
		if room.status != "" {
			detail = append(detail, strings.ToUpper(room.status[:1])+room.status[1:])
		}
		link.Detail = strings.Join(detail, " · ")
		links[room.workbookID] = append(links[room.workbookID], link)
	}
	broughtIn := make(map[string]bool)
	ids, err := queryWorkspace(ctx, a.store.db, func(rows *sql.Rows, id *string) error { return rows.Scan(id) },
		`SELECT source_record::text FROM wedding_rooms WHERE wedding_id = $1 AND source_record IS NOT NULL`, wedding)
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		broughtIn[id] = true
	}
	return broughtIn, nil
}

// validGuestDate allows no date, or a real day written YYYY-MM-DD.
func validGuestDate(value string) bool {
	if value == "" {
		return true
	}
	day, err := time.Parse(time.DateOnly, value)
	return err == nil && day.Format(time.DateOnly) == value
}

// validArrivalPlace allows a station, airport or stop on one line, or none.
func validArrivalPlace(value string) bool {
	return utf8.RuneCountInString(value) <= 120 && !strings.ContainsFunc(value, unicode.IsControl)
}

// validGuestPhone accepts a mobile number as people write it, including
// two numbers or a note ("98765 43210 / 91234 56789"): up to 40 characters
// on one line. Numbers brought in from workbooks are kept as they were, so
// a guest saved again with the same number is never refused.
func validGuestPhone(value string) bool {
	return utf8.RuneCountInString(value) <= 40 && !strings.ContainsFunc(value, unicode.IsControl)
}

// cleanImportedPhone keeps a mobile number brought in from a file or
// workbook on one line and within 40 characters.
func cleanImportedPhone(value string) string {
	value = strings.Join(strings.FieldsFunc(value, unicode.IsControl), " ")
	if runes := []rune(strings.TrimSpace(value)); len(runes) > 40 {
		value = string(runes[:40])
	}
	return strings.TrimSpace(value)
}
