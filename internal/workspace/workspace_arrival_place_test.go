package workspace

import (
	"context"
	"os"
	"testing"
	"time"
)

// Guests from different families can be given an arrival place together and
// share a pickup, which asks for a review only when that place then changes.
func TestArrivalPlace(t *testing.T) {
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
		VALUES ($1, 'Arrival place test') RETURNING id`, "arrival-place-test:"+workspaceSecret()).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	wedding, err := store.createWedding(ctx, owner, "Arrival place wedding", "2027-12-01", "Asia/Kolkata")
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
	for _, household := range []string{"Dubey", "Tiwari"} {
		if _, err := store.db.ExecContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household, transport_required)
			VALUES ($1, 'G' || gen_random_uuid(), $2, $2, 'Yes')`, wedding, household); err != nil {
			t.Fatal(err)
		}
	}
	guests := func() []liveGuest {
		t.Helper()
		guests, err := listLiveGuests(ctx, store.db, wedding, owner)
		if err != nil || len(guests) != 2 {
			t.Fatalf("guests %+v, %v", guests, err)
		}
		return guests
	}
	setPlace := func(place string, chosen ...liveGuest) {
		t.Helper()
		edit := guestBulkEdit{Field: "arrivalPlace", Value: place}
		for _, guest := range chosen {
			edit.Guests = append(edit.Guests, guestBulkTarget{ID: guest.ID, Revision: guest.Revision})
		}
		if updated, err := store.updateGuestBatch(ctx, wedding, owner, edit); err != nil || updated != int64(len(chosen)) {
			t.Fatalf("set %q: %d, %v", place, updated, err)
		}
	}
	needsReview := func(want bool) {
		t.Helper()
		pickups, err := listPickups(ctx, store.db, wedding, owner)
		if err != nil || len(pickups) != 1 || len(pickups[0].Passengers) != 2 || pickups[0].NeedsReview != want {
			t.Fatalf("expected one shared pickup with review %v: %+v, %v", want, pickups, err)
		}
	}
	for _, value := range []string{"", "Pune\nJunction"} {
		if (guestBulkEdit{Field: "arrivalPlace", Value: value}).column() != "" {
			t.Fatalf("%q was accepted as an arrival place", value)
		}
	}

	// The pickup is planned before anyone says where they get off.
	input := pickupInput{Date: "2027-11-30", Time: "07:30", PickupPoint: "Pune Junction, main gate", DropPoint: "Hotel", Status: "Planned"}
	for _, guest := range guests() {
		input.Passengers = append(input.Passengers, struct {
			ID       string
			Revision int
		}{guest.ID, guest.Revision})
	}
	if _, err := store.savePickup(ctx, wedding, owner, "", input); err != nil {
		t.Fatal(err)
	}
	needsReview(false)
	setPlace("Pune junction", guests()...)
	for _, guest := range guests() {
		if guest.ArrivalPlace != "Pune junction" {
			t.Fatalf("the place was not saved: %+v", guest)
		}
	}
	needsReview(false)
	setPlace("Shivaji Nagar", guests()[0])
	needsReview(true)
}
