package workspace

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"
)

// Editing a hotel's room counts changes the rooms it has, rather than adding more.
func TestHotelRoomCounts(t *testing.T) {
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
		VALUES ($1, 'Hotel counts test') RETURNING id`, "hotel-counts-test:"+workspaceSecret()).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	wedding, err := store.createWedding(ctx, owner, "Hotel counts wedding", "2027-12-01", "Asia/Kolkata")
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
	var guest string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household)
		VALUES ($1, 'G001', 'Rajiv', '') RETURNING id`, wedding).Scan(&guest); err != nil {
		t.Fatal(err)
	}
	input := hotelInput{Name: "Lake View", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 2}, Count: 3, RatePaise: 450000}, {roomSetKey: roomSetKey{Beds: 3}, Count: 1}}}
	if input.ID, err = store.saveHotel(ctx, wedding, owner, input); err != nil {
		t.Fatal(err)
	}
	input.Sets = nil
	// save sets the counts and returns the rooms by label, checking how many there are of each size.
	save := func(rooms map[int]int, doubles, triples int) map[string]plannedRoom {
		t.Helper()
		change := input
		for beds, count := range rooms {
			change.Sets = append(change.Sets, roomSet{roomSetKey: roomSetKey{Beds: beds}, Count: count, RatePaise: int64(beds) * 200000, Was: &roomCount{roomSetKey: roomSetKey{Beds: beds}}})
		}
		change = asOpened(t, store, wedding, owner, change)
		if _, err := store.saveHotel(ctx, wedding, owner, change); err != nil {
			t.Fatal(err)
		}
		list, err := store.listRooms(ctx, wedding, owner)
		if err != nil {
			t.Fatal(err)
		}
		byLabel, sizes := make(map[string]plannedRoom), make(map[int]int)
		for _, room := range list {
			byLabel[room.Label] = room
			sizes[room.Beds]++
		}
		if len(byLabel) != len(list) || len(list) != doubles+triples || sizes[2] != doubles || sizes[3] != triples {
			t.Fatalf("want %d doubles and %d triples, each with its own name, got %+v", doubles, triples, list)
		}
		return byLabel
	}
	rooms := save(nil, 3, 1)
	lived := rooms["Double 2"]
	number, confirmed := "204", "confirmed"
	if err := store.saveRoom(ctx, wedding, owner, lived.ID, roomInput{Label: lived.Label, Beds: 2, Number: &number, Status: &confirmed}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.moveGuest(ctx, wedding, owner, guest, lived.ID, 0); err != nil {
		t.Fatal(err)
	}

	// Saving the same numbers again changes nothing.
	save(map[int]int{2: 3, 3: 1}, 3, 1)
	save(map[int]int{2: 3, 3: 1}, 3, 1)
	// Fewer rooms: empty ones go, and the one with a guest stays.
	rooms = save(map[int]int{2: 1}, 1, 1)
	if rooms["Double 2"].ID != lived.ID {
		t.Fatalf("dropped the room with a guest: %+v", rooms)
	}
	// More rooms are numbered on, never reusing a name.
	rooms = save(map[int]int{2: 2}, 2, 1)
	if _, ok := rooms["Double 3"]; !ok {
		t.Fatalf("new room's name: %+v", rooms)
	}
	// Doubles become triples: the same rooms, with their guest, number and status.
	rooms = save(map[int]int{2: 0, 3: 3}, 0, 3)
	for _, room := range rooms {
		if room.RatePaise != 600000 {
			t.Errorf("a resized room missed the new size's rate: %+v", room)
		}
		if room.ID == lived.ID && (len(room.Guests) != 1 || room.Number != "204" || room.Status != "confirmed" || room.Label == "Double 2") {
			t.Errorf("a resized room lost its details: %+v", room)
		}
	}
	// A room with guests is never dropped, and nothing else changes when that is refused.
	refused := input
	refused.Sets = []roomSet{{roomSetKey: roomSetKey{Beds: 3}, Was: &roomCount{roomSetKey: roomSetKey{Beds: 3}}}}
	refused = asOpened(t, store, wedding, owner, refused)
	if _, err := store.saveHotel(ctx, wedding, owner, refused); !errors.Is(err, errRoomsHaveGuests) {
		t.Errorf("dropping a room with a guest: %v", err)
	}
	save(nil, 0, 3)
	doubles := roomSetKey{Beds: 2}
	for _, bad := range []hotelInput{{ID: input.ID, Name: "A", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 13}, Count: 1}}},
		{ID: input.ID, Name: "A", Sets: []roomSet{{roomSetKey: doubles, Count: -1}}}, asOpened(t, store, wedding, owner, hotelInput{ID: input.ID, Name: "A", Sets: []roomSet{{roomSetKey: doubles, Count: maxRooms}}}),
		{ID: input.ID, Name: "A", Sets: []roomSet{{roomSetKey: doubles, Was: &roomCount{roomSetKey: doubles}}, {roomSetKey: doubles, Was: &roomCount{roomSetKey: doubles}}}},
		{ID: input.ID, Name: "A", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 2, CheckIn: "2027-12-02", CheckOut: "2027-12-02"}, Count: 1}}},
		{Name: "A", Sets: []roomSet{{roomSetKey: doubles, Count: 1, Was: &roomCount{roomSetKey: doubles}}}}} {
		if _, err := store.saveHotel(ctx, wedding, owner, bad); !errors.Is(err, errWorkspaceInput) {
			t.Errorf("rooms %+v: got %v, want errWorkspaceInput", bad.Sets, err)
		}
	}
	// A form opened before someone else's change is refused, and so is the same change sent twice: neither adds rooms.
	triples := roomSetKey{Beds: 3}
	opened := asOpened(t, store, wedding, owner, hotelInput{ID: input.ID, Name: "Lake View", Sets: []roomSet{{roomSetKey: triples, Count: 3, Was: &roomCount{roomSetKey: triples}}}})
	grooms := roomSetKey{Beds: 3, For: "groom"}
	marked := asOpened(t, store, wedding, owner, hotelInput{ID: input.ID, Name: "Lake View", Sets: []roomSet{{roomSetKey: grooms, Count: 3, Was: &roomCount{roomSetKey: triples}}}})
	if _, err := store.saveHotel(ctx, wedding, owner, marked); err != nil {
		t.Fatal(err)
	}
	opened.Name = "Renamed"
	if _, err := store.saveHotel(ctx, wedding, owner, opened); !errors.Is(err, errHotelRoomsChanged) {
		t.Errorf("saving a form that is out of date: %v", err)
	}
	more := asOpened(t, store, wedding, owner, hotelInput{ID: input.ID, Name: "Lake View", Sets: []roomSet{{roomSetKey: doubles, Count: 5}}})
	if _, err := store.saveHotel(ctx, wedding, owner, more); err != nil {
		t.Fatal(err)
	}
	if _, err := store.saveHotel(ctx, wedding, owner, more); !errors.Is(err, errHotelRoomsChanged) {
		t.Errorf("sending a new line twice: %v", err)
	}
	save(nil, 5, 3)
	if hotels, err := store.listHotels(ctx, wedding); err != nil || len(hotels) != 1 || hotels[0].Name != "Lake View" {
		t.Errorf("a refused form changed the hotel: %+v, %v", hotels, err)
	}
}

