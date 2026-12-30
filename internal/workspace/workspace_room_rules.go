package workspace

import (
	"context"
	"database/sql"
	"errors"
)

// roomRules is how the organizers like rooms filled. When saving, what isn't
// sent stays as it was.
type roomRules struct {
	KeepSides *bool `json:"keepSides"`
	Reuse     *bool `json:"reuse"`
	Borrow    *bool `json:"borrow"`
	// Extra is how many mattresses the planner may add to a room by itself.
	Extra *int `json:"extra"`
	// Spare is how many rooms of each side or group stay empty for late guests.
	Spare *int `json:"spare"`
	// Guess places guests whose dates are guessed.
	Guess *bool `json:"guess"`
	// HoldEarly counts an arrival before 6 am as the night before.
	HoldEarly *bool `json:"holdEarly"`
}

func (s *workspaceStore) loadRoomRules(ctx context.Context, wedding string) (roomRules, error) {
	var rules roomRules
	err := s.db.QueryRowContext(ctx, `SELECT keep_sides, reuse_rooms, borrow_rooms, extra_mattresses, spare_rooms, guess_dates, hold_early
		FROM wedding_room_rules WHERE wedding_id = $1`, wedding).Scan(&rules.KeepSides, &rules.Reuse, &rules.Borrow, &rules.Extra, &rules.Spare, &rules.Guess, &rules.HoldEarly)
	if errors.Is(err, sql.ErrNoRows) {
		yes, no, none := true, false, 0
		return roomRules{KeepSides: &yes, Reuse: &yes, Borrow: &no, Extra: &none, Spare: &none, Guess: &yes, HoldEarly: &no}, nil
	}
	return rules, err
}

func (s *workspaceStore) saveRoomRules(ctx context.Context, wedding, actor string, rules roomRules) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockOrganizedWedding(ctx, tx, wedding, actor); err != nil {
		return err
	}
	if err := storeRoomRules(ctx, tx, wedding, rules); err != nil {
		return err
	}
	return tx.Commit()
}

// storeRoomRules needs the wedding locked by lockOrganizedWedding.
func storeRoomRules(ctx context.Context, tx *sql.Tx, wedding string, rules roomRules) error {
	if (rules.Extra != nil && (*rules.Extra < 0 || *rules.Extra > 1)) || (rules.Spare != nil && (*rules.Spare < 0 || *rules.Spare > 10)) {
		return errWorkspaceInput
	}
	_, err := tx.ExecContext(ctx, `INSERT INTO wedding_room_rules AS saved
		(wedding_id, keep_sides, reuse_rooms, borrow_rooms, extra_mattresses, spare_rooms, guess_dates, hold_early)
		VALUES ($1, COALESCE($2, true), COALESCE($3, true), COALESCE($4, false), COALESCE($5::smallint, 0), COALESCE($6::smallint, 0), COALESCE($7, true), COALESCE($8, false))
		ON CONFLICT (wedding_id) DO UPDATE SET keep_sides = COALESCE($2, saved.keep_sides), reuse_rooms = COALESCE($3, saved.reuse_rooms),
			borrow_rooms = COALESCE($4, saved.borrow_rooms), extra_mattresses = COALESCE($5::smallint, saved.extra_mattresses),
			spare_rooms = COALESCE($6::smallint, saved.spare_rooms), guess_dates = COALESCE($7, saved.guess_dates), hold_early = COALESCE($8, saved.hold_early)`,
		wedding, rules.KeepSides, rules.Reuse, rules.Borrow, rules.Extra, rules.Spare, rules.Guess, rules.HoldEarly)
	return err
}
