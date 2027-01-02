package workspace

import (
	"context"
	"database/sql"
	"slices"
)

// Guests who change rooms during their stay. Everyone else has one room for
// all their nights, and no rows in wedding_room_turns.

// roomTurn is the room a guest has from a night on, until their next turn.
// From is "" for the start of their stay, and Room is "" for no room.
type roomTurn struct {
	From string `json:"from"`
	Room string `json:"room"`
}

// guestTurns is a change to a guest's rooms, night by night. Was is what the
// browser saw: both begin with the room at the start of the stay.
type guestTurns struct {
	Guest    string
	Was, Now []roomTurn
}

const maxTurns = 60

// listTurns gives the later rooms of every guest who changes rooms, by guest.
func (s *workspaceStore) listTurns(ctx context.Context, wedding string) (map[string][]roomTurn, error) {
	return readTurns(ctx, s.db, wedding, "")
}

func readTurns(ctx context.Context, db workspaceRowsQueryer, wedding, guest string) (map[string][]roomTurn, error) {
	type row struct {
		guest string
		roomTurn
	}
	rows, err := queryWorkspace(ctx, db, func(rows *sql.Rows, item *row) error {
		return rows.Scan(&item.guest, &item.From, &item.Room)
	}, `SELECT guest_id, from_night::text, COALESCE(room_id::text, '') FROM wedding_room_turns
		WHERE wedding_id = $1 AND ($2 = '' OR guest_id::text = $2) ORDER BY guest_id, from_night`, wedding, guest)
	if err != nil {
		return nil, err
	}
	turns := make(map[string][]roomTurn)
	for _, item := range rows {
		turns[item.guest] = append(turns[item.guest], item.roomTurn)
	}
	return turns, nil
}

// validTurns says whether turns begin with the start of the stay and go on in order of date.
func validTurns(turns []roomTurn, room func(string) bool) bool {
	if len(turns) == 0 || len(turns) > maxTurns || turns[0].From != "" {
		return false
	}
	for index, turn := range turns {
		if !room(turn.Room) || (index > 0 && (turn.From == "" || !validDay(turn.From) || turn.From <= turns[index-1].From)) {
			return false
		}
	}
	return true
}

