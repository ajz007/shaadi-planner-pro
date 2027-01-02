package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// The accommodation planner: rooms the organizers plan, with or without a
// hotel, and who shares each one. The browser proposes the sharing from the
// guest list; these endpoints store the result and single moves. Room rules
// (families together, men's and women's rooms) are warnings in the browser,
// never checks here: organizers may make any combination.

const maxRooms = 500

type plannedRoom struct {
	ID     string   `json:"id"`
	Label  string   `json:"label"`
	Beds   int      `json:"beds"`
	Guests []string `json:"guests"`
	// HotelID is empty for a planned room not yet booked anywhere.
	HotelID string `json:"hotelId"`
	Number  string `json:"number"`
	// Status is "", "tentative" or "confirmed"; RatePaise is per night, 0 when not known.
	Status    string `json:"status"`
	ManagedBy string `json:"managedBy"`
	RatePaise int64  `json:"ratePaise"`
	// For is who the room is for: "" for anyone, "bride", "groom", or a group's name.
	For string `json:"for"`
	// The nights it is booked, when they are not the hotel's.
	CheckIn  string `json:"checkIn"`
	CheckOut string `json:"checkOut"`
}

// validGroup tidies who a room is for; the two sides are always in lower case.
func validGroup(value string) (string, bool) {
	value = strings.TrimSpace(value)
	if side := strings.ToLower(value); side == "bride" || side == "groom" {
		value = side
	}
	return value, value == "" || validLabel(value, 40)
}

// validNights says whether a room's own dates make sense; either may be left out.
func validNights(checkIn, checkOut string) bool {
	return validDay(checkIn) && validDay(checkOut) && (checkIn == "" || checkOut == "" || checkIn < checkOut)
}

func validRoom(label string, beds int) bool {
	return validLabel(label, 60) && beds >= 1 && beds <= 12
}

func (s *workspaceStore) listRooms(ctx context.Context, wedding, actor string) ([]plannedRoom, error) {
	if err := s.requireOrganizer(ctx, wedding, actor); err != nil {
		return nil, err
	}
	return queryWorkspace(ctx, s.db, func(rows *sql.Rows, room *plannedRoom) error {
		var guests []byte
		if err := rows.Scan(&room.ID, &room.Label, &room.Beds, &room.HotelID, &room.Number, &room.Status, &room.ManagedBy, &room.RatePaise, &room.For, &room.CheckIn, &room.CheckOut, &guests); err != nil {
			return err
		}
		return json.Unmarshal(guests, &room.Guests)
	}, `SELECT r.id, r.label, r.beds, COALESCE(r.hotel_id::text, ''), r.number, r.status, r.managed_by, r.rate_paise, r.for_group,
		COALESCE(r.check_in::text, ''), COALESCE(r.check_out::text, ''), COALESCE((SELECT jsonb_agg(g.guest_id ORDER BY g.guest_id)
			FROM wedding_room_guests g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id), '[]'::jsonb)
		FROM wedding_rooms r WHERE r.wedding_id = $1 ORDER BY r.position, r.label, r.id`, wedding)
}

