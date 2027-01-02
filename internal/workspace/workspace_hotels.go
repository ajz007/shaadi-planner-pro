package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"
)

// Hotels for the accommodation planner. A hotel is added with the rooms
// booked there, by size; the plan's rooms are then fitted into them.

type roomHotel struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	PlaceID  string `json:"placeId"`
	CheckIn  string `json:"checkIn"`
	CheckOut string `json:"checkOut"`
	// ShowGuests: confirmed rooms here show on guests' RSVP links.
	ShowGuests bool `json:"showGuests"`
}

// roomSetKey is what the rooms of one line in the hotel form have in common.
type roomSetKey struct {
	Beds int
	// For, CheckIn and CheckOut are as in plannedRoom.
	For      string
	CheckIn  string
	CheckOut string
}

// roomCount is how many rooms of a kind a hotel had when its form was opened.
type roomCount struct {
	roomSetKey
	Count int
}

// roomSet is one line of the hotel form: how many rooms of a kind it has.
type roomSet struct {
	roomSetKey
	Count     int
	RatePaise int64
	// Was is the line before this change, and is left out for a new line. The
	// rooms of that line are changed, keeping their guests and numbers.
	// Every room the hotel has is in one of these lines, or the form is out of date.
	Was *roomCount
}

type hotelInput struct {
	ID       string
	Name     string
	PlaceID  string
	CheckIn  string
	CheckOut string
	// Sets are the hotel's rooms, a line for each kind. With none, its rooms stay as they are.
	Sets   []roomSet
	Remove bool
	// ShowGuests changes only when sent.
	ShowGuests *bool
}

// How a hotel's new rooms are named, by beds; larger rooms are "6-bed".
var roomKinds = map[int]string{1: "Single", 2: "Double", 3: "Triple", 4: "Quad"}

// Room types as the older list and workbook name them.
var listRoomBeds = map[string]int{"single": 1, "double": 2, "twin": 2, "triple": 3, "quad": 4}

func roomKind(beds int) string {
	if kind, ok := roomKinds[beds]; ok {
		return kind
	}
	return fmt.Sprintf("%d-bed", beds)
}

func (s *workspaceStore) listHotels(ctx context.Context, wedding string) ([]roomHotel, error) {
	return queryWorkspace(ctx, s.db, func(rows *sql.Rows, hotel *roomHotel) error {
		return rows.Scan(&hotel.ID, &hotel.Name, &hotel.PlaceID, &hotel.CheckIn, &hotel.CheckOut, &hotel.ShowGuests)
	}, `SELECT h.id, COALESCE(p.name, h.name), COALESCE(h.place_id::text, ''), COALESCE(h.check_in::text, ''), COALESCE(h.check_out::text, ''),
			h.show_guests
		FROM wedding_hotels h LEFT JOIN wedding_places p ON p.wedding_id = h.wedding_id AND p.id = h.place_id
		WHERE h.wedding_id = $1 ORDER BY h.position, h.name, h.id`, wedding)
}

func validDay(value string) bool {
	if value == "" {
		return true
	}
	day, err := time.Parse(time.DateOnly, value)
	return err == nil && day.Format(time.DateOnly) == value
}

