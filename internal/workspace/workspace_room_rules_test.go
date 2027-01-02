package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"testing"
	"time"
)

// Choices for filling rooms are kept for the wedding, one at a time or with a plan, and only by its organizers.
func TestRoomRules(t *testing.T) {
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
	account := func() (id string) {
		t.Helper()
		if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
			VALUES ($1, 'Room rules test') RETURNING id`, "room-rules-test:"+workspaceSecret()).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	owner, stranger := account(), account()
	wedding, err := store.createWedding(ctx, owner, "Room rules wedding", "2027-12-01", "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		// Deleting a wedding takes its rules with it.
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE id IN ($1, $2)", owner, stranger); err != nil {
			t.Error(err)
		}
	}()
	expect := func(want string) {
		t.Helper()
		rules, err := store.loadRoomRules(ctx, wedding)
		if err != nil {
			t.Fatal(err)
		}
		if got, _ := json.Marshal(rules); string(got) != want {
			t.Fatalf("rules %s, want %s", got, want)
		}
	}
	yes, no, one, two, many := true, false, 1, 2, 11
	expect(`{"keepSides":true,"reuse":true,"borrow":false,"extra":0,"spare":0,"guess":true,"holdEarly":false}`)
	if err := store.saveRoomRules(ctx, wedding, owner, roomRules{HoldEarly: &yes}); err != nil {
		t.Fatal(err)
	}
	expect(`{"keepSides":true,"reuse":true,"borrow":false,"extra":0,"spare":0,"guess":true,"holdEarly":true}`)
	if _, err := store.saveHotel(ctx, wedding, owner, hotelInput{Name: "Lake View", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 2}, Count: 1}}}); err != nil {
		t.Fatal(err)
	}
	rooms, err := store.listRooms(ctx, wedding, owner)
	if err != nil || len(rooms) != 1 {
		t.Fatal(rooms, err)
	}
	plan := []roomChange{{ID: rooms[0].ID}}
	if _, err := store.changeRooms(ctx, wedding, owner, plan, nil, 0, &roomRules{KeepSides: &no, Extra: &one, Spare: &two, Guess: &no}); err != nil {
		t.Fatal(err)
	}
	saved := `{"keepSides":false,"reuse":true,"borrow":false,"extra":1,"spare":2,"guess":false,"holdEarly":true}`
	expect(saved)
	// A refused plan leaves the rules as they were.
	if _, err := store.changeRooms(ctx, wedding, owner, []roomChange{{ID: owner}}, nil, 0, &roomRules{Borrow: &yes}); !errors.Is(err, errRoomGuestsChanged) {
		t.Error(err)
	}
	for _, rules := range []roomRules{{Spare: &many}, {Extra: &two}} {
		if err := store.saveRoomRules(ctx, wedding, owner, rules); !errors.Is(err, errWorkspaceInput) {
			t.Error(err)
		}
	}
	if err := store.saveRoomRules(ctx, wedding, stranger, roomRules{Borrow: &yes}); !errors.Is(err, errWorkspaceNotFound) {
		t.Error(err)
	}
	expect(saved)

	// Fitting a plan into hotels looks for the night before too, while early arrivals have it.
	if _, err := store.saveHotel(ctx, wedding, owner, hotelInput{Name: "Garden Inn", CheckIn: "2027-11-30", CheckOut: "2027-12-02", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 1}, Count: 1}}}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1 AND id = $2", wedding, rooms[0].ID); err != nil {
		t.Fatal(err)
	}
	var guest string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, arrival_date, arrival_time, departure_date)
		VALUES ($1, 'G1', 'Esha', '2027-11-30', '03:30', '2027-12-01') RETURNING id`, wedding).Scan(&guest); err != nil {
		t.Fatal(err)
	}
	if _, err := store.moveGuest(ctx, wedding, owner, guest, "new", 1); err != nil {
		t.Fatal(err)
	}
	if fitted, _, nights, err := store.fitRooms(ctx, wedding, owner); err != nil || fitted != 0 || nights != 1 {
		t.Fatalf("a room not booked the night before: fitted %d, other nights %d, %v", fitted, nights, err)
	}
	if err := store.saveRoomRules(ctx, wedding, owner, roomRules{HoldEarly: &no}); err != nil {
		t.Fatal(err)
	}
	if fitted, _, _, err := store.fitRooms(ctx, wedding, owner); err != nil || fitted != 1 {
		t.Fatalf("counted from the day of arrival: fitted %d, %v", fitted, err)
	}
}