// asOpened is a hotel form as the page sends it: each line's rooms counted as
// saved now, and a line for every other kind of room the hotel has.
func asOpened(t *testing.T, store *workspaceStore, wedding, owner string, input hotelInput) hotelInput {
	t.Helper()
	if input.ID == "" || len(input.Sets) == 0 {
		return input
	}
	rooms, err := store.listRooms(context.Background(), wedding, owner)
	if err != nil {
		t.Fatal(err)
	}
	saved := make(map[roomSetKey]*roomSet)
	for _, room := range rooms {
		if room.HotelID != input.ID {
			continue
		}
		key := roomSetKey{Beds: room.Beds, For: room.For, CheckIn: room.CheckIn, CheckOut: room.CheckOut}
		if saved[key] == nil {
			saved[key] = &roomSet{roomSetKey: key, RatePaise: room.RatePaise, Was: &roomCount{roomSetKey: key}}
		}
		saved[key].Count++
		saved[key].Was.Count++
	}
	sets := []roomSet{}
	for _, set := range input.Sets {
		if set.Was != nil {
			if now := saved[set.Was.roomSetKey]; now != nil {
				set.Was = now.Was
				delete(saved, set.Was.roomSetKey)
			} else {
				set.Was = nil
			}
		}
		sets = append(sets, set)
	}
	for _, set := range saved {
		sets = append(sets, *set)
	}
	input.Sets = sets
	return input
}
