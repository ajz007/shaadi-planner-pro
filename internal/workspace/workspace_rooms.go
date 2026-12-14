package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// The accommodation planner: rooms the organizers plan, with or without a
// hotel, and who shares each one. The browser proposes the sharing from the
// guest list; these endpoints store the result and single moves. Room rules
// (families together, men's and women's rooms) are warnings in the browser,
// never checks here: organizers may make any combination.

const maxRooms = 500

type plannedRoom struct {
	ID     string   `json:"id"`
	Label  string   `json:"label"`
	Beds   int      `json:"beds"`
	Guests []string `json:"guests"`
}

func validRoom(label string, beds int) bool {
	return validLabel(label, 60) && beds >= 1 && beds <= 12
}

func (s *workspaceStore) listRooms(ctx context.Context, wedding, actor string) ([]plannedRoom, error) {
	if err := s.requireOrganizer(ctx, wedding, actor); err != nil {
		return nil, err
	}
	return queryWorkspace(ctx, s.db, func(rows *sql.Rows, room *plannedRoom) error {
		var guests []byte
		if err := rows.Scan(&room.ID, &room.Label, &room.Beds, &guests); err != nil {
			return err
		}
		return json.Unmarshal(guests, &room.Guests)
	}, `SELECT r.id, r.label, r.beds, COALESCE((SELECT jsonb_agg(g.guest_id ORDER BY g.guest_id)
			FROM wedding_room_guests g WHERE g.wedding_id = r.wedding_id AND g.room_id = r.id), '[]'::jsonb)
		FROM wedding_rooms r WHERE r.wedding_id = $1 ORDER BY r.position, r.label, r.id`, wedding)
}