// replaceRooms swaps the plan for a new one, in one transaction: rooms not
// yet in a hotel are replaced, and every guest leaves their room. Rooms
// booked in a hotel stay, empty, for the new plan to be fitted into.
func (s *workspaceStore) replaceRooms(ctx context.Context, wedding, actor string, rooms []plannedRoom) error {
	if len(rooms) > maxRooms {
		return errWorkspaceInput
	}
	seen := make(map[string]bool)
	for _, room := range rooms {
		if !validRoom(room.Label, room.Beds) {
			return errWorkspaceInput
		}
		for _, guest := range room.Guests {
			if !workspaceUUID.MatchString(guest) || seen[guest] {
				return errWorkspaceInput
			}
			seen[guest] = true
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return err
	}
	for _, table := range []string{"wedding_room_guests", "wedding_room_turns"} {
		if _, err := tx.ExecContext(ctx, "DELETE FROM "+table+" WHERE wedding_id = $1", wedding); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1 AND hotel_id IS NULL", wedding); err != nil {
		return err
	}
	for position, room := range rooms {
		var id string
		if err := tx.QueryRowContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position)
			VALUES ($1, $2, $3, $4) RETURNING id`, wedding, strings.TrimSpace(room.Label), room.Beds, position).Scan(&id); err != nil {
			return err
		}
		for _, guest := range room.Guests {
			// A guest from another wedding fails the foreign key.
			if _, err := tx.ExecContext(ctx, `INSERT INTO wedding_room_guests (wedding_id, guest_id, room_id)
				VALUES ($1, $2, $3)`, wedding, guest, id); err != nil {
				return errWorkspaceInput
			}
		}
	}
	return tx.Commit()
}

// moveGuest puts a guest in a room, in a new room (room "new", with beds),
// or in no room (room ""). It may overfill a room, which only shows a warning.
func (s *workspaceStore) moveGuest(ctx context.Context, wedding, actor, guest, room string, beds int) (string, error) {
	return s.placeGuest(ctx, wedding, actor, guest, room, beds, false)
}

// placeGuest is moveGuest, but with onlyFree a room without a free bed is refused:
// another organizer may have taken the last one since the list was shown.
// A guest who changes rooms is refused with errRoomGuestsChanged.
func (s *workspaceStore) placeGuest(ctx context.Context, wedding, actor, guest, room string, beds int, onlyFree bool) (string, error) {
	if !workspaceUUID.MatchString(guest) || (room != "" && room != "new" && !workspaceUUID.MatchString(room)) {
		return "", errWorkspaceInput
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return "", err
	}
	var known bool
	if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM wedding_guests WHERE wedding_id = $1 AND id = $2)",
		wedding, guest).Scan(&known); err != nil {
		return "", err
	}
	if !known {
		return "", errWorkspaceNotFound
	}
	if room == "new" {
		var err error
		if room, err = addRoom(ctx, tx, wedding, beds); err != nil {
			return "", err
		}
	}
	// The room is for their whole stay. Whoever sees that the guest changes rooms
	// sends their nights to changeRooms; anyone else would undo them unseen.
	if turns, err := readTurns(ctx, tx, wedding, guest); err != nil {
		return "", err
	} else if len(turns) > 0 {
		return "", errRoomGuestsChanged
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_room_guests WHERE wedding_id = $1 AND guest_id = $2", wedding, guest); err != nil {
		return "", err
	}
	if onlyFree && room != "" {
		var free bool
		if err := tx.QueryRowContext(ctx, `SELECT beds > (SELECT count(*) FROM `+roomPeople+` people WHERE wedding_id = $1 AND room_id = $2)
			FROM wedding_rooms WHERE wedding_id = $1 AND id = $2`, wedding, room).Scan(&free); errors.Is(err, sql.ErrNoRows) {
			return "", errWorkspaceNotFound
		} else if err != nil {
			return "", err
		}
		if !free {
			return "", errRoomFull
		}
	}
	if room != "" {
		result, err := tx.ExecContext(ctx, `INSERT INTO wedding_room_guests (wedding_id, guest_id, room_id)
			SELECT $1, $2, id FROM wedding_rooms WHERE wedding_id = $1 AND id = $3`, wedding, guest, room)
		if err != nil {
			return "", err
		}
		if changed, err := result.RowsAffected(); err != nil || changed != 1 {
			return "", errWorkspaceNotFound
		}
	}
	return room, tx.Commit()
}

// addRoom adds a planned room that isn't in any hotel.
func addRoom(ctx context.Context, tx *sql.Tx, wedding string, beds int) (string, error) {
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM wedding_rooms WHERE wedding_id = $1", wedding).Scan(&count); err != nil {
		return "", err
	}
	if count >= maxRooms || beds < 1 || beds > 12 {
		return "", errWorkspaceInput
	}
	var room string
	err := tx.QueryRowContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position)
		VALUES ($1, 'Room ' || ($2::int + 1), $3, $2) RETURNING id`, wedding, count, beds).Scan(&room)
	return room, err
}

