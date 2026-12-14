package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"sort"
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

type hotelInput struct {
	ID       string
	Name     string
	PlaceID  string
	CheckIn  string
	CheckOut string
	// Add books more rooms: beds per room ("1" to "12") to how many.
	Add map[string]int
	// Rates sets the rate per night in paise for the hotel's rooms of a
	// size, new and existing: beds per room to rate.
	Rates  map[string]int64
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

// saveHotel adds or edits a hotel and books more rooms in it, or removes it.
// Removing a hotel keeps its rooms that have guests, as planned rooms with
// no hotel, and drops its empty rooms.
func (s *workspaceStore) saveHotel(ctx context.Context, wedding, actor string, input hotelInput) (string, error) {
	adding := 0
	for beds, count := range input.Add {
		if _, err := parseBeds(beds); err != nil || count < 0 || count > maxRooms {
			return "", errWorkspaceInput
		}
		adding += count
	}
	for beds, rate := range input.Rates {
		if _, err := parseBeds(beds); err != nil || rate < 0 || rate > 100000000 {
			return "", errWorkspaceInput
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
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM wedding_rooms WHERE wedding_id = $1", wedding).Scan(&count); err != nil {
		return "", err
	}
	if count+adding > maxRooms {
		return "", errWorkspaceInput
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
	sizes := make([]int, 0, len(input.Add))
	for beds := range input.Add {
		size, _ := parseBeds(beds)
		sizes = append(sizes, size)
	}
	sort.Ints(sizes)
	for _, size := range sizes {
		kind := roomKind(size)
		// New rooms are numbered on from the hotel's rooms of the same kind: Double 1, Double 2…
		var existing int
		if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM wedding_rooms WHERE wedding_id = $1 AND hotel_id = $2 AND beds = $3`,
			wedding, id, size).Scan(&existing); err != nil {
			return "", err
		}
		for index := 0; index < input.Add[fmt.Sprint(size)]; index++ {
			if _, err := tx.ExecContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position, hotel_id)
				VALUES ($1, $2, $3, $4, $5)`, wedding, fmt.Sprintf("%s %d", kind, existing+index+1), size, count, id); err != nil {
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

func parseBeds(value string) (int, error) {
	var beds int
	if _, err := fmt.Sscanf(value, "%d", &beds); err != nil || fmt.Sprint(beds) != value || beds < 1 || beds > 12 {
		return 0, errWorkspaceInput
	}
	return beds, nil
}

// fitRooms moves the plan into booked hotel rooms: each planned room with
// guests, largest first, takes the smallest empty booked room that has a bed
// for everyone. The planned room keeps its name and guests and takes the
// booked room's hotel, beds and number; the empty booked room goes. It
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
		id     string
		guests int
	}
	type slot struct {
		id, hotel, number, status, managedBy string
		beds, position                       int
		rate                                 int64
	}
	rooms, err := queryWorkspace(ctx, tx, func(rows *sql.Rows, room *planned) error {
		return rows.Scan(&room.id, &room.guests)
	}, `SELECT r.id, (SELECT count(*) FROM wedding_room_guests g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id)::int AS guests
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
	fitted, left := 0, []int{}
	for _, room := range rooms {
		index := sort.Search(len(free), func(i int) bool { return free[i].beds >= room.guests })
		if index == len(free) {
			left = append(left, room.guests)
			continue
		}
		target := free[index]
		free = append(free[:index], free[index+1:]...)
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
