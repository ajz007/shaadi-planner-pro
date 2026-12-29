package workspace

import (
	"context"
	"errors"
	"os"
	"slices"
	"testing"
	"time"
)

func TestRoomPlanner(t *testing.T) {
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
	prefix := "rooms-test:" + workspaceSecret() + ":"
	var owner, stranger string
	for subject, id := range map[string]*string{"owner": &owner, "stranger": &stranger} {
		if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
			VALUES ($1, 'Rooms test') RETURNING id`, prefix+subject).Scan(id); err != nil {
			t.Fatal(err)
		}
	}
	var weddings []string
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		for _, wedding := range weddings {
			if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
				t.Error(err)
			}
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
	}()
	newWedding := func() (string, []string) {
		t.Helper()
		wedding, err := store.createWedding(ctx, owner, "Rooms wedding", "2027-12-01", "Asia/Kolkata")
		if err != nil {
			t.Fatal(err)
		}
		weddings = append(weddings, wedding)
		var guests []string
		for index, name := range []string{"Rajiv", "Sunita", "Rohit"} {
			var id string
			if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household)
				VALUES ($1, $2, $3, 'Sharma') RETURNING id`, wedding, "G"+string(rune('1'+index)), name).Scan(&id); err != nil {
				t.Fatal(err)
			}
			guests = append(guests, id)
		}
		return wedding, guests
	}
	wedding, guests := newWedding()
	other, otherGuests := newWedding()
	list := func() []plannedRoom {
		t.Helper()
		rooms, err := store.listRooms(ctx, wedding, owner)
		if err != nil {
			t.Fatal(err)
		}
		return rooms
	}

	// A plan replaces every room.
	if err := store.replaceRooms(ctx, wedding, owner, []plannedRoom{{Label: "Old", Beds: 2}}); err != nil {
		t.Fatal(err)
	}
	if err := store.replaceRooms(ctx, wedding, owner, []plannedRoom{
		{Label: "Sharma family", Beds: 2, Guests: guests[:2]}, {Label: "Men’s room 1", Beds: 3, Guests: guests[2:]},
	}); err != nil {
		t.Fatal(err)
	}
	rooms := list()
	if len(rooms) != 2 || rooms[0].Label != "Sharma family" || len(rooms[0].Guests) != 2 || rooms[1].Beds != 3 {
		t.Fatalf("unexpected rooms after the plan: %+v", rooms)
	}
	// A guest twice, a guest from another wedding, a bad room: refused, and nothing changes.
	for _, plan := range [][]plannedRoom{
		{{Label: "A", Beds: 2, Guests: []string{guests[0]}}, {Label: "B", Beds: 2, Guests: []string{guests[0]}}},
		{{Label: "A", Beds: 2, Guests: []string{otherGuests[0]}}},
		{{Label: " ", Beds: 2}}, {{Label: "A", Beds: 0}}, {{Label: "A", Beds: 13}},
	} {
		if err := store.replaceRooms(ctx, wedding, owner, plan); !errors.Is(err, errWorkspaceInput) {
			t.Errorf("plan %+v: got %v, want errWorkspaceInput", plan, err)
		}
	}
	if len(list()) != 2 {
		t.Fatal("a refused plan changed the rooms")
	}

	// Moves: into another room (over its beds is allowed), a new room, and out of every room.
	if _, err := store.moveGuest(ctx, wedding, owner, guests[1], rooms[1].ID, 0); err != nil {
		t.Fatal(err)
	}
	created, err := store.moveGuest(ctx, wedding, owner, guests[0], "new", 2)
	if err != nil || !workspaceUUID.MatchString(created) {
		t.Fatalf("new room: %q, %v", created, err)
	}
	if _, err := store.moveGuest(ctx, wedding, owner, guests[2], "", 0); err != nil {
		t.Fatal(err)
	}
	rooms = list()
	if len(rooms) != 3 || rooms[2].Label != "Room 3" || !slices.Equal(rooms[2].Guests, []string{guests[0]}) ||
		!slices.Equal(rooms[1].Guests, []string{guests[1]}) || len(rooms[0].Guests) != 0 {
		t.Fatalf("unexpected rooms after moves: %+v", rooms)
	}
	if _, err := store.moveGuest(ctx, wedding, owner, otherGuests[0], rooms[0].ID, 0); !errors.Is(err, errWorkspaceNotFound) {
		t.Errorf("moved another wedding's guest: %v", err)
	}
	if _, err := store.moveGuest(ctx, other, owner, otherGuests[0], rooms[0].ID, 0); !errors.Is(err, errWorkspaceNotFound) {
		t.Errorf("moved a guest into another wedding's room: %v", err)
	}

	// A move that asks for a free bed is refused when the room is full, and the guest stays where they were.
	if err := store.saveRoom(ctx, wedding, owner, rooms[1].ID, roomInput{Label: rooms[1].Label, Beds: 1}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.placeGuest(ctx, wedding, owner, guests[0], rooms[1].ID, 0, true); !errors.Is(err, errRoomFull) {
		t.Errorf("placed a guest in a full room: %v", err)
	}
	if current := list(); !slices.Equal(current[2].Guests, []string{guests[0]}) {
		t.Errorf("a refused move changed the rooms: %+v", current)
	}
	// Choosing the room the guest is already in, and one with a free bed, both work.
	for _, room := range []string{rooms[1].ID, rooms[2].ID, rooms[1].ID} {
		if _, err := store.placeGuest(ctx, wedding, owner, guests[1], room, 0, true); err != nil {
			t.Errorf("free bed refused: %v", err)
		}
	}

	// Rename, beds, remove; removing a room leaves its guests without one.
	if err := store.saveRoom(ctx, wedding, owner, rooms[1].ID, roomInput{Label: "Suite", Beds: 4}); err != nil {
		t.Fatal(err)
	}
	if err := store.saveRoom(ctx, wedding, owner, rooms[2].ID, roomInput{Remove: true}); err != nil {
		t.Fatal(err)
	}
	rooms = list()
	if len(rooms) != 2 || rooms[1].Label != "Suite" || rooms[1].Beds != 4 {
		t.Fatalf("unexpected rooms after editing: %+v", rooms)
	}

	// Clearing a room keeps it with its beds, frees its guests, and drops a name taken from them.
	if _, err := store.moveGuest(ctx, wedding, owner, guests[0], rooms[1].ID, 0); err != nil {
		t.Fatal(err)
	}
	if _, err := store.moveGuest(ctx, wedding, owner, guests[2], rooms[0].ID, 0); err != nil {
		t.Fatal(err)
	}
	if err := store.clearRoom(ctx, wedding, stranger, rooms[0].ID); !errors.Is(err, errWorkspaceNotFound) {
		t.Errorf("a stranger cleared a room: %v", err)
	}
	if err := store.clearRoom(ctx, other, owner, rooms[0].ID); !errors.Is(err, errWorkspaceNotFound) {
		t.Errorf("cleared another wedding's room: %v", err)
	}
	if err := store.clearRoom(ctx, wedding, owner, rooms[1].ID); err != nil {
		t.Fatal(err)
	}
	if current := list(); len(current) != 2 || current[1].Label != "Suite" || current[1].Beds != 4 || len(current[1].Guests) != 0 ||
		current[0].Label != "Sharma family" || !slices.Equal(current[0].Guests, []string{guests[2]}) {
		t.Fatalf("unexpected rooms after clearing one: %+v", current)
	}
	if err := store.clearRoom(ctx, wedding, owner, rooms[0].ID); err != nil {
		t.Fatal(err)
	}
	if current := list(); len(current) != 2 || current[0].Label != "Room 1" || current[0].Beds != 2 || len(current[0].Guests) != 0 {
		t.Fatalf("a cleared family room kept its name: %+v", current)
	}

	// Gender and child, from the quick check.
	if err := store.saveGuestProfiles(ctx, wedding, owner, []guestProfile{{ID: guests[0], Gender: "male"}, {ID: guests[1], Gender: "female", Child: true}}); err != nil {
		t.Fatal(err)
	}
	live, err := listLiveGuests(ctx, store.db, wedding, owner)
	if err != nil {
		t.Fatal(err)
	}
	for _, guest := range live {
		if guest.ID == guests[1] && (guest.Gender != "female" || !guest.Child) {
			t.Errorf("profile not saved: %+v", guest)
		}
	}
	if err := store.saveGuestProfiles(ctx, wedding, owner, []guestProfile{{ID: guests[0], Gender: "other"}}); !errors.Is(err, errWorkspaceInput) {
		t.Errorf("accepted an unknown gender: %v", err)
	}

	// Only the wedding's organizers can see or change its rooms.
	if _, err := store.listRooms(ctx, wedding, stranger); !errors.Is(err, errWorkspaceNotFound) {
		t.Errorf("a stranger listed rooms: %v", err)
	}
	if err := store.replaceRooms(ctx, wedding, stranger, nil); !errors.Is(err, errWorkspaceNotFound) {
		t.Errorf("a stranger replaced rooms: %v", err)
	}
	if _, err := store.moveGuest(ctx, wedding, stranger, guests[0], "", 0); !errors.Is(err, errWorkspaceNotFound) {
		t.Errorf("a stranger moved a guest: %v", err)
	}
}