type roomInput struct {
	Label  string
	Beds   int
	Remove bool
	// Clear takes every guest out and keeps the room, with its hotel, number and beds.
	Clear bool
	// These change only when sent; Hotel "" takes the room out of its hotel.
	Number    *string
	Hotel     *string
	Status    *string
	ManagedBy *string
	RatePaise *int64
	For       *string
	// The two dates are sent together; "" goes back to the hotel's.
	CheckIn  *string
	CheckOut *string
}

// saveRoom renames a room, changes its beds, number or hotel, or removes it;
// its guests then have no room.
func (s *workspaceStore) saveRoom(ctx context.Context, wedding, actor, room string, input roomInput) error {
	label, beds, remove := input.Label, input.Beds, input.Remove
	if !workspaceUUID.MatchString(room) || (!remove && !validRoom(label, beds)) ||
		(input.Number != nil && len([]rune(strings.TrimSpace(*input.Number))) > 20) ||
		(input.Hotel != nil && *input.Hotel != "" && !workspaceUUID.MatchString(*input.Hotel)) ||
		(input.Status != nil && *input.Status != "" && *input.Status != "tentative" && *input.Status != "confirmed") ||
		(input.ManagedBy != nil && len([]rune(strings.TrimSpace(*input.ManagedBy))) > 120) ||
		(input.RatePaise != nil && (*input.RatePaise < 0 || *input.RatePaise > 100000000)) {
		return errWorkspaceInput
	}
	var group any
	if input.For != nil {
		name, ok := validGroup(*input.For)
		if !ok {
			return errWorkspaceInput
		}
		group = name
	}
	if (input.CheckIn == nil) != (input.CheckOut == nil) || (input.CheckIn != nil && !validNights(*input.CheckIn, *input.CheckOut)) {
		return errWorkspaceInput
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return err
	}
	var result sql.Result
	if remove {
		if err := leaveRoom(ctx, tx, wedding, room); err != nil {
			return err
		}
		result, err = tx.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1 AND id = $2", wedding, room)
	} else {
		var number, hotel, status, managedBy, rate, checkIn, checkOut any
		if input.Number != nil {
			number = strings.TrimSpace(*input.Number)
		}
		if input.Hotel != nil {
			hotel = *input.Hotel
		}
		if input.Status != nil {
			status = *input.Status
		}
		if input.ManagedBy != nil {
			managedBy = strings.TrimSpace(*input.ManagedBy)
		}
		if input.RatePaise != nil {
			rate = *input.RatePaise
		}
		if input.CheckIn != nil {
			checkIn, checkOut = *input.CheckIn, *input.CheckOut
		}
		// A hotel from another wedding fails the foreign key.
		result, err = tx.ExecContext(ctx, `UPDATE wedding_rooms SET label = $3, beds = $4, number = COALESCE($5::text, number),
			hotel_id = CASE WHEN $6::text IS NULL THEN hotel_id ELSE NULLIF($6::text, '')::uuid END,
			status = COALESCE($7::text, status), managed_by = COALESCE($8::text, managed_by), rate_paise = COALESCE($9::bigint, rate_paise),
			for_group = COALESCE($10::text, for_group),
			-- A room's own dates belong to its booking, so they go when it changes hotel.
			check_in = CASE WHEN $11::text IS NOT NULL THEN NULLIF($11::text, '')::date
				WHEN $6::text IS DISTINCT FROM COALESCE(hotel_id::text, '') AND $6::text IS NOT NULL THEN NULL ELSE check_in END,
			check_out = CASE WHEN $12::text IS NOT NULL THEN NULLIF($12::text, '')::date
				WHEN $6::text IS DISTINCT FROM COALESCE(hotel_id::text, '') AND $6::text IS NOT NULL THEN NULL ELSE check_out END
			WHERE wedding_id = $1 AND id = $2`, wedding, room, strings.TrimSpace(label), beds, number, hotel, status, managedBy, rate, group, checkIn, checkOut)
		if err != nil {
			return errWorkspaceInput
		}
	}
	if err != nil {
		return err
	}
	if changed, err := result.RowsAffected(); err != nil || changed != 1 {
		return errWorkspaceNotFound
	}
	return tx.Commit()
}

