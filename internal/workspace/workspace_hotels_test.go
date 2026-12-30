package workspace

import (
	"context"
	"errors"
	"os"
	"slices"
	"testing"
	"time"
)

func TestRoomHotels(t *testing.T) {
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
	prefix := "hotels-test:" + workspaceSecret() + ":"
	var owner string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
		VALUES ($1, 'Hotels test') RETURNING id`, prefix+"owner").Scan(&owner); err != nil {
		t.Fatal(err)
	}
	wedding, err := store.createWedding(ctx, owner, "Hotels wedding", "2027-12-01", "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
	}()
	var guests []string
	for index, name := range []string{"Rajiv", "Sunita", "Rohit", "Karan", "Vikram", "Priya"} {
		var id string
		if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household)
			VALUES ($1, $2, $3, '') RETURNING id`, wedding, "G00"+string(rune('1'+index)), name).Scan(&id); err != nil {
			t.Fatal(err)
		}
		guests = append(guests, id)
	}
	list := func() ([]plannedRoom, []roomHotel) {
		t.Helper()
		rooms, err := store.listRooms(ctx, wedding, owner)
		if err != nil {
			t.Fatal(err)
		}
		hotels, err := store.listHotels(ctx, wedding)
		if err != nil {
			t.Fatal(err)
		}
		return rooms, hotels
	}

	// A plan of three rooms: 2, 3 and 1 guests.
	if err := store.replaceRooms(ctx, wedding, owner, []plannedRoom{
		{Label: "Sharma family", Beds: 2, Guests: guests[:2]}, {Label: "Men’s room 1", Beds: 3, Guests: guests[2:5]},
		{Label: "Priya", Beds: 2, Guests: guests[5:]},
	}); err != nil {
		t.Fatal(err)
	}
	// A hotel with 1 Double and 1 Triple booked.
	hotel, err := store.saveHotel(ctx, wedding, owner, hotelInput{Name: "Royal Residency", CheckIn: "2027-11-30", CheckOut: "2027-12-02",
		Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 2}, Count: 1, RatePaise: 450000}, {roomSetKey: roomSetKey{Beds: 3}, Count: 1}}})
	if err != nil {
		t.Fatal(err)
	}
	rooms, hotels := list()
	if len(hotels) != 1 || hotels[0].CheckOut != "2027-12-02" || len(rooms) != 5 {
		t.Fatalf("after adding the hotel: %+v, %d rooms", hotels, len(rooms))
	}
	for _, refused := range []hotelInput{{Name: " "}, {Name: "A", CheckIn: "2027-12-02", CheckOut: "2027-12-01"},
		{Name: "A", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 13}, Count: 1}}}, {Name: "A", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 2}, Count: -1}}}, {Name: "A", CheckIn: "2027-02-30"}} {
		if _, err := store.saveHotel(ctx, wedding, owner, refused); !errors.Is(err, errWorkspaceInput) {
			t.Errorf("hotel %+v: got %v, want errWorkspaceInput", refused, err)
		}
	}

	// Fitting: the 3 men take the Triple, the Sharmas the Double; Priya has no room left.
	fitted, left, _, err := store.fitRooms(ctx, wedding, owner)
	if err != nil || fitted != 2 || !slices.Equal(left, []int{1}) {
		t.Fatalf("fit: %d fitted, left %v, %v", fitted, left, err)
	}
	rooms, _ = list()
	byLabel := make(map[string]plannedRoom)
	for _, room := range rooms {
		byLabel[room.Label] = room
	}
	if len(rooms) != 3 || byLabel["Men’s room 1"].HotelID != hotel || byLabel["Men’s room 1"].Beds != 3 ||
		byLabel["Sharma family"].HotelID != hotel || byLabel["Priya"].HotelID != "" ||
		byLabel["Sharma family"].RatePaise != 450000 || byLabel["Men’s room 1"].RatePaise != 0 {
		t.Fatalf("after fitting: %+v", rooms)
	}
	// Status and who is handling it; a rate for the Triples set afterwards reaches the fitted room.
	confirmed, brother := "confirmed", "Brother"
	sharma := byLabel["Sharma family"]
	if err := store.saveRoom(ctx, wedding, owner, sharma.ID, roomInput{Label: sharma.Label, Beds: sharma.Beds, Status: &confirmed, ManagedBy: &brother}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.saveHotel(ctx, wedding, owner, asOpened(t, store, wedding, owner, hotelInput{ID: hotel, Name: "Royal Residency", CheckIn: "2027-11-30", CheckOut: "2027-12-02",
		Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 3}, Count: 1, RatePaise: 600000, Was: &roomCount{roomSetKey: roomSetKey{Beds: 3}}}}})); err != nil {
		t.Fatal(err)
	}
	bad := "booked"
	if err := store.saveRoom(ctx, wedding, owner, sharma.ID, roomInput{Label: sharma.Label, Beds: sharma.Beds, Status: &bad}); !errors.Is(err, errWorkspaceInput) {
		t.Errorf("accepted an unknown status: %v", err)
	}
	rooms, _ = list()
	for _, room := range rooms {
		if room.ID == sharma.ID && (room.Status != "confirmed" || room.ManagedBy != "Brother" || room.RatePaise != 450000) {
			t.Errorf("booking details not saved: %+v", room)
		}
		if room.Label == "Men’s room 1" && room.RatePaise != 600000 {
			t.Errorf("the Triple's new rate didn't reach the fitted room: %+v", room)
		}
	}

	// Room number and hotel on a room.
	number, none := "201", ""
	men := byLabel["Men’s room 1"]
	if err := store.saveRoom(ctx, wedding, owner, men.ID, roomInput{Label: men.Label, Beds: men.Beds, Number: &number}); err != nil {
		t.Fatal(err)
	}
	priya := byLabel["Priya"]
	if err := store.saveRoom(ctx, wedding, owner, priya.ID, roomInput{Label: priya.Label, Beds: priya.Beds, Hotel: &hotel}); err != nil {
		t.Fatal(err)
	}
	rooms, _ = list()
	for _, room := range rooms {
		if room.ID == men.ID && (room.Number != "201" || room.HotelID != hotel) {
			t.Errorf("number not saved: %+v", room)
		}
		if room.ID == priya.ID && room.HotelID != hotel {
			t.Errorf("hotel not saved: %+v", room)
		}
	}
	other := "00000000-0000-0000-0000-000000000000"
	if err := store.saveRoom(ctx, wedding, owner, priya.ID, roomInput{Label: priya.Label, Beds: priya.Beds, Hotel: &other}); !errors.Is(err, errWorkspaceInput) {
		t.Errorf("moved a room into an unknown hotel: %v", err)
	}
	if err := store.saveRoom(ctx, wedding, owner, priya.ID, roomInput{Label: priya.Label, Beds: priya.Beds, Hotel: &none}); err != nil {
		t.Fatal(err)
	}

	// A new plan keeps the booked rooms, emptied, and replaces only the others.
	if err := store.replaceRooms(ctx, wedding, owner, []plannedRoom{{Label: "Everyone", Beds: 6, Guests: guests}}); err != nil {
		t.Fatal(err)
	}
	rooms, _ = list()
	booked := 0
	for _, room := range rooms {
		if room.HotelID == hotel {
			booked++
			if len(room.Guests) != 0 {
				t.Errorf("a booked room kept guests after a new plan: %+v", room)
			}
		}
	}
	if booked != 2 || len(rooms) != 3 {
		t.Fatalf("after a new plan: %+v", rooms)
	}

	// Removing the hotel keeps rooms with guests, without a hotel, and drops empty ones.
	if _, err := store.moveGuest(ctx, wedding, owner, guests[0], men.ID, 0); err != nil {
		t.Fatal(err)
	}
	if _, err := store.saveHotel(ctx, wedding, owner, hotelInput{ID: hotel, Remove: true}); err != nil {
		t.Fatal(err)
	}
	rooms, hotels = list()
	if len(hotels) != 0 || len(rooms) != 2 {
		t.Fatalf("after removing the hotel: %+v, %+v", hotels, rooms)
	}
	for _, room := range rooms {
		if room.HotelID != "" || room.Number != "" {
			t.Errorf("a room kept its removed hotel: %+v", room)
		}
	}

	// The older Accommodation list comes in once: hotel by name, number, type and guests.
	if _, err := store.db.ExecContext(ctx, `INSERT INTO wedding_logistics_records (wedding_id, section_name, payload) VALUES
		($1, 'Accommodation', '{"number":1,"values":["Lake View","305","Triple","","","","","","","","2027-11-30","2027-12-02","Mama","Confirmed"],"guestLinks":{"3":"G006"}}'),
		($1, 'Accommodation', '{"number":2,"values":["lake view","306","Double","","","","","","","","2027-11-29","2027-12-01","","Pending"],"guestLinks":{}}')`, wedding); err != nil {
		t.Fatal(err)
	}
	if count, err := store.importableRooms(ctx, wedding); err != nil || count != 2 {
		t.Fatalf("importable: %d, %v", count, err)
	}
	if _, err := store.moveGuest(ctx, wedding, owner, guests[5], "", 0); err != nil {
		t.Fatal(err)
	}
	if count, err := store.importRoomList(ctx, wedding, owner); err != nil || count != 2 {
		t.Fatalf("import: %d, %v", count, err)
	}
	if count, err := store.importRoomList(ctx, wedding, owner); err != nil || count != 0 {
		t.Fatalf("second import: %d, %v", count, err)
	}
	rooms, hotels = list()
	if len(hotels) != 1 || hotels[0].Name != "Lake View" || hotels[0].CheckIn != "2027-11-29" || hotels[0].CheckOut != "2027-12-02" {
		t.Fatalf("imported hotel: %+v", hotels)
	}
	found := false
	for _, room := range rooms {
		if room.Number == "305" {
			found = room.Beds == 3 && room.Label == "Room 305" && slices.Equal(room.Guests, []string{guests[5]}) &&
				room.Status == "confirmed" && room.ManagedBy == "Mama"
		}
		if room.Number == "306" && room.Status != "tentative" {
			t.Errorf("a pending room came in as %q", room.Status)
		}
	}
	if !found {
		t.Fatalf("imported rooms: %+v", rooms)
	}

	// The guest's stay shows from the planner, once, though the older list still has the row.
	app := &workspaceHTTP{store: store}
	broughtIn, err := app.plannerRoomLinks(ctx, wedding, map[string][]guestPlanLink{})
	if err != nil {
		t.Fatal(err)
	}
	if len(broughtIn) != 2 {
		t.Errorf("brought-in rows: %v", broughtIn)
	}
	stays := map[string][]guestPlanLink{}
	if _, err := app.plannerRoomLinks(ctx, wedding, stays); err != nil {
		t.Fatal(err)
	}
	if got := stays["G006"]; len(got) != 1 || got[0].Label != "Lake View · Room 305" || got[0].Detail != "2027-11-29 – 2027-12-02 · Confirmed" {
		t.Errorf("Priya's stay: %+v", got)
	}
}