// saveHotel adds or edits a hotel and books, resizes or drops rooms in it, or removes it.
// Removing a hotel keeps its rooms that have guests, as planned rooms with
// no hotel, and drops its empty rooms.
func (s *workspaceStore) saveHotel(ctx context.Context, wedding, actor string, input hotelInput) (string, error) {
	if len(input.Sets) > maxRooms {
		return "", errWorkspaceInput
	}
	before := make(map[roomSetKey]bool)
	for index := range input.Sets {
		set := &input.Sets[index]
		group, ok := validGroup(set.For)
		if !ok || set.Beds < 1 || set.Beds > 12 || set.Count < 0 || set.Count > maxRooms || !validNights(set.CheckIn, set.CheckOut) ||
			set.RatePaise < 0 || set.RatePaise > 100000000 || (set.Was != nil && (input.ID == "" || before[set.Was.roomSetKey])) {
			return "", errWorkspaceInput
		}
		set.For = group
		if set.Was != nil {
			before[set.Was.roomSetKey] = true
		}
	}
	if (input.ID != "" && !workspaceUUID.MatchString(input.ID)) || (input.Remove && input.ID == "") {
		return "", errWorkspaceInput
	}
	if !input.Remove && (!validLabel(input.Name, 120) || !validDay(input.CheckIn) || !validDay(input.CheckOut) ||
		(input.CheckIn != "" && input.CheckOut != "" && input.CheckOut < input.CheckIn) ||
		(input.PlaceID != "" && !workspaceUUID.MatchString(input.PlaceID))) {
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
	id := input.ID
	if input.Remove {
		if _, err := tx.ExecContext(ctx, `DELETE FROM wedding_rooms r WHERE r.wedding_id = $1 AND r.hotel_id = $2
			AND NOT EXISTS (SELECT 1 FROM `+roomPeople+` g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)`, wedding, id); err != nil {
			return "", err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE wedding_rooms SET hotel_id = NULL, number = '', check_in = NULL, check_out = NULL WHERE wedding_id = $1 AND hotel_id = $2`, wedding, id); err != nil {
			return "", err
		}
		result, err := tx.ExecContext(ctx, "DELETE FROM wedding_hotels WHERE wedding_id = $1 AND id = $2", wedding, id)
		if err != nil {
			return "", err
		}
		if changed, err := result.RowsAffected(); err != nil || changed != 1 {
			return "", errWorkspaceNotFound
		}
		return id, tx.Commit()
	}
	place := any(nil)
	if input.PlaceID != "" {
		place = input.PlaceID
	}
	show := any(nil)
	if input.ShowGuests != nil {
		show = *input.ShowGuests
	}
	// A place from another wedding fails the foreign key.
	if id == "" {
		err = tx.QueryRowContext(ctx, `INSERT INTO wedding_hotels (wedding_id, name, place_id, check_in, check_out, position, show_guests)
			SELECT $1, $2, $3::uuid, NULLIF($4, '')::date, NULLIF($5, '')::date, COALESCE(max(position) + 1, 0), COALESCE($6::boolean, false)
			FROM wedding_hotels WHERE wedding_id = $1 RETURNING id`,
			wedding, strings.TrimSpace(input.Name), place, input.CheckIn, input.CheckOut, show).Scan(&id)
	} else {
		err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE wedding_hotels SET name = $3, place_id = $4::uuid,
			check_in = NULLIF($5, '')::date, check_out = NULLIF($6, '')::date, show_guests = COALESCE($7::boolean, show_guests)
			WHERE wedding_id = $1 AND id = $2 RETURNING id`,
			wedding, id, strings.TrimSpace(input.Name), place, input.CheckIn, input.CheckOut, show), &id)
	}
	if err == errWorkspaceNotFound {
		return "", err
	} else if err != nil {
		return "", errWorkspaceInput
	}
	if err := saveRoomSets(ctx, tx, wedding, id, input.Sets); err != nil {
		return "", err
	}
	return id, tx.Commit()
}

// nextRoomLabel numbers a room on from the hotel's rooms of the same kind:
// Double 1, Double 2 and so on.
func nextRoomLabel(ctx context.Context, tx *sql.Tx, wedding, hotel string, beds int) (string, error) {
	var last int
	err := tx.QueryRowContext(ctx, `SELECT COALESCE(max(substring(label FROM length($3::text) + 2)::int), 0) FROM wedding_rooms
		WHERE wedding_id = $1 AND hotel_id = $2 AND label ~ ('^' || $3::text || ' [0-9]{1,6}$')`,
		wedding, hotel, roomKind(beds)).Scan(&last)
	return fmt.Sprintf("%s %d", roomKind(beds), last+1), err
}

