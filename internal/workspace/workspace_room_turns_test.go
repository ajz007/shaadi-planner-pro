package workspace

import (
	"context"
	"errors"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"
)

// A guest may have different rooms on different nights.
func TestRoomTurns(t *testing.T) {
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
		VALUES ($1, 'Room turns test') RETURNING id`, "room-turns-test:"+workspaceSecret()).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	if wedding, err = store.createWedding(ctx, owner, "Room turns wedding", "2027-12-01", "Asia/Kolkata"); err != nil {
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
	var rajiv, sunita string
	for name, id := range map[string]*string{"Rajiv": &rajiv, "Sunita": &sunita} {
		if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household, arrival_date, departure_date)
			VALUES ($1, $2, $2, 'Sharma', '2027-11-29', '2027-12-02') RETURNING id`, wedding, name).Scan(id); err != nil {
			t.Fatal(err)
		}
	}
	show := true
	hotel, err := store.saveHotel(ctx, wedding, owner, hotelInput{Name: "Lake View", CheckIn: "2027-11-29", CheckOut: "2027-12-02", ShowGuests: &show,
		Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 2}, Count: 2}}})
	if err != nil {
		t.Fatal(err)
	}
	rooms, err := store.listRooms(ctx, wedding, owner)
	if err != nil || len(rooms) != 2 {
		t.Fatalf("rooms: %+v, %v", rooms, err)
	}
	first, second, confirmed := rooms[0].ID, rooms[1].ID, "confirmed"
	for index, room := range rooms {
		number := []string{"101", "102"}[index]
		if err := store.saveRoom(ctx, wedding, owner, room.ID, roomInput{Label: room.Label, Beds: room.Beds, Status: &confirmed, Number: &number}); err != nil {
			t.Fatal(err)
		}
	}
	for _, guest := range []string{rajiv, sunita} {
		if _, err := store.moveGuest(ctx, wedding, owner, guest, first, 0); err != nil {
			t.Fatal(err)
		}
	}
	whole := []roomTurn{{"", first}}
	split := []roomTurn{{"", first}, {"2027-11-30", second}, {"2027-12-01", first}}
	save := func(guest string, was, now []roomTurn) (string, error) {
		return store.changeRooms(ctx, wedding, owner, nil, []guestTurns{{Guest: guest, Was: was, Now: now}}, 2, nil)
	}
	turnsOf := func(guest string) []roomTurn {
		t.Helper()
		turns, err := store.listTurns(ctx, wedding)
		if err != nil {
			t.Fatal(err)
		}
		return turns[guest]
	}
	if _, err := save(rajiv, whole, split); err != nil {
		t.Fatal(err)
	}
	if got := turnsOf(rajiv); !reflect.DeepEqual(got, split[1:]) || turnsOf(sunita) != nil {
		t.Fatalf("turns: %+v", got)
	}
	// What others changed meanwhile isn't undone, whichever way it is sent.
	if _, err := save(rajiv, whole, []roomTurn{{"", second}}); !errors.Is(err, errRoomGuestsChanged) {
		t.Fatalf("an old view was saved: %v", err)
	}
	moved := []roomChange{{ID: first, Was: []string{rajiv, sunita}, Guests: []string{sunita}}, {ID: second, Guests: []string{rajiv}}}
	if _, err := store.changeRooms(ctx, wedding, owner, moved, nil, 0, nil); !errors.Is(err, errRoomGuestsChanged) {
		t.Fatalf("an old page undid a guest's nights: %v", err)
	}
	for name, now := range map[string][]roomTurn{"none": {}, "no start": {{"2027-11-30", first}}, "order": {{"", first}, {"2027-12-01", second}, {"2027-11-30", first}},
		"date": {{"", first}, {"2027-02-31", second}}, "room": {{"", "x"}}} {
		if _, err := save(rajiv, split, now); !errors.Is(err, errWorkspaceInput) {
			t.Fatalf("%s: %v", name, err)
		}
	}
	// Each room on the Guest List has its own nights.
	links := make(map[string][]guestPlanLink)
	if _, err := (&workspaceHTTP{store: store}).plannerRoomLinks(ctx, wedding, links); err != nil {
		t.Fatal(err)
	}
	var shown []string
	for _, link := range links["Rajiv"] {
		shown = append(shown, link.Label+" "+link.Detail)
	}
	if got := strings.Join(shown, "; "); got != "Lake View · Room 101 2027-11-29 – 2027-11-30 · Confirmed; Lake View · Room 102 2027-11-30 – 2027-12-01 · Confirmed; Lake View · Room 101 2027-12-01 – 2027-12-02 · Confirmed" {
		t.Fatalf("guest list: %s", got)
	}
	// And on the household's RSVP page, where a room left and come back to is there twice.
	var function, link string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_functions (wedding_id, name, venue, starts_at)
		VALUES ($1, 'Wedding', '', '2027-12-01T19:00:00+05:30') RETURNING id`, wedding).Scan(&function); err != nil {
		t.Fatal(err)
	}
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_rsvp_links (wedding_id, label, token_hash, expires_at)
		VALUES ($1, 'Household', $2, now() + interval '1 day') RETURNING id`, wedding, inviteHash(workspaceSecret())).Scan(&link); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.ExecContext(ctx, `INSERT INTO wedding_rsvp_invitations (wedding_id, link_id, guest_id, function_id) VALUES ($1, $2, $3, $4)`, wedding, link, rajiv, function); err != nil {
		t.Fatal(err)
	}
	stays := func() string {
		t.Helper()
		tx, err := store.db.BeginTx(ctx, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback()
		list, err := listGuestStays(ctx, tx, wedding, link)
		if err != nil {
			t.Fatal(err)
		}
		var text []string
		for _, stay := range list {
			text = append(text, stay.Number+" "+stay.CheckIn+" "+stay.CheckOut+" "+strings.Join(stay.Guests, ","))
		}
		return strings.Join(text, "; ")
	}
	if got := stays(); got != "101 2027-11-29 2027-11-30 Rajiv; 101 2027-12-01 2027-12-02 Rajiv; 102 2027-11-30 2027-12-01 Rajiv" {
		t.Fatalf("stays: %s", got)
	}
	// When their dates change afterwards, each room keeps within their stay.
	for _, dates := range []struct{ arrive, at, leave, want string }{
		{"2027-11-29", "", "2027-11-30", "101 2027-11-29 2027-11-30 Rajiv"},
		{"2027-11-30", "", "2027-12-04", "101 2027-12-01 2027-12-04 Rajiv; 102 2027-11-30 2027-12-01 Rajiv"},
		{"2027-11-30", "03:00", "2027-12-02", "101 2027-11-29 2027-11-30 Rajiv; 101 2027-12-01 2027-12-02 Rajiv; 102 2027-11-30 2027-12-01 Rajiv"},
		{"2027-12-01", "", "2027-12-02", "101 2027-12-01 2027-12-02 Rajiv"},
		{"2027-11-29", "", "2027-12-02", "101 2027-11-29 2027-11-30 Rajiv; 101 2027-12-01 2027-12-02 Rajiv; 102 2027-11-30 2027-12-01 Rajiv"},
	} {
		if _, err := store.db.ExecContext(ctx, "UPDATE wedding_guests SET arrival_date = $2, arrival_time = NULLIF($3, '')::time, departure_date = $4 WHERE id = $1",
			rajiv, dates.arrive, dates.at, dates.leave); err != nil {
			t.Fatal(err)
		}
		if got := stays(); got != dates.want {
			t.Fatalf("stays from %s %s to %s: %s", dates.arrive, dates.at, dates.leave, got)
		}
	}
	// A room someone has for one night isn't empty: it can't be dropped, and nothing is fitted into it.
	if _, err := store.saveHotel(ctx, wedding, owner, hotelInput{ID: hotel, Name: "Lake View", CheckIn: "2027-11-29", CheckOut: "2027-12-02",
		Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 2}, Count: 1, Was: &roomCount{roomSetKey{Beds: 2}, 2}}}}); !errors.Is(err, errRoomsHaveGuests) {
		t.Fatalf("a room in use was dropped: %v", err)
	}
	// A new room planned for one night goes again once no one is in it.
	added, err := save(sunita, whole, []roomTurn{{"", first}, {"2027-12-01", "new"}})
	if err != nil || added == "" {
		t.Fatalf("a new room: %q, %v", added, err)
	}
	if fitted, left, _, err := store.fitRooms(ctx, wedding, owner); err != nil || fitted != 0 || len(left) != 1 {
		t.Fatalf("fit: %d, %v, %v", fitted, left, err)
	}
	if _, err := save(sunita, []roomTurn{{"", first}, {"2027-12-01", added}}, whole); err != nil {
		t.Fatal(err)
	}
	if rooms, err := store.listRooms(ctx, wedding, owner); err != nil || len(rooms) != 2 {
		t.Fatalf("an empty planned room stayed: %+v, %v", rooms, err)
	}
	// Clearing a room leaves the nights in other rooms as they are.
	if err := store.clearRoom(ctx, wedding, owner, first); err != nil {
		t.Fatal(err)
	}
	if got := turnsOf(rajiv); !reflect.DeepEqual(got, []roomTurn{{"2027-11-30", second}, {"2027-12-01", ""}}) {
		t.Fatalf("after clearing: %+v", got)
	}
	// One room for the whole stay ends the turns.
	if _, err := store.moveGuest(ctx, wedding, owner, rajiv, second, 0); !errors.Is(err, errRoomGuestsChanged) || turnsOf(rajiv) == nil {
		t.Fatalf("a page that doesn't know of the turns ended them: %v", err)
	}
	if _, err := save(rajiv, []roomTurn{{"", ""}, {"2027-11-30", second}, {"2027-12-01", ""}}, []roomTurn{{"", second}}); err != nil || turnsOf(rajiv) != nil {
		t.Fatalf("turns after a whole move: %+v, %v", turnsOf(rajiv), err)
	}
	// Removing a room takes its nights too.
	if _, err := save(rajiv, []roomTurn{{"", second}}, split); err != nil {
		t.Fatal(err)
	}
	if err := store.saveRoom(ctx, wedding, owner, second, roomInput{Remove: true}); err != nil {
		t.Fatal(err)
	}
	if got := turnsOf(rajiv); !reflect.DeepEqual(got, []roomTurn{{"2027-11-30", ""}, {"2027-12-01", first}}) {
		t.Fatalf("after removing a room: %+v", got)
	}
}
