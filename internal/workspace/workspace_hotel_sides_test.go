package workspace

import (
	"context"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
)

// Booked rooms can be for one side or a group, and for some nights only; fitting
// the plan then keeps to both.
func TestHotelSides(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	var owner string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
		VALUES ($1, 'Hotel sides test') RETURNING id`, "hotel-sides-test:"+workspaceSecret()).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	wedding, err := store.createWedding(ctx, owner, "Hotel sides wedding", "2027-12-01", "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE id = $1", owner); err != nil {
			t.Error(err)
		}
	}()
	type party struct{ side, label, arrive, leave string }
	plan := func(parties ...party) {
		t.Helper()
		var rooms []plannedRoom
		for index, party := range parties {
			var guest string
			if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household, side, arrival_date, departure_date)
				VALUES ($1, 'G' || gen_random_uuid(), 'Guest', '', $2, NULLIF($3, '')::date, NULLIF($4, '')::date) RETURNING id`,
				wedding, party.side, party.arrive, party.leave).Scan(&guest); err != nil {
				t.Fatal(err)
			}
			if party.label != "" {
				if _, err := store.db.ExecContext(ctx, `WITH label AS (INSERT INTO wedding_guest_labels (wedding_id, name) VALUES ($1, $2)
					ON CONFLICT (wedding_id, lower(name)) DO UPDATE SET name = excluded.name RETURNING id)
					INSERT INTO wedding_guest_label_assignments (wedding_id, guest_id, label_id) SELECT $1, $3, id FROM label`, wedding, party.label, guest); err != nil {
					t.Fatal(err)
				}
			}
			rooms = append(rooms, plannedRoom{Label: "Party " + string(rune('1'+index)), Beds: 2, Guests: []string{guest}})
		}
		if err := store.replaceRooms(ctx, wedding, owner, rooms); err != nil {
			t.Fatal(err)
		}
	}
	list := func() map[string]plannedRoom {
		t.Helper()
		rooms, err := store.listRooms(ctx, wedding, owner)
		if err != nil {
			t.Fatal(err)
		}
		byLabel := make(map[string]plannedRoom)
		for _, room := range rooms {
			// A room emptied by a new plan keeps its old name: the one in use counts.
			if len(byLabel[room.Label].Guests) == 0 {
				byLabel[room.Label] = room
			}
		}
		return byLabel
	}
	fit := func(want int, wantLeft []int, wantNights int) {
		t.Helper()
		if fitted, left, nights, err := store.fitRooms(ctx, wedding, owner); err != nil || fitted != want || !slices.Equal(left, wantLeft) || nights != wantNights {
			t.Fatalf("fit: %d fitted, left %v, %d for other nights, %v; want %d, %v, %d", fitted, left, nights, err, want, wantLeft, wantNights)
		}
	}
	doubles := func(group, checkIn, checkOut string) roomSetKey {
		return roomSetKey{Beds: 2, For: group, CheckIn: checkIn, CheckOut: checkOut}
	}
	input := hotelInput{Name: "Beach Resort", CheckIn: "2027-11-30", CheckOut: "2027-12-03"}
	save := func(sets ...roomSet) {
		t.Helper()
		input.Sets = sets
		input = asOpened(t, store, wedding, owner, input)
		if input.ID, err = store.saveHotel(ctx, wedding, owner, input); err != nil {
			t.Fatal(err)
		}
	}
	// For anyone: one side may take every room.
	anyone := doubles("", "", "")
	save(roomSet{roomSetKey: anyone, Count: 4})
	bride, groom, both := party{side: "Bride"}, party{side: "Groom"}, party{side: "Both"}
	plan(bride, groom, groom, groom)
	fit(4, []int{}, 0)
	// One of the four becomes the bride's side's, the one she is using, and the rest the groom's.
	save(roomSet{roomSetKey: doubles("Bride", "", ""), Count: 1}, roomSet{roomSetKey: doubles("groom", "", ""), Count: 3, Was: &roomCount{roomSetKey: anyone}})
	if rooms := list(); len(rooms) != 4 || rooms["Party 1"].For != "bride" || rooms["Party 2"].For != "groom" || len(rooms["Party 1"].Guests) != 1 {
		t.Fatalf("after dividing the hotel: %+v", rooms)
	}
	brides, grooms := doubles("bride", "", ""), doubles("groom", "", "")
	// The second bride's room waits though there are empty rooms; the groom's and the shared room fit.
	plan(bride, bride, groom, both)
	fit(3, []int{1}, 0)
	fit(0, []int{1}, 0)
	// Rooms of a named group are for guests with that label only, and are theirs before any other.
	crew := doubles("Band & crew", "", "")
	save(roomSet{roomSetKey: brides, Count: 1, Was: &roomCount{roomSetKey: brides}}, roomSet{roomSetKey: grooms, Count: 3, Was: &roomCount{roomSetKey: grooms}}, roomSet{roomSetKey: crew, Count: 1})
	fit(0, []int{1}, 0)
	plan(party{side: "Groom", label: "band & CREW"})
	fit(1, []int{}, 0)
	if room := list()["Party 1"]; room.For != "Band & crew" {
		t.Fatalf("the band's room: %+v", room)
	}
	// A room is taken only by guests staying on its nights.
	late := doubles("bride", "2027-12-01", "2027-12-02")
	save(roomSet{roomSetKey: late, Count: 1, Was: &roomCount{roomSetKey: brides}})
	plan(party{side: "Bride", arrive: "2027-11-30", leave: "2027-12-02"})
	fit(0, []int{1}, 1)
	plan(party{side: "Bride", arrive: "2027-12-02"})
	fit(0, []int{1}, 1)
	plan(party{side: "Bride", arrive: "2027-12-01", leave: "2027-12-02"})
	fit(1, []int{}, 0)
	room := list()["Party 1"]
	if room.CheckIn != "2027-12-01" || room.CheckOut != "2027-12-02" {
		t.Fatalf("a fitted room lost its nights: %+v", room)
	}
	// One room changes who it is for and its nights; out of the hotel, its nights go.
	group, day, next, none := " GROOM ", "2027-12-01", "2027-12-03", ""
	change := roomInput{Label: room.Label, Beds: 2, For: &group, CheckIn: &day, CheckOut: &next}
	if err := store.saveRoom(ctx, wedding, owner, room.ID, change); err != nil {
		t.Fatal(err)
	}
	if room = list()["Party 1"]; room.For != "groom" || room.CheckOut != next {
		t.Fatalf("after changing the room: %+v", room)
	}
	if err := store.saveRoom(ctx, wedding, owner, room.ID, roomInput{Label: room.Label, Beds: 2, Hotel: &none}); err != nil {
		t.Fatal(err)
	}
	if room = list()["Party 1"]; room.CheckIn != "" || room.CheckOut != "" || room.HotelID != "" {
		t.Fatalf("out of its hotel: %+v", room)
	}
	change.CheckOut = &day
	if err := store.saveRoom(ctx, wedding, owner, room.ID, change); !errors.Is(err, errWorkspaceInput) {
		t.Errorf("a room of no nights: got %v, want errWorkspaceInput", err)
	}
}