// clearRoom takes every guest out of a room and keeps the room. Those who need
// a stay are then waiting for a room again. A room named for the people who
// were in it gets a plain name, so an empty room doesn't look taken.
func (s *workspaceStore) clearRoom(ctx context.Context, wedding, actor, room string) error {
	if !workspaceUUID.MatchString(room) {
		return errWorkspaceInput
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return err
	}
	plain, err := plainRoomLabel(ctx, tx, wedding, room)
	if err != nil {
		return err
	}
	if err := leaveRoom(ctx, tx, wedding, room); err != nil {
		return err
	}
	if err := plain(); err != nil {
		return err
	}
	return tx.Commit()
}

// plainRoomLabel looks at a room before its guests leave. The function it
// returns gives the room a plain name if it was named for them.
func plainRoomLabel(ctx context.Context, tx *sql.Tx, wedding, room string) (func() error, error) {
	var label, hotel string
	var beds int
	var named bool
	if err := tx.QueryRowContext(ctx, `SELECT r.label, r.beds, COALESCE(r.hotel_id::text, ''),
		r.label ~ '^(Men|Women)’s room [0-9]+( · .*)?$' OR EXISTS (SELECT 1 FROM `+roomPeople+` rg
			JOIN wedding_guests g ON g.wedding_id = rg.wedding_id AND g.id = rg.guest_id
			WHERE rg.wedding_id = r.wedding_id AND rg.room_id = r.id
			AND regexp_replace(lower(r.label), '( family)?( [0-9]+)?$', '') IN
				(regexp_replace(lower(btrim(g.household)), ' family$', ''), lower(btrim(g.name))))
		FROM wedding_rooms r WHERE r.wedding_id = $1 AND r.id = $2`, wedding, room).Scan(&label, &beds, &hotel, &named); errors.Is(err, sql.ErrNoRows) {
		return nil, errWorkspaceNotFound
	} else if err != nil {
		return nil, err
	}
	return func() error {
		if !named {
			return nil
		}
		var err error
		if hotel != "" {
			label, err = nextRoomLabel(ctx, tx, wedding, hotel, beds)
		} else {
			err = tx.QueryRowContext(ctx, `SELECT 'Room ' || COALESCE(max(substring(label FROM 6)::int), 0) + 1 FROM wedding_rooms
				WHERE wedding_id = $1 AND label ~ '^Room [0-9]{1,6}$'`, wedding).Scan(&label)
		}
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE wedding_rooms SET label = $3 WHERE wedding_id = $1 AND id = $2", wedding, room, label)
		return err
	}, nil
}

type roomChange struct {
	ID string
	// Was is who the browser saw in the room, and Guests who is to be in it.
	Was, Guests []string
}