// saveRoomSets brings a hotel's rooms to its lines. A line's rooms take its
// size, group, dates and rate. Rooms over the number wanted in one line move
// to a line that is short, keeping their guests, number and status; empty
// ones still left over go, and rooms still missing are added. A room with
// guests is never dropped: that is refused with errRoomsHaveGuests. Lines that
// don't match the rooms saved are refused with errHotelRoomsChanged.
func saveRoomSets(ctx context.Context, tx *sql.Tx, wedding, hotel string, sets []roomSet) error {
	if len(sets) == 0 {
		return nil
	}
	type hotelRoom struct {
		id, label, side string
		guests          int
		roomSetKey
	}
	// The rooms to give up first come first: empty, with the fewest details, newest.
	rooms, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, room *hotelRoom) error {
		return rows.Scan(&room.id, &room.label, &room.Beds, &room.For, &room.CheckIn, &room.CheckOut, &room.side, &room.guests)
	}, `SELECT r.id, r.label, r.beds, r.for_group, COALESCE(r.check_in::text, ''), COALESCE(r.check_out::text, ''), `+roomSide+`,
			(SELECT count(*) FROM `+roomPeople+` g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)::int AS guests
		FROM wedding_rooms r WHERE r.wedding_id = $1 AND r.hotel_id = $2
		ORDER BY guests, (r.number <> '')::int + (r.status <> '')::int + (r.managed_by <> '')::int, r.position DESC, r.id`, wedding, hotel)
	if err != nil {
		return err
	}
	line, opened, saved := make(map[roomSetKey]int), make(map[roomSetKey]int), make(map[roomSetKey]int)
	over, short := make([]int, len(sets)), make([]int, len(sets))
	for index, set := range sets {
		short[index] = set.Count
		if set.Was != nil {
			line[set.Was.roomSetKey] = index
			opened[set.Was.roomSetKey] = set.Was.Count
		}
	}
	// Lines from a form opened before someone else's change would add rooms twice.
	for _, room := range rooms {
		saved[room.roomSetKey]++
	}
	if !maps.Equal(saved, opened) {
		return errHotelRoomsChanged
	}
	for _, room := range rooms {
		if index := line[room.roomSetKey]; short[index] > 0 {
			short[index]--
		} else {
			over[index]++
		}
	}
	change := func(room hotelRoom, set roomSet) error {
		label := room.label
		// A room still named after its old size takes a name for the new one.
		if number, ok := strings.CutPrefix(label, roomKind(room.Beds)+" "); ok && room.Beds != set.Beds && number != "" && strings.Trim(number, "0123456789") == "" {
			var err error
			if label, err = nextRoomLabel(ctx, tx, wedding, hotel, set.Beds); err != nil {
				return err
			}
		}
		_, err := tx.ExecContext(ctx, `UPDATE wedding_rooms SET beds = $3, label = $4, for_group = $5, check_in = NULLIF($6, '')::date,
			check_out = NULLIF($7, '')::date, rate_paise = $8 WHERE wedding_id = $1 AND id = $2`,
			wedding, room.id, set.Beds, label, set.For, set.CheckIn, set.CheckOut, set.RatePaise)
		return err
	}
	// Lines that are short take rooms from those that have too many, largest size
	// first: rooms the line's own side is using, then the fullest.
	order := make([]int, len(sets))
	for index := range sets {
		order[index] = index
	}
	slices.SortStableFunc(order, func(a, b int) int { return sets[b].Beds - sets[a].Beds })
	moved := make(map[string]bool)
	for _, index := range order {
		suits := func(room hotelRoom) int {
			switch {
			case room.side == "" || (sets[index].For != "bride" && sets[index].For != "groom"):
				return 1
			case room.side == sets[index].For:
				return 2
			}
			return 0
		}
		for ; short[index] > 0; short[index]-- {
			best := -1
			for at, room := range rooms {
				if over[line[room.roomSetKey]] > 0 && !moved[room.id] && (best < 0 || suits(room) > suits(rooms[best]) ||
					(suits(room) == suits(rooms[best]) && room.guests >= rooms[best].guests)) {
					best = at
				}
			}
			if best < 0 {
				break
			}
			moved[rooms[best].id] = true
			over[line[rooms[best].roomSetKey]]--
			if err := change(rooms[best], sets[index]); err != nil {
				return err
			}
		}
	}
	for _, room := range rooms {
		if moved[room.id] {
			continue
		}
		index := line[room.roomSetKey]
		if over[index] == 0 {
			if err := change(room, sets[index]); err != nil {
				return err
			}
			continue
		}
		over[index]--
		if room.guests > 0 {
			return errRoomsHaveGuests
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1 AND id = $2", wedding, room.id); err != nil {
			return err
		}
	}
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM wedding_rooms WHERE wedding_id = $1", wedding).Scan(&count); err != nil {
		return err
	}
	for index, set := range sets {
		if count+short[index] > maxRooms {
			return errWorkspaceInput
		}
		for range short[index] {
			label, err := nextRoomLabel(ctx, tx, wedding, hotel, set.Beds)
			if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position, hotel_id, for_group, check_in, check_out, rate_paise)
				VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, '')::date, NULLIF($8, '')::date, $9)`,
				wedding, label, set.Beds, count, hotel, set.For, set.CheckIn, set.CheckOut, set.RatePaise); err != nil {
				return err
			}
			count++
		}
	}
	return nil
}

// roomPeople is everyone who is in a room on any of their nights, once for each room.
const roomPeople = `(SELECT wedding_id, guest_id, room_id FROM wedding_room_guests
	UNION SELECT wedding_id, guest_id, room_id FROM wedding_room_turns WHERE room_id IS NOT NULL)`

// roomSide is the side a room r is used by: "bride" or "groom" when only that
// side's guests are in it, or "" when it is empty, shared or has no side known.
const roomSide = `COALESCE((SELECT CASE WHEN bool_or(lower(sg.side) = 'bride') AND NOT bool_or(lower(sg.side) = 'groom') THEN 'bride'
		WHEN bool_or(lower(sg.side) = 'groom') AND NOT bool_or(lower(sg.side) = 'bride') THEN 'groom' END
	FROM ` + roomPeople + ` rg JOIN wedding_guests sg ON sg.wedding_id = rg.wedding_id AND sg.id = rg.guest_id
	WHERE rg.wedding_id = r.wedding_id AND rg.room_id = r.id), '')`

// fitRooms moves the plan into booked hotel rooms: each planned room with
// guests, largest first, takes the smallest empty booked room that has a bed
// for everyone, is booked on the nights its guests gave, and is for them. The
// planned room keeps its name and guests and takes the booked room's details;
// the empty booked room goes. Rooms for a group come before those for anyone,
// and one side never takes the other's. A room for both sides, or with no side
// known, may take a side's room when none for anyone is left. It returns how
// many rooms fitted, the guest counts of those that didn't, and how many of
// those would have fitted but for the nights.
func (s *workspaceStore) fitRooms(ctx context.Context, wedding, actor string) (int, []int, int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, nil, 0, err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return 0, nil, 0, err
	}
	type planned struct {
		id, side, arrive, leave string
		guests                  int
		// Guest List labels that everyone in the room has, in lower case.
		labels []string
	}
	type slot struct {
		id, group, checkIn, checkOut string
		beds                         int
	}
	rooms, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, room *planned) error {
		var labels []byte
		if err := rows.Scan(&room.id, &room.side, &room.guests, &room.arrive, &room.leave, &labels); err != nil {
			return err
		}
		return json.Unmarshal(labels, &room.labels)
	}, `WITH turns AS MATERIALIZED (SELECT * FROM wedding_room_stays WHERE wedding_id = $1)
		SELECT r.id, `+roomSide+`, stay.guests, stay.arrive, stay.leave, COALESCE((SELECT jsonb_agg(shared.name) FROM (
				SELECT lower(l.name) AS name FROM `+roomPeople+` rg
				JOIN wedding_guest_label_assignments gl ON gl.wedding_id = rg.wedding_id AND gl.guest_id = rg.guest_id
				JOIN wedding_guest_labels l ON l.wedding_id = gl.wedding_id AND l.id = gl.label_id
				WHERE rg.wedding_id = r.wedding_id AND rg.room_id = r.id GROUP BY l.id, l.name HAVING count(*) = stay.guests) shared), '[]'::jsonb)
		FROM wedding_rooms r CROSS JOIN LATERAL (SELECT count(DISTINCT g.id)::int AS guests,
				COALESCE(min(COALESCE(rg.from_night, g.arrival_date - CASE WHEN g.arrival_time < '06:00' AND EXISTS (SELECT 1 FROM wedding_room_rules
					WHERE wedding_id = r.wedding_id AND hold_early) THEN 1 ELSE 0 END))::text, '') AS arrive, COALESCE(max(COALESCE(rg.until_night, g.departure_date))::text, '') AS leave
			FROM turns rg JOIN wedding_guests g ON g.wedding_id = rg.wedding_id AND g.id = rg.guest_id
			WHERE rg.wedding_id = r.wedding_id AND rg.room_id = r.id) stay
		WHERE r.wedding_id = $1 AND r.hotel_id IS NULL AND stay.guests > 0
		ORDER BY stay.guests DESC, r.position, r.id`, wedding)
	if err != nil {
		return 0, nil, 0, err
	}
	free, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, room *slot) error {
		return rows.Scan(&room.id, &room.beds, &room.group, &room.checkIn, &room.checkOut)
	}, `SELECT r.id, r.beds, r.for_group, COALESCE(COALESCE(r.check_in, h.check_in)::text, ''),
			COALESCE(COALESCE(r.check_out, h.check_out)::text, '') FROM wedding_rooms r
		JOIN wedding_hotels h ON h.wedding_id = r.wedding_id AND h.id = r.hotel_id
		WHERE r.wedding_id = $1 AND NOT EXISTS (SELECT 1 FROM `+roomPeople+` g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)
		ORDER BY r.beds, h.position, r.position, r.id`, wedding)
	if err != nil {
		return 0, nil, 0, err
	}
	// rank is how well a booked room suits a planned one, 0 best, or -1 when it is for others.
	rank := func(room planned, slot slot) int {
		switch side := slot.group == "bride" || slot.group == "groom"; {
		case slot.group == "":
			return 2
		case side && slot.group == room.side:
			return 1
		case side && room.side == "":
			return 3
		case !side && slices.Contains(room.labels, strings.ToLower(slot.group)):
			return 0
		}
		return -1
	}
	onNights := func(room planned, slot slot) bool {
		return (slot.checkIn == "" || ((room.arrive == "" || slot.checkIn <= room.arrive) && (room.leave == "" || slot.checkIn < room.leave))) &&
			(slot.checkOut == "" || ((room.leave == "" || room.leave <= slot.checkOut) && (room.arrive == "" || room.arrive < slot.checkOut)))
	}
	fitted, left, nights := 0, []int{}, 0
	for _, room := range rooms {
		best, otherNights := -1, false
		for index, slot := range free {
			if slot.beds < room.guests || rank(room, slot) < 0 {
				continue
			}
			if !onNights(room, slot) {
				otherNights = true
			} else if best < 0 || rank(room, slot) < rank(room, free[best]) {
				best = index
			}
		}
		if best < 0 {
			left = append(left, room.guests)
			if otherNights {
				nights++
			}
			continue
		}
		// The planned room takes the booked room's place, and the booked room goes.
		if _, err := tx.ExecContext(ctx, `UPDATE wedding_rooms r SET hotel_id = b.hotel_id, beds = b.beds, number = b.number, position = b.position,
			status = b.status, managed_by = b.managed_by, rate_paise = b.rate_paise, for_group = b.for_group, check_in = b.check_in, check_out = b.check_out
			FROM wedding_rooms b WHERE r.wedding_id = $1 AND r.id = $2 AND b.wedding_id = $1 AND b.id = $3`, wedding, room.id, free[best].id); err != nil {
			return 0, nil, 0, err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1 AND id = $2", wedding, free[best].id); err != nil {
			return 0, nil, 0, err
		}
		free = slices.Delete(free, best, best+1)
		fitted++
	}
	return fitted, left, nights, tx.Commit()
}

// importableRooms counts rooms in the older Accommodation list not yet
// brought into the planner.
func (s *workspaceStore) importableRooms(ctx context.Context, wedding string) (int, error) {
	var count int
	err := s.db.QueryRowContext(ctx, `SELECT count(*) FROM wedding_logistics_records l WHERE l.wedding_id = $1
		AND l.section_name = $2 AND NOT EXISTS (SELECT 1 FROM wedding_rooms r WHERE r.wedding_id = l.wedding_id AND r.source_record = l.id)`,
		wedding, roomSection).Scan(&count)
	return count, err
}

// importRoomList brings the older Accommodation list into the planner, once
// per row: its hotels (by saved place, or by name), and each row as a room
// in its hotel with its number, room type and guests. A guest already in a
// room stays where they are. Check-in and check-out become the hotel's
// earliest and latest dates. The older list itself is left as it is.
func (s *workspaceStore) importRoomList(ctx context.Context, wedding, actor string) (int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return 0, err
	}
	type listRow struct {
		id, place, placeName string
		row                  importRow
	}
	rows, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, record *listRow) error {
		var payload []byte
		if err := rows.Scan(&record.id, &record.place, &record.placeName, &payload); err != nil {
			return err
		}
		return json.Unmarshal(payload, &record.row)
	}, `SELECT l.id, COALESCE(l.place_id::text, ''), COALESCE(p.name, ''), l.payload FROM wedding_logistics_records l
		LEFT JOIN wedding_places p ON p.wedding_id = l.wedding_id AND p.id = l.place_id
		WHERE l.wedding_id = $1 AND l.section_name = $2
		AND NOT EXISTS (SELECT 1 FROM wedding_rooms r WHERE r.wedding_id = l.wedding_id AND r.source_record = l.id)
		ORDER BY NULLIF((l.payload->>'number')::int, 0) NULLS LAST, l.id`, wedding, roomSection)
	if err != nil {
		return 0, err
	}
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM wedding_rooms WHERE wedding_id = $1", wedding).Scan(&count); err != nil {
		return 0, err
	}
	if count+len(rows) > maxRooms {
		return 0, errWorkspaceInput
	}
	value := func(row importRow, index int) string {
		if index < len(row.Values) {
			return strings.TrimSpace(row.Values[index])
		}
		return ""
	}
	hotels := make(map[string]string)
	for _, record := range rows {
		name, key := value(record.row, 0), ""
		if record.place != "" {
			name, key = record.placeName, "place:"+record.place
		} else {
			key = "name:" + strings.ToLower(name)
		}
		if name == "" {
			name, key = "Hotel to be decided", "name:"
		}
		if len([]rune(name)) > 120 {
			name = string([]rune(name)[:120])
		}
		checkIn, checkOut := value(record.row, 10), value(record.row, 11)
		if !validDay(checkIn) {
			checkIn = ""
		}
		if !validDay(checkOut) || (checkIn != "" && checkOut != "" && checkOut < checkIn) {
			checkOut = ""
		}
		hotel, known := hotels[key]
		if !known {
			// An existing hotel of the same place or name is reused.
			err := tx.QueryRowContext(ctx, `SELECT id FROM wedding_hotels WHERE wedding_id = $1
				AND (($2 <> '' AND place_id = NULLIF($2, '')::uuid) OR ($2 = '' AND place_id IS NULL AND lower(name) = lower($3)))
				ORDER BY position LIMIT 1`, wedding, record.place, name).Scan(&hotel)
			if err == sql.ErrNoRows {
				place := any(nil)
				if record.place != "" {
					place = record.place
				}
				err = tx.QueryRowContext(ctx, `INSERT INTO wedding_hotels (wedding_id, name, place_id, position)
					SELECT $1, $2, $3::uuid, COALESCE(max(position) + 1, 0) FROM wedding_hotels WHERE wedding_id = $1 RETURNING id`,
					wedding, name, place).Scan(&hotel)
			}
			if err != nil {
				return 0, err
			}
			hotels[key] = hotel
		}
		// The hotel's dates widen to cover every room brought in. Rows can
		// disagree (one only a check-in, another an earlier check-out), so
		// check-out is never before check-in.
		if _, err := tx.ExecContext(ctx, `UPDATE wedding_hotels h SET check_in = v.check_in,
			check_out = CASE WHEN v.check_out IS NULL THEN NULL ELSE GREATEST(v.check_out, COALESCE(v.check_in, v.check_out)) END
			FROM (SELECT id,
				CASE WHEN $3 = '' THEN check_in ELSE LEAST(COALESCE(check_in, $3::date), $3::date) END AS check_in,
				CASE WHEN $4 = '' THEN check_out ELSE GREATEST(COALESCE(check_out, $4::date), $4::date) END AS check_out
				FROM wedding_hotels WHERE wedding_id = $1 AND id = $2) v
			WHERE h.wedding_id = $1 AND h.id = v.id`, wedding, hotel, checkIn, checkOut); err != nil {
			return 0, err
		}
		var guests []string
		seen := make(map[string]bool)
		for column := 3; column <= 6; column++ {
			workbookID := strings.TrimSpace(record.row.Guests[column])
			if workbookID == "" || seen[workbookID] {
				continue
			}
			seen[workbookID] = true
			var guest string
			err := tx.QueryRowContext(ctx, `SELECT g.id FROM wedding_guests g WHERE g.wedding_id = $1 AND g.workbook_id = $2
				AND NOT EXISTS (SELECT 1 FROM `+roomPeople+` r WHERE r.wedding_id = g.wedding_id AND r.guest_id = g.id)`,
				wedding, workbookID).Scan(&guest)
			if err == sql.ErrNoRows {
				continue
			}
			if err != nil {
				return 0, err
			}
			guests = append(guests, guest)
		}
		number := value(record.row, 1)
		if len([]rune(number)) > 20 {
			number = string([]rune(number)[:20])
		}
		beds := max(listRoomBeds[strings.ToLower(value(record.row, 2))], len(guests), 1)
		label := "Room " + number
		if number == "" {
			label = roomKind(beds) + " room"
		}
		if len([]rune(label)) > 60 {
			label = string([]rune(label)[:60])
		}
		// The older list's status: Confirmed stays confirmed; anything else
		// that was filled in (Pending, Requested…) is tentative.
		status := strings.ToLower(value(record.row, 13))
		switch status {
		case "", "confirmed":
		case "cancelled", "canceled":
			status = ""
		default:
			status = "tentative"
		}
		managedBy := value(record.row, 12)
		if len([]rune(managedBy)) > 120 {
			managedBy = string([]rune(managedBy)[:120])
		}
		var room string
		if err := tx.QueryRowContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position, hotel_id, number, source_record, status, managed_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, wedding, label, beds, count, hotel, number, record.id, status, managedBy).Scan(&room); err != nil {
			return 0, err
		}
		count++
		for _, guest := range guests {
			if _, err := tx.ExecContext(ctx, `INSERT INTO wedding_room_guests (wedding_id, guest_id, room_id) VALUES ($1, $2, $3)`,
				wedding, guest, room); err != nil {
				return 0, err
			}
		}
	}
	return len(rows), tx.Commit()
}
