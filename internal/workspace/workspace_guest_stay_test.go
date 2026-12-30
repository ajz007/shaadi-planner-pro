package workspace

import (
	"context"
	"os"
	"slices"
	"testing"
	"time"
)

func TestGuestStays(t *testing.T) {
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
	prefix := "stays-test:" + workspaceSecret() + ":"
	var owner string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
		VALUES ($1, 'Stays test') RETURNING id`, prefix+"owner").Scan(&owner); err != nil {
		t.Fatal(err)
	}
	wedding, err := store.createWedding(ctx, owner, "Stays wedding", "2027-12-01", "Asia/Kolkata")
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
	guest := func(id, name string) string {
		t.Helper()
		var guest string
		if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household)
			VALUES ($1, $2, $3, '') RETURNING id`, wedding, id, name).Scan(&guest); err != nil {
			t.Fatal(err)
		}
		return guest
	}
	rajiv, sunita, neighbour := guest("G1", "Rajiv"), guest("G2", "Sunita"), guest("G3", "Neighbour")
	var function, link, other string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_functions (wedding_id, name, venue, starts_at)
		VALUES ($1, 'Wedding', '', '2027-12-01T19:00:00+05:30') RETURNING id`, wedding).Scan(&function); err != nil {
		t.Fatal(err)
	}
	for _, target := range []*string{&link, &other} {
		if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_rsvp_links (wedding_id, label, token_hash, expires_at)
			VALUES ($1, 'Household', $2, now() + interval '1 day') RETURNING id`, wedding, inviteHash(workspaceSecret())).Scan(target); err != nil {
			t.Fatal(err)
		}
	}
	// Rajiv and Sunita are on this household's link; the neighbour is on another.
	for guest, on := range map[string]string{rajiv: link, sunita: link, neighbour: other} {
		if _, err := store.db.ExecContext(ctx, `INSERT INTO wedding_rsvp_invitations (wedding_id, link_id, guest_id, function_id)
			VALUES ($1, $2, $3, $4)`, wedding, on, guest, function); err != nil {
			t.Fatal(err)
		}
	}
	hotel, err := store.saveHotel(ctx, wedding, owner, hotelInput{Name: "Lake View", CheckIn: "2027-11-30", CheckOut: "2027-12-02", Sets: []roomSet{{roomSetKey: roomSetKey{Beds: 3}, Count: 1}}})
	if err != nil {
		t.Fatal(err)
	}
	rooms, err := store.listRooms(ctx, wedding, owner)
	if err != nil || len(rooms) != 1 {
		t.Fatalf("rooms: %+v, %v", rooms, err)
	}
	room := rooms[0]
	for _, id := range []string{rajiv, sunita, neighbour} {
		if _, err := store.moveGuest(ctx, wedding, owner, id, room.ID, 0); err != nil {
			t.Fatal(err)
		}
	}
	read := func() []guestStay {
		t.Helper()
		tx, err := store.db.BeginTx(ctx, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback()
		stays, err := listGuestStays(ctx, tx, wedding, link)
		if err != nil {
			t.Fatal(err)
		}
		return stays
	}
	// Not confirmed yet: nothing shows.
	if stays := read(); len(stays) != 0 {
		t.Fatalf("an unconfirmed room showed: %+v", stays)
	}
	confirmed, number := "confirmed", "305"
	if err := store.saveRoom(ctx, wedding, owner, room.ID, roomInput{Label: room.Label, Beds: room.Beds, Status: &confirmed, Number: &number}); err != nil {
		t.Fatal(err)
	}
	// Confirmed, but a new hotel starts hidden from guests.
	if stays := read(); len(stays) != 0 {
		t.Fatalf("a hidden hotel's room showed: %+v", stays)
	}
	show := true
	if _, err := store.saveHotel(ctx, wedding, owner, hotelInput{ID: hotel, Name: "Lake View", CheckIn: "2027-11-30", CheckOut: "2027-12-02",
		ShowGuests: &show}); err != nil {
		t.Fatal(err)
	}
	stays := read()
	if len(stays) != 1 || stays[0].Hotel != "Lake View" || stays[0].Number != "305" || stays[0].CheckIn != "2027-11-30" ||
		stays[0].CheckOut != "2027-12-02" || !slices.Equal(stays[0].Guests, []string{"Rajiv", "Sunita"}) {
		t.Fatalf("household's stay: %+v", stays)
	}
	// The dates are the household's own: Rajiv arrives early, and a neighbour leaving late changes nothing.
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_guests SET departure_date = '2027-12-03' WHERE id = $1`, neighbour); err != nil {
		t.Fatal(err)
	}
	if _, err := store.db.ExecContext(ctx, `UPDATE wedding_guests SET arrival_date = '2027-11-29' WHERE id = $1`, rajiv); err != nil {
		t.Fatal(err)
	}
	if stays := read(); len(stays) != 1 || stays[0].CheckIn != "2027-11-29" || stays[0].CheckOut != "2027-12-02" {
		t.Fatalf("household dates: %+v", stays)
	}
	// Each guest's own line in the Guest List uses their own dates.
	links := map[string][]guestPlanLink{}
	if _, err := (&workspaceHTTP{store: store}).plannerRoomLinks(ctx, wedding, links); err != nil {
		t.Fatal(err)
	}
	if got := links["G2"]; len(got) != 1 || got[0].Detail != "2027-11-30 – 2027-12-02 · Confirmed" {
		t.Errorf("Sunita's stay: %+v", got)
	}
	if got := links["G1"]; len(got) != 1 || got[0].Detail != "2027-11-29 – 2027-12-02 · Confirmed" {
		t.Errorf("Rajiv's stay: %+v", got)
	}
}