// changeRooms saves a plan made in the browser: who is in each of these rooms
// for their whole stay, and turns for those who change rooms during it. Turns
// may name a room "new", which is added with beds; its ID is returned. With rules, the choices it was made with are kept too.
// It is refused with errRoomGuestsChanged when anyone in them, or anyone to
// place, was moved since. A room planned outside any hotel goes once empty.
func (s *workspaceStore) changeRooms(ctx context.Context, wedding, actor string, changes []roomChange, turns []guestTurns, beds int, rules *roomRules) (string, error) {
	if (len(changes) == 0 && len(turns) == 0) || len(changes) > maxRooms || len(turns) > 2000 {
		return "", errWorkspaceInput
	}
	was, next := make(map[string]string), make(map[string]string)
	for _, change := range changes {
		if !workspaceUUID.MatchString(change.ID) {
			return "", errWorkspaceInput
		}
		for _, list := range []struct {
			guests []string
			in     map[string]string
		}{{change.Was, was}, {change.Guests, next}} {
			for _, guest := range list.guests {
				if _, twice := list.in[guest]; twice || !workspaceUUID.MatchString(guest) {
					return "", errWorkspaceInput
				}
				list.in[guest] = change.ID
			}
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return "", err
	}
	type place struct{ guest, room string }
	places, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, place *place) error {
		return rows.Scan(&place.guest, &place.room)
	}, "SELECT guest_id, room_id FROM wedding_room_guests WHERE wedding_id = $1", wedding)
	if err != nil {
		return "", err
	}
	touched := make(map[string]bool)
	for _, change := range changes {
		if touched[change.ID] {
			return "", errWorkspaceInput
		}
		touched[change.ID] = true
	}
	found := 0
	for _, place := range places {
		_, placing := next[place.guest]
		if was[place.guest] == place.room {
			found++
		} else if placing || touched[place.room] || was[place.guest] != "" {
			return "", errRoomGuestsChanged
		}
	}
	if found != len(was) {
		return "", errRoomGuestsChanged
	}
	// Rooms that keep none of their guests lose a name taken from them.
	for _, change := range changes {
		var here bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM wedding_rooms WHERE wedding_id = $1 AND id = $2)", wedding, change.ID).Scan(&here); err != nil {
			return "", err
		}
		if !here {
			return "", errRoomGuestsChanged
		}
		plain := func() error { return nil }
		if !slices.ContainsFunc(change.Guests, func(guest string) bool { return was[guest] == change.ID }) {
			if plain, err = plainRoomLabel(ctx, tx, wedding, change.ID); err != nil {
				return "", err
			}
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_room_guests WHERE wedding_id = $1 AND room_id = $2", wedding, change.ID); err != nil {
			return "", err
		}
		if err := plain(); err != nil {
			return "", err
		}
	}
	for _, change := range changes {
		for _, guest := range change.Guests {
			// A guest removed meanwhile, or of another wedding, fails the foreign key.
			if _, err := tx.ExecContext(ctx, "INSERT INTO wedding_room_guests (wedding_id, guest_id, room_id) VALUES ($1, $2, $3)", wedding, guest, change.ID); err != nil {
				return "", errRoomGuestsChanged
			}
		}
	}
	// Someone given another room for their whole stay must have had one room for all of it.
	for guest := range next {
		if was[guest] == next[guest] {
			continue
		}
		var turning bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM wedding_room_turns WHERE wedding_id = $1 AND guest_id = $2)", wedding, guest).Scan(&turning); err != nil {
			return "", err
		}
		if turning {
			return "", errRoomGuestsChanged
		}
	}
	room, err := saveTurns(ctx, tx, wedding, turns, beds)
	if err != nil {
		return "", err
	}
	for _, change := range changes {
		if len(change.Was) > 0 && len(change.Guests) == 0 {
			if err := dropUnused(ctx, tx, wedding, change.ID); err != nil {
				return "", err
			}
		}
	}
	if rules != nil {
		if err := storeRoomRules(ctx, tx, wedding, *rules); err != nil {
			return "", err
		}
	}
	return room, tx.Commit()
}

// guestFunctionDates is when each guest's functions are, by the wedding's own
// clock, leaving out those they declined. It stands in for missing dates of arrival.
func (s *workspaceStore) guestFunctionDates(ctx context.Context, wedding string) (map[string][]string, error) {
	type invited struct{ guest, date string }
	list, err := queryWorkspace(ctx, s.db, func(rows *sql.Rows, row *invited) error {
		return rows.Scan(&row.guest, &row.date)
	}, `SELECT DISTINCT i.guest_id, (f.starts_at AT TIME ZONE w.time_zone)::date::text AS day
		FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id = i.wedding_id AND f.id = i.function_id
		JOIN weddings w ON w.id = i.wedding_id
		WHERE i.wedding_id = $1 AND i.status <> 'declined' ORDER BY i.guest_id, day`, wedding)
	if err != nil {
		return nil, err
	}
	dates := make(map[string][]string)
	for _, row := range list {
		dates[row.guest] = append(dates[row.guest], row.date)
	}
	return dates, nil
}

type guestProfile struct {
	ID     string `json:"id"`
	Gender string `json:"gender"`
	Child  bool   `json:"child"`
}

