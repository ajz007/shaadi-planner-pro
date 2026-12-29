package workspace

import (
	"context"
	"errors"
	"os"
	"slices"
	"testing"
	"time"
)

// A hotel's rooms can be divided between the sides; fitting the plan then
// keeps each side within its share.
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
	plan := func(sides ...string) {
		t.Helper()
		var rooms []plannedRoom
		for index, side := range sides {
			var guest string
			if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household, side)
				VALUES ($1, 'G' || gen_random_uuid(), 'Guest', '', $2) RETURNING id`, wedding, side).Scan(&guest); err != nil {
				t.Fatal(err)
			}
			rooms = append(rooms, plannedRoom{Label: side + string(rune('1'+index)), Beds: 2, Guests: []string{guest}})
		}
		if err := store.replaceRooms(ctx, wedding, owner, rooms); err != nil {
			t.Fatal(err)
		}
	}
	input := hotelInput{Name: "Beach Resort"}
	save := func(brideRooms *int) *int {
		t.Helper()
		change := input
		change.BrideRooms = brideRooms
		if input.ID, err = store.saveHotel(ctx, wedding, owner, change); err != nil {
			t.Fatal(err)
		}
		hotels, err := store.listHotels(ctx, wedding)
		if err != nil || len(hotels) != 1 {
			t.Fatalf("hotels %+v, %v", hotels, err)
		}
		input.Add = nil
		return hotels[0].BrideRooms
	}
	fit := func(want int, wantLeft []int) {
		t.Helper()
		if fitted, left, err := store.fitRooms(ctx, wedding, owner); err != nil || fitted != want || !slices.Equal(left, wantLeft) {
			t.Fatalf("fit: %d fitted, left %v, %v; want %d, %v", fitted, left, err, want, wantLeft)
		}
	}
	number := func(value int) *int { return &value }
	input.Add = map[string]int{"2": 4}
	if got := save(nil); got != nil {
		t.Fatalf("a new hotel is divided: %d", *got)
	}
	// Not divided: the bride's side may take every room.
	plan("Bride", "Bride", "Bride", "Bride")
	fit(4, []int{})
	// 1 of the 4 is the bride's side's. A save that doesn't mention it, as from an older page, keeps it.
	if got := save(number(1)); got == nil || *got != 1 {
		t.Fatalf("bride's rooms %v, want 1", got)
	}
	if got := save(nil); got == nil || *got != 1 {
		t.Fatalf("bride's rooms %v after an unrelated save, want 1", got)
	}
	// The second bride's room waits though there are empty rooms; the groom's and the shared room fit.
	plan("Bride", "Bride", "Groom", "Both")
	fit(3, []int{1})
	// Fitting again counts the rooms already taken.
	fit(0, []int{1})
	// Over its share in one hotel (1 room used of 0), the side can't take its share in another.
	save(number(0))
	second, err := store.saveHotel(ctx, wedding, owner, hotelInput{Name: "Second", Add: map[string]int{"2": 2}, BrideRooms: number(1)})
	if err != nil {
		t.Fatal(err)
	}
	fit(0, []int{1})
	if _, err := store.saveHotel(ctx, wedding, owner, hotelInput{ID: second, Remove: true}); err != nil {
		t.Fatal(err)
	}
	if got := save(number(-1)); got != nil {
		t.Fatalf("still divided: %d", *got)
	}
	fit(1, []int{})
	for _, refused := range []int{-2, maxRooms + 1} {
		change := input
		change.BrideRooms = &refused
		if _, err := store.saveHotel(ctx, wedding, owner, change); !errors.Is(err, errWorkspaceInput) {
			t.Errorf("%d bride's rooms: got %v, want errWorkspaceInput", refused, err)
		}
	}
}