// A hotel divided by a number keeps that number of rooms for the bride's side.
func TestHotelSidesUpgrade(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	_, update, found := strings.Cut(roomSetsMigration, "WITH used AS")
	if !found {
		t.Fatal("the migration has no upgrade of divided hotels")
	}
	tx, err := store.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback() // everything here is undone
	var wedding, hotel string
	for _, step := range []struct {
		query  string
		args   func() []any
		target *string
	}{
		{"INSERT INTO weddings (name, wedding_date, time_zone) VALUES ('Sides', '2027-12-01', 'Asia/Kolkata') RETURNING id", func() []any { return nil }, &wedding},
		{"INSERT INTO wedding_hotels (wedding_id, name, bride_rooms) VALUES ($1, 'Divided', 3) RETURNING id", func() []any { return []any{wedding} }, &hotel},
	} {
		if err := tx.QueryRowContext(ctx, step.query, step.args()...).Scan(step.target); err != nil {
			t.Fatal(err)
		}
	}
	for position, sides := range [][]string{{"Groom"}, {}, {"Bride", "Groom"}, {"Bride"}, {"bride", "Both"}} {
		var room string
		if err := tx.QueryRowContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position, hotel_id) VALUES ($1, 'Room', 2, $2, $3) RETURNING id`,
			wedding, position, hotel).Scan(&room); err != nil {
			t.Fatal(err)
		}
		for _, side := range sides {
			if _, err := tx.ExecContext(ctx, `WITH guest AS (INSERT INTO wedding_guests (wedding_id, workbook_id, name, household, side)
				VALUES ($1, 'G' || gen_random_uuid(), 'Guest', '', $2) RETURNING id)
				INSERT INTO wedding_room_guests (wedding_id, guest_id, room_id) SELECT $1, id, $3 FROM guest`, wedding, side, room); err != nil {
				t.Fatal(err)
			}
		}
	}
	if _, err := tx.ExecContext(ctx, "WITH used AS"+update); err != nil {
		t.Fatal(err)
	}
	var groups string
	if err := tx.QueryRowContext(ctx, "SELECT string_agg(for_group, ',' ORDER BY position) FROM wedding_rooms WHERE wedding_id = $1", wedding).Scan(&groups); err != nil {
		t.Fatal(err)
	}
	if groups != "groom,bride,groom,bride,bride" {
		t.Fatalf("rooms are for %s", groups)
	}
}
