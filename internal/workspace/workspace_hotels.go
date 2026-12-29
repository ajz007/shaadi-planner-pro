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
	// BrideRooms is how many of the rooms here are the bride's side's; the
	// rest are the groom's side's. It is null when the hotel isn't split.
	BrideRooms *int `json:"brideRooms"`
}

type hotelInput struct {
	ID       string
	Name     string
	PlaceID  string
	CheckIn  string
	CheckOut string
	// Add books more rooms: beds per room ("1" to "12") to how many.
	Add map[string]int
	// Rooms sets how many rooms of a size an existing hotel has in all: beds
	// per room to how many. Sizes left out keep their rooms.
	Rooms map[string]int
	// Rates sets the rate per night in paise for the hotel's rooms of a
	// size, new and existing: beds per room to rate.
	Rates  map[string]int64
	Remove bool
	// ShowGuests changes only when sent.
	ShowGuests *bool
	// BrideRooms changes only when sent; -1 stops splitting the hotel.
	BrideRooms *int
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
		return rows.Scan(&hotel.ID, &hotel.Name, &hotel.PlaceID, &hotel.CheckIn, &hotel.CheckOut, &hotel.ShowGuests, &hotel.BrideRooms)
	}, `SELECT h.id, COALESCE(p.name, h.name), COALESCE(h.place_id::text, ''), COALESCE(h.check_in::text, ''), COALESCE(h.check_out::text, ''),
			h.show_guests, h.bride_rooms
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
	for _, counts := range []map[string]int{input.Add, input.Rooms} {
		for beds, count := range counts {
			if _, err := parseBeds(beds); err != nil || count < 0 || count > maxRooms {
				return "", errWorkspaceInput
			}
		}
	}
	if len(input.Rooms) > 0 && (input.ID == "" || len(input.Add) > 0) {
		return "", errWorkspaceInput
	}
	for beds, rate := range input.Rates {
		if _, err := parseBeds(beds); err != nil || rate < 0 || rate > 100000000 {
			return "", errWorkspaceInput
		}
	}
	if input.BrideRooms != nil && (*input.BrideRooms < -1 || *input.BrideRooms > maxRooms) {
		return "", errWorkspaceInput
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
			AND NOT EXISTS (SELECT 1 FROM wedding_room_guests g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)`, wedding, id); err != nil {
			return "", err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE wedding_rooms SET hotel_id = NULL, number = '' WHERE wedding_id = $1 AND hotel_id = $2`, wedding, id); err != nil {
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
	bride := any(nil)
	if input.BrideRooms != nil {
		bride = *input.BrideRooms
	}
	// A place from another wedding fails the foreign key.
	if id == "" {
		err = tx.QueryRowContext(ctx, `INSERT INTO wedding_hotels (wedding_id, name, place_id, check_in, check_out, position, show_guests, bride_rooms)
			SELECT $1, $2, $3::uuid, NULLIF($4, '')::date, NULLIF($5, '')::date, COALESCE(max(position) + 1, 0), COALESCE($6::boolean, false), NULLIF($7::int, -1)
			FROM wedding_hotels WHERE wedding_id = $1 RETURNING id`,
			wedding, strings.TrimSpace(input.Name), place, input.CheckIn, input.CheckOut, show, bride).Scan(&id)
	} else {
		err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE wedding_hotels SET name = $3, place_id = $4::uuid,
			check_in = NULLIF($5, '')::date, check_out = NULLIF($6, '')::date, show_guests = COALESCE($7::boolean, show_guests),
			bride_rooms = CASE WHEN $8::int IS NULL THEN bride_rooms ELSE NULLIF($8::int, -1) END
			WHERE wedding_id = $1 AND id = $2 RETURNING id`,
			wedding, id, strings.TrimSpace(input.Name), place, input.CheckIn, input.CheckOut, show, bride), &id)
	}
	if err == errWorkspaceNotFound {
		return "", err
	} else if err != nil {
		return "", errWorkspaceInput
	}
	add := make(map[int]int)
	for beds, rooms := range input.Add {
		size, _ := parseBeds(beds)
		add[size] = rooms
	}
	if len(input.Rooms) > 0 {
		if add, err = resizeHotelRooms(ctx, tx, wedding, id, input.Rooms); err != nil {
			return "", err
		}
	}
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM wedding_rooms WHERE wedding_id = $1", wedding).Scan(&count); err != nil {
		return "", err
	}
	adding := 0
	for _, rooms := range add {
		adding += rooms
	}
	if count+adding > maxRooms {
		return "", errWorkspaceInput
	}
	for _, size := range slices.Sorted(maps.Keys(add)) {
		for range add[size] {
			label, err := nextRoomLabel(ctx, tx, wedding, id, size)
			if err != nil {
				return "", err
			}
			if _, err := tx.ExecContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position, hotel_id)
				VALUES ($1, $2, $3, $4, $5)`, wedding, label, size, count, id); err != nil {
				return "", err
			}
			count++
		}
	}
	for beds, rate := range input.Rates {
		size, _ := parseBeds(beds)
		if _, err := tx.ExecContext(ctx, `UPDATE wedding_rooms SET rate_paise = $4 WHERE wedding_id = $1 AND hotel_id = $2 AND beds = $3`,
			wedding, id, size, rate); err != nil {
			return "", err
		}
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

// resizeHotelRooms brings a hotel's rooms to the wanted number of each size.
// Rooms over the number wanted in one size become the size that is short,
// keeping their guests, number and status; empty ones still left over go. It
// returns how many rooms of each size are still to be added. A room with
// guests is never dropped: that is refused with errRoomsHaveGuests.
func resizeHotelRooms(ctx context.Context, tx *sql.Tx, wedding, hotel string, wanted map[string]int) (map[int]int, error) {
	type hotelRoom struct {
		id, label    string
		beds, guests int
	}
	// The rooms to give up first come first: empty, with the fewest details, newest.
	rooms, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, room *hotelRoom) error {
		return rows.Scan(&room.id, &room.label, &room.beds, &room.guests)
	}, `SELECT r.id, r.label, r.beds, (SELECT count(*) FROM wedding_room_guests g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)::int AS guests
		FROM wedding_rooms r WHERE r.wedding_id = $1 AND r.hotel_id = $2
		ORDER BY guests, (r.number <> '')::int + (r.status <> '')::int + (r.managed_by <> '')::int, r.position DESC, r.id`, wedding, hotel)
	if err != nil {
		return nil, err
	}
	have := make(map[int]int)
	for _, room := range rooms {
		have[room.beds]++
	}
	over, short, missing := make(map[int]int), make(map[int]int), 0
	for beds, count := range wanted {
		size, _ := parseBeds(beds)
		if count < have[size] {
			over[size] = have[size] - count
		} else if count > have[size] {
			short[size] = count - have[size]
			missing += short[size]
		}
	}
	var spare []hotelRoom
	for _, room := range rooms {
		if over[room.beds] > 0 {
			over[room.beds]--
			spare = append(spare, room)
		}
	}
	// The fullest spare rooms are resized; the rest are dropped.
	drop := max(0, len(spare)-missing)
	for _, room := range spare[:drop] {
		if room.guests > 0 {
			return nil, errRoomsHaveGuests
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1 AND id = $2", wedding, room.id); err != nil {
			return nil, err
		}
	}
	for index := len(spare) - 1; index >= drop; index-- {
		room := spare[index]
		// The fullest room takes the largest size that is short.
		size := slices.Max(slices.Collect(maps.Keys(short)))
		if short[size]--; short[size] == 0 {
			delete(short, size)
		}
		label := room.label
		// A room still named after its old size takes a name for the new one.
		if number, ok := strings.CutPrefix(label, roomKind(room.beds)+" "); ok && number != "" && strings.Trim(number, "0123456789") == "" {
			if label, err = nextRoomLabel(ctx, tx, wedding, hotel, size); err != nil {
				return nil, err
			}
		}
		// Its rate was for the old size; the new size's rate is set with the hotel.
		if _, err := tx.ExecContext(ctx, `UPDATE wedding_rooms SET beds = $3, label = $4, rate_paise = 0 WHERE wedding_id = $1 AND id = $2`,
			wedding, room.id, size, label); err != nil {
			return nil, err
		}
	}
	return short, nil
}

func parseBeds(value string) (int, error) {
	var beds int
	if _, err := fmt.Sscanf(value, "%d", &beds); err != nil || fmt.Sprint(beds) != value || beds < 1 || beds > 12 {
		return 0, errWorkspaceInput
	}
	return beds, nil
}

// roomSide is the side a room r is used by: "bride" or "groom" when only that
// side's guests are in it, or "" when it is empty, shared or has no side known.
const roomSide = `COALESCE((SELECT CASE WHEN bool_or(lower(sg.side) = 'bride') AND NOT bool_or(lower(sg.side) = 'groom') THEN 'bride'
		WHEN bool_or(lower(sg.side) = 'groom') AND NOT bool_or(lower(sg.side) = 'bride') THEN 'groom' END
	FROM wedding_room_guests rg JOIN wedding_guests sg ON sg.wedding_id = rg.wedding_id AND sg.id = rg.guest_id
	WHERE rg.wedding_id = r.wedding_id AND rg.room_id = r.id), '')`

// fitRooms moves the plan into booked hotel rooms: each planned room with
// guests, largest first, takes the smallest empty booked room that has a bed
// for everyone. The planned room keeps its name and guests and takes the
// booked room's hotel, beds and number; the empty booked room goes. In a
// hotel split between the sides, one side's rooms never take more than its
// share; a room for both sides, or with no side known, may go anywhere. It
// returns how many rooms fitted, and the guest counts of those that didn't.
func (s *workspaceStore) fitRooms(ctx context.Context, wedding, actor string) (int, []int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, nil, err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return 0, nil, err
	}
	type planned struct {
		id, side string
		guests   int
	}
	type slot struct {
		id, hotel, number, status, managedBy string
		beds, position                       int
		rate                                 int64
	}
	rooms, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, room *planned) error {
		return rows.Scan(&room.id, &room.side, &room.guests)
	}, `SELECT r.id, `+roomSide+`, (SELECT count(*) FROM wedding_room_guests g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)::int AS guests
		FROM wedding_rooms r WHERE r.wedding_id = $1 AND r.hotel_id IS NULL
		AND EXISTS (SELECT 1 FROM wedding_room_guests g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)
		ORDER BY guests DESC, r.position, r.id`, wedding)
	if err != nil {
		return 0, nil, err
	}
	free, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, room *slot) error {
		return rows.Scan(&room.id, &room.hotel, &room.number, &room.beds, &room.position, &room.status, &room.managedBy, &room.rate)
	}, `SELECT r.id, r.hotel_id::text, r.number, r.beds, r.position, r.status, r.managed_by, r.rate_paise FROM wedding_rooms r
		JOIN wedding_hotels h ON h.wedding_id = r.wedding_id AND h.id = r.hotel_id
		WHERE r.wedding_id = $1 AND NOT EXISTS (SELECT 1 FROM wedding_room_guests g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)
		ORDER BY r.beds, h.position, r.position, r.id`, wedding)
	if err != nil {
		return 0, nil, err
	}
	type share struct{ hotel, side string }
	type sideRooms struct {
		share
		free int
	}
	shares, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, row *sideRooms) error {
		return rows.Scan(&row.hotel, &row.side, &row.free)
	}, `WITH booked AS (SELECT h.id, h.bride_rooms, `+roomSide+` AS side FROM wedding_hotels h
			JOIN wedding_rooms r ON r.wedding_id = h.wedding_id AND r.hotel_id = h.id WHERE h.wedding_id = $1 AND h.bride_rooms IS NOT NULL)
		SELECT id::text, 'bride', (LEAST(bride_rooms, count(*)) - count(*) FILTER (WHERE side = 'bride'))::int FROM booked GROUP BY id, bride_rooms
		UNION ALL
		SELECT id::text, 'groom', (GREATEST(count(*) - bride_rooms, 0) - count(*) FILTER (WHERE side = 'groom'))::int FROM booked GROUP BY id, bride_rooms`, wedding)
	if err != nil {
		return 0, nil, err
	}
	// Rooms each side may still take, in each hotel that is split and in all of
	// them together: a side over its share in one hotel has fewer left in another.
	available, overall := make(map[share]int), make(map[string]int)
	for _, row := range shares {
		available[row.share] = row.free
		overall[row.side] += row.free
	}
	fitted, left := 0, []int{}
	for _, room := range rooms {
		index := slices.IndexFunc(free, func(slot slot) bool {
			rooms, split := available[share{slot.hotel, room.side}]
			return slot.beds >= room.guests && (!split || (rooms > 0 && overall[room.side] > 0))
		})
		if index < 0 {
			left = append(left, room.guests)
			continue
		}
		target := free[index]
		free = append(free[:index], free[index+1:]...)
		if side := (share{target.hotel, room.side}); available[side] > 0 {
			available[side]--
			overall[room.side]--
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1 AND id = $2", wedding, target.id); err != nil {
			return 0, nil, err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE wedding_rooms SET hotel_id = $3::uuid, beds = $4, number = $5, position = $6,
			status = $7, managed_by = $8, rate_paise = $9 WHERE wedding_id = $1 AND id = $2`,
			wedding, room.id, target.hotel, target.beds, target.number, target.position, target.status, target.managedBy, target.rate); err != nil {
			return 0, nil, err
		}
		fitted++
	}
	return fitted, left, tx.Commit()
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
				AND NOT EXISTS (SELECT 1 FROM wedding_room_guests r WHERE r.wedding_id = g.wedding_id AND r.guest_id = g.id)`,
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
