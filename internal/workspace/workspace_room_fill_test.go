package workspace

import (
	"context"
	"errors"
	"os"
	"slices"
	"testing"
	"time"
)

// A plan made in the browser is saved whole, or refused when guests were moved since.
func TestRoomFill(t *testing.T) {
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
	var owner, wedding string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
		VALUES ($1, 'Room fill test') RETURNING id`, "room-fill-test:"+workspaceSecret()).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	if wedding, err = store.createWedding(ctx, owner, "Room fill wedding", "2027-12-01", "Asia/Kolkata"); err != nil {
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
	guests := make([]string, 4)
	for index, name := range []string{"Rajiv", "Sunita", "Rohit", "Meena"} {
		if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household)
			VALUES ($1, $2, $3, 'Sharma') RETURNING id`, wedding, "G"+string(rune('1'+index)), name).Scan(&guests[index]); err != nil {
			t.Fatal(err)
		}
	}
	hotel, err := store.saveHotel(ctx, wedding, owner, hotelInput{Name: "Lake View", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 2}, Count: 2}}})
	if err != nil {
		t.Fatal(err)
	}
	planned, err := store.moveGuest(ctx, wedding, owner, guests[0], "new", 2)
	if err != nil {
		t.Fatal(err)
	}
	list := func() map[string]plannedRoom {
		t.Helper()
		rooms, err := store.listRooms(ctx, wedding, owner)
		if err != nil {
			t.Fatal(err)
		}
		byID := make(map[string]plannedRoom)
		for _, room := range rooms {
			slices.Sort(room.Guests)
			byID[room.ID] = room
		}
		return byID
	}
	var first, second string
	for id, room := range list() {
		if room.HotelID == hotel && room.Label == "Double 1" {
			first = id
		} else if room.HotelID == hotel {
			second = id
		}
	}
	if err := store.saveRoom(ctx, wedding, owner, first, roomInput{Label: "Sharma family", Beds: 2}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.moveGuest(ctx, wedding, owner, guests[1], first, 0); err != nil {
		t.Fatal(err)
	}
	// Sunita moves to the second room, Rohit and Rajiv take hers, and the planned room Rajiv left goes.
	plan := []roomChange{{ID: first, Was: guests[1:2], Guests: []string{guests[0], guests[2]}}, {ID: second, Guests: guests[1:2]}, {ID: planned, Was: guests[:1]}}
	stale := map[string][]roomChange{
		"a guest who has since had a room":   {{ID: second, Guests: []string{guests[0]}}},
		"a guest who has since left":         {{ID: second, Was: []string{guests[3]}, Guests: []string{guests[3]}}},
		"a room someone else has since used": {{ID: first, Guests: []string{guests[3]}}},
		"a room that is gone":                {{ID: guests[0], Guests: []string{guests[3]}}},
		"a guest who is gone":                {{ID: second, Guests: []string{first}}},
		"a room left out":                    plan[:2],
	}
	before := list()
	for name, changes := range stale {
		if _, err := store.changeRooms(ctx, wedding, owner, changes, nil, 0, nil); !errors.Is(err, errRoomGuestsChanged) {
			t.Errorf("%s: %v", name, err)
		}
	}
	for _, changes := range [][]roomChange{nil, {{ID: "x"}}, {{ID: second, Guests: []string{guests[3], guests[3]}}}, {{ID: second}, {ID: second}},
		{{ID: first, Was: guests[1:2], Guests: guests[3:]}, {ID: second, Guests: guests[3:]}}} {
		if _, err := store.changeRooms(ctx, wedding, owner, changes, nil, 0, nil); !errors.Is(err, errWorkspaceInput) {
			t.Errorf("rooms %+v: %v", changes, err)
		}
	}
	for id, room := range list() {
		if room.Label != before[id].Label || !slices.Equal(room.Guests, before[id].Guests) || len(list()) != 3 {
			t.Fatalf("a refused plan changed %+v to %+v", before[id], room)
		}
	}
	if _, err := store.changeRooms(ctx, wedding, owner, plan, nil, 0, nil); err != nil {
		t.Fatal(err)
	}
	want := []string{guests[0], guests[2]}
	slices.Sort(want)
	rooms := list()
	if len(rooms) != 2 || !slices.Equal(rooms[first].Guests, want) || !slices.Equal(rooms[second].Guests, guests[1:2]) || rooms[first].Label == "Sharma family" {
		t.Fatalf("after saving the plan: %+v", rooms)
	}
	if _, err := store.changeRooms(ctx, wedding, owner, plan, nil, 0, nil); !errors.Is(err, errRoomGuestsChanged) {
		t.Errorf("the same plan twice: %v", err)
	}
	// Emptied hotel rooms stay.
	if _, err := store.changeRooms(ctx, wedding, owner, []roomChange{{ID: second, Was: guests[1:2]}}, nil, 0, nil); err != nil || len(list()) != 2 {
		t.Fatalf("emptying a hotel room: %v, %+v", err, list())
	}

	// Functions count by the wedding's clock, and declined ones don't.
	var link string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_rsvp_links (wedding_id, label, token_hash, expires_at)
		VALUES ($1, 'Sharma', sha256($2), now() + interval '1 day') RETURNING id`, wedding, []byte(wedding)).Scan(&link); err != nil {
		t.Fatal(err)
	}
	for at, status := range map[string]string{"2027-11-30T20:00:00Z": "attending", "2027-12-01T10:00:00Z": "pending", "2027-12-02T10:00:00Z": "declined"} {
		if _, err := store.db.ExecContext(ctx, `WITH f AS (INSERT INTO wedding_functions (wedding_id, name, starts_at) VALUES ($1, 'Function', $2) RETURNING id)
			INSERT INTO wedding_rsvp_invitations (wedding_id, link_id, guest_id, function_id, status) SELECT $1, $3, $4, id, $5 FROM f`, wedding, at, link, guests[0], status); err != nil {
			t.Fatal(err)
		}
	}
	if dates, err := store.guestFunctionDates(ctx, wedding); err != nil || len(dates) != 1 || !slices.Equal(dates[guests[0]], []string{"2027-12-01"}) {
		t.Errorf("function dates: %v, %v", dates, err)
	}
}