// saveTurns gives guests their rooms night by night, and returns the room it
// added when one of them is "new". It is refused with errRoomGuestsChanged
// when a guest's rooms aren't what the browser saw. A room left empty goes if
// it was planned outside any hotel, and otherwise loses a name taken from its
// guests. The wedding must be locked by lockOrganizedWedding.
func saveTurns(ctx context.Context, tx *sql.Tx, wedding string, turns []guestTurns, beds int) (string, error) {
	seen, adding := make(map[string]bool), false
	for _, change := range turns {
		known := func(room string) bool { return room == "" || workspaceUUID.MatchString(room) }
		if !workspaceUUID.MatchString(change.Guest) || seen[change.Guest] || !validTurns(change.Was, known) ||
			!validTurns(change.Now, func(room string) bool { return known(room) || room == "new" }) {
			return "", errWorkspaceInput
		}
		seen[change.Guest] = true
		adding = adding || slices.ContainsFunc(change.Now, func(turn roomTurn) bool { return turn.Room == "new" })
	}
	left := make(map[string]func() error)
	for _, change := range turns {
		saved, err := readTurns(ctx, tx, wedding, change.Guest)
		if err != nil {
			return "", err
		}
		var first string
		if err := tx.QueryRowContext(ctx, "SELECT COALESCE((SELECT room_id::text FROM wedding_room_guests WHERE wedding_id = $1 AND guest_id = $2), '')",
			wedding, change.Guest).Scan(&first); err != nil {
			return "", err
		}
		if !slices.Equal(append([]roomTurn{{Room: first}}, saved[change.Guest]...), change.Was) {
			return "", errRoomGuestsChanged
		}
		for _, turn := range change.Was {
			if _, done := left[turn.Room]; done || turn.Room == "" {
				continue
			}
			if left[turn.Room], err = plainRoomLabel(ctx, tx, wedding, turn.Room); err != nil {
				return "", err
			}
		}
	}
	added := ""
	if adding {
		var err error
		if added, err = addRoom(ctx, tx, wedding, beds); err != nil {
			return "", err
		}
	}
	for _, change := range turns {
		for _, table := range []string{"wedding_room_guests", "wedding_room_turns"} {
			if _, err := tx.ExecContext(ctx, "DELETE FROM "+table+" WHERE wedding_id = $1 AND guest_id = $2", wedding, change.Guest); err != nil {
				return "", err
			}
		}
		before := ""
		for _, turn := range change.Now {
			if turn.Room == "new" {
				turn.Room = added
			}
			if turn.Room == before {
				continue
			}
			before = turn.Room
			query, values := "INSERT INTO wedding_room_guests (wedding_id, guest_id, room_id) VALUES ($1, $2, $3)", []any{wedding, change.Guest, turn.Room}
			if turn.From != "" {
				query, values = "INSERT INTO wedding_room_turns (wedding_id, guest_id, room_id, from_night) VALUES ($1, $2, NULLIF($3, '')::uuid, $4)", append(values, turn.From)
			}
			// A guest or room removed meanwhile, or of another wedding, fails the foreign key.
			if _, err := tx.ExecContext(ctx, query, values...); err != nil {
				return "", errRoomGuestsChanged
			}
		}
	}
	for room, plain := range left {
		var used bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM "+roomPeople+" people WHERE wedding_id = $1 AND room_id = $2)", wedding, room).Scan(&used); err != nil {
			return "", err
		}
		if used {
			continue
		}
		if err := plain(); err != nil {
			return "", err
		}
		if err := dropUnused(ctx, tx, wedding, room); err != nil {
			return "", err
		}
	}
	return added, nil
}

// dropUnused removes a room planned outside any hotel when no one is in it on any night.
func dropUnused(ctx context.Context, tx *sql.Tx, wedding, room string) error {
	_, err := tx.ExecContext(ctx, `DELETE FROM wedding_rooms WHERE wedding_id = $1 AND id = $2 AND hotel_id IS NULL
		AND NOT EXISTS (SELECT 1 FROM `+roomPeople+` people WHERE wedding_id = $1 AND room_id = $2)`, wedding, room)
	return err
}

// leaveRoom takes everyone out of a room. On those nights they have no room,
// while their rooms on other nights stay.
func leaveRoom(ctx context.Context, tx *sql.Tx, wedding, room string) error {
	if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_room_guests WHERE wedding_id = $1 AND room_id = $2", wedding, room); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, "UPDATE wedding_room_turns SET room_id = NULL WHERE wedding_id = $1 AND room_id = $2", wedding, room)
	return err
}

// turnStart and turnEnd are the first night and the leaving day of a row of
// wedding_room_stays rs, kept within the guest's own stay; NULL when neither
// says. The night before an arrival in the early hours counts when they have
// this room for that night alone.
const (
	turnStart = `CASE WHEN rs.until_night <= g.arrival_date THEN rs.until_night - 1 ELSE GREATEST(rs.from_night, g.arrival_date) END`
	turnEnd   = `LEAST(rs.until_night, g.departure_date)`
)

// nightsIn is the part of a guest's stay that a row of wedding_room_stays rs
// covers: false for a turn that is over before they arrive or starts once they have left.
const nightsIn = `(rs.until_night IS NULL OR g.arrival_date IS NULL OR rs.until_night > g.arrival_date - CASE WHEN g.arrival_time < '06:00' THEN 1 ELSE 0 END)
	AND (rs.from_night IS NULL OR g.departure_date IS NULL OR rs.from_night < GREATEST(g.departure_date, g.arrival_date + 1))`