// saveGuestProfiles sets gender and child for several guests at once, from
// the planner's quick check.
func (s *workspaceStore) saveGuestProfiles(ctx context.Context, wedding, actor string, profiles []guestProfile) error {
	if len(profiles) == 0 || len(profiles) > 2000 {
		return errWorkspaceInput
	}
	for _, profile := range profiles {
		if !workspaceUUID.MatchString(profile.ID) || (profile.Gender != "" && profile.Gender != "male" && profile.Gender != "female") {
			return errWorkspaceInput
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return err
	}
	for _, profile := range profiles {
		result, err := tx.ExecContext(ctx, `UPDATE wedding_guests SET gender = $3, child = $4 WHERE wedding_id = $1 AND id = $2`,
			wedding, profile.ID, profile.Gender, profile.Child)
		if err != nil {
			return err
		}
		if changed, err := result.RowsAffected(); err != nil || changed != 1 {
			return errWorkspaceNotFound
		}
	}
	return tx.Commit()
}

// lockOrganizedWedding checks the actor organizes the wedding and serializes
// planner writes for it, so two organizers' moves can't interleave.
func lockOrganizedWedding(ctx context.Context, tx *sql.Tx, wedding, actor string) error {
	var id string
	return scanWorkspace(tx.QueryRowContext(ctx, `SELECT w.id FROM weddings w WHERE w.id = $1 AND `+planningOrganizer+` FOR UPDATE OF w`,
		wedding, actor), &id)
}

func (a *workspaceHTTP) rooms(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	if r.Method == http.MethodGet {
		rooms, err := a.store.listRooms(ctx, wedding, actor)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		hotels, err := a.store.listHotels(ctx, wedding)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		importable, err := a.store.importableRooms(ctx, wedding)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		functions, err := a.store.guestFunctionDates(ctx, wedding)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		rules, err := a.store.loadRoomRules(ctx, wedding)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		turns, err := a.store.listTurns(ctx, wedding)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]any{"rooms": rooms, "turns": turns, "hotels": hotels, "importable": importable, "functions": functions, "rules": rules})
		return
	}
	switch action := r.PathValue("action"); action {
	case "plan":
		var input struct{ Rooms []plannedRoom }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if err := a.store.replaceRooms(ctx, wedding, actor, input.Rooms); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "move":
		var input struct {
			Guest, Room string
			Beds        int
			OnlyFree    bool
		}
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		room, err := a.store.placeGuest(ctx, wedding, actor, input.Guest, input.Room, input.Beds, input.OnlyFree)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]string{"room": room})
	case "fill":
		var input struct {
			Rooms []roomChange
			Turns []guestTurns
			// Beds of the room added when turns name a new one.
			Beds  int
			Rules *roomRules
		}
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		room, err := a.store.changeRooms(ctx, wedding, actor, input.Rooms, input.Turns, input.Beds, input.Rules)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		if room != "" {
			httpx.Reply(w, http.StatusOK, map[string]string{"room": room})
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "rules":
		var input roomRules
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if err := a.store.saveRoomRules(ctx, wedding, actor, input); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "profiles":
		var input struct{ Guests []guestProfile }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if err := a.store.saveGuestProfiles(ctx, wedding, actor, input.Guests); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "hotel":
		var input hotelInput
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		id, err := a.store.saveHotel(ctx, wedding, actor, input)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]string{"id": id})
	case "fit":
		var input struct{}
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		fitted, left, nights, err := a.store.fitRooms(ctx, wedding, actor)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]any{"fitted": fitted, "left": left, "nights": nights})
	case "import-list":
		var input struct{}
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		count, err := a.store.importRoomList(ctx, wedding, actor)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]int{"rooms": count})
	default:
		// Any other action names a room: rename, change beds, number or hotel, clear it, or remove it.
		var input roomInput
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		var err error
		if input.Clear {
			err = a.store.clearRoom(ctx, wedding, actor, action)
		} else {
			err = a.store.saveRoom(ctx, wedding, actor, action, input)
		}
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