// replaceRooms swaps every planned room for a new plan, in one transaction.
func (s *workspaceStore) replaceRooms(ctx context.Context, wedding, actor string, rooms []plannedRoom) error {
	if len(rooms) > maxRooms {
		return errWorkspaceInput
	}
	seen := make(map[string]bool)
	for _, room := range rooms {
		if !validRoom(room.Label, room.Beds) {
			return errWorkspaceInput
		}
		for _, guest := range room.Guests {
			if !workspaceUUID.MatchString(guest) || seen[guest] {
				return errWorkspaceInput
			}
			seen[guest] = true
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1", wedding); err != nil {
		return err
	}
	for position, room := range rooms {
		var id string
		if err := tx.QueryRowContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position)
			VALUES ($1, $2, $3, $4) RETURNING id`, wedding, strings.TrimSpace(room.Label), room.Beds, position).Scan(&id); err != nil {
			return err
		}
		for _, guest := range room.Guests {
			// A guest from another wedding fails the foreign key.
			if _, err := tx.ExecContext(ctx, `INSERT INTO wedding_room_guests (wedding_id, guest_id, room_id)
				VALUES ($1, $2, $3)`, wedding, guest, id); err != nil {
				return errWorkspaceInput
			}
		}
	}
	return tx.Commit()
}

// moveGuest puts a guest in a room, in a new room (room "new", with beds),
// or in no room (room "").
func (s *workspaceStore) moveGuest(ctx context.Context, wedding, actor, guest, room string, beds int) (string, error) {
	if !workspaceUUID.MatchString(guest) || (room != "" && room != "new" && !workspaceUUID.MatchString(room)) {
		return "", errWorkspaceInput
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return "", err
	}
	var known bool
	if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM wedding_guests WHERE wedding_id = $1 AND id = $2)",
		wedding, guest).Scan(&known); err != nil {
		return "", err
	}
	if !known {
		return "", errWorkspaceNotFound
	}
	if room == "new" {
		var count int
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM wedding_rooms WHERE wedding_id = $1", wedding).Scan(&count); err != nil {
			return "", err
		}
		if count >= maxRooms || beds < 1 || beds > 12 {
			return "", errWorkspaceInput
		}
		if err := tx.QueryRowContext(ctx, `INSERT INTO wedding_rooms (wedding_id, label, beds, position)
			VALUES ($1, 'Room ' || ($2::int + 1), $3, $2) RETURNING id`, wedding, count, beds).Scan(&room); err != nil {
			return "", err
		}
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_room_guests WHERE wedding_id = $1 AND guest_id = $2", wedding, guest); err != nil {
		return "", err
	}
	if room != "" {
		result, err := tx.ExecContext(ctx, `INSERT INTO wedding_room_guests (wedding_id, guest_id, room_id)
			SELECT $1, $2, id FROM wedding_rooms WHERE wedding_id = $1 AND id = $3`, wedding, guest, room)
		if err != nil {
			return "", err
		}
		if changed, err := result.RowsAffected(); err != nil || changed != 1 {
			return "", errWorkspaceNotFound
		}
	}
	return room, tx.Commit()
}

// saveRoom renames a room, changes its beds, or removes it; its guests then
// have no room.
func (s *workspaceStore) saveRoom(ctx context.Context, wedding, actor, room, label string, beds int, remove bool) error {
	if !workspaceUUID.MatchString(room) || (!remove && !validRoom(label, beds)) {
		return errWorkspaceInput
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return err
	}
	var result sql.Result
	if remove {
		result, err = tx.ExecContext(ctx, "DELETE FROM wedding_rooms WHERE wedding_id = $1 AND id = $2", wedding, room)
	} else {
		result, err = tx.ExecContext(ctx, "UPDATE wedding_rooms SET label = $3, beds = $4 WHERE wedding_id = $1 AND id = $2",
			wedding, room, strings.TrimSpace(label), beds)
	}
	if err != nil {
		return err
	}
	if changed, err := result.RowsAffected(); err != nil || changed != 1 {
		return errWorkspaceNotFound
	}
	return tx.Commit()
}

type guestProfile struct {
	ID     string `json:"id"`
	Gender string `json:"gender"`
	Child  bool   `json:"child"`
}

// saveGuestProfiles sets gender and child for several guests at once, from
// the planner's quick check.
func (s *workspaceStore) saveGuestProfiles(ctx context.Context, wedding, actor string, profiles []guestProfile) error {
	if len(profiles) == 0 || len(profiles) > 2000 {
		return errWorkspaceInput
	}
	for _, profile := range profiles {
		if !workspaceUUID.MatchString(profile.ID) || (profile.Gender != "" && profile.Gender != "male" && profile.Gender != "female") {
			return errWorkspaceInput
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return err
	}
	for _, profile := range profiles {
		result, err := tx.ExecContext(ctx, `UPDATE wedding_guests SET gender = $3, child = $4 WHERE wedding_id = $1 AND id = $2`,
			wedding, profile.ID, profile.Gender, profile.Child)
		if err != nil {
			return err
		}
		if changed, err := result.RowsAffected(); err != nil || changed != 1 {
			return errWorkspaceNotFound
		}
	}
	return tx.Commit()
}

// lockOrganizedWedding checks the actor organizes the wedding and serializes
// planner writes for it, so two organizers' moves can't interleave.
func lockOrganizedWedding(ctx context.Context, tx *sql.Tx, wedding, actor string) error {
	var id string
	return scanWorkspace(tx.QueryRowContext(ctx, `SELECT w.id FROM weddings w WHERE w.id = $1 AND `+planningOrganizer+` FOR UPDATE OF w`,
		wedding, actor), &id)
}

func (a *workspaceHTTP) rooms(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	if r.Method == http.MethodGet {
		rooms, err := a.store.listRooms(ctx, wedding, actor)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]any{"rooms": rooms})
		return
	}
	switch action := r.PathValue("action"); action {
	case "plan":
		var input struct{ Rooms []plannedRoom }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if err := a.store.replaceRooms(ctx, wedding, actor, input.Rooms); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "move":
		var input struct {
			Guest, Room string
			Beds        int
		}
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		room, err := a.store.moveGuest(ctx, wedding, actor, input.Guest, input.Room, input.Beds)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]string{"room": room})
	case "profiles":
		var input struct{ Guests []guestProfile }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if err := a.store.saveGuestProfiles(ctx, wedding, actor, input.Guests); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		// Any other action names a room: rename, change beds or remove it.
		var input struct {
			Label  string
			Beds   int
			Remove bool
		}
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if err := a.store.saveRoom(ctx, wedding, actor, action, input.Label, input.Beds, input.Remove); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
