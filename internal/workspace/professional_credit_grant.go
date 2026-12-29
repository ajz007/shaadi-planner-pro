package workspace

import (
	"context"
	"database/sql"
	"errors"
	"strings"
)

// GrantProfessionalCredits is the operator's command for complimentary credits. A
// planner's one free wedding is added with their first organization instead, by the
// planner if that organization is older (claimFreeWedding), or by the admin from
// /admin (giveFreeWedding).
// A support case is unique, and repeating it cannot issue another grant.
func GrantProfessionalCredits(ctx context.Context, connection, mode, org, supportCase string, quantity int) (string, bool, error) {
	if connection == "" {
		return "", false, errors.New("set SHAADI_DATABASE_URL to the workspace database")
	}
	if !workspaceUUID.MatchString(org) || !familyPassSupportCase.MatchString(supportCase) ||
		(mode != "test" && mode != "live") || quantity < 1 || quantity > 100 {
		return "", false, errors.New("provide an organization UUID, test or live mode, a support case reference and 1–100 credits")
	}
	db, err := sql.Open("pgx", connection)
	if err != nil {
		return "", false, errors.New("could not open workspace database")
	}
	defer db.Close()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return "", false, err
	}
	defer tx.Rollback()
	id, created, err := grantComplimentaryCredits(ctx, tx, mode, org, "support:"+supportCase, quantity)
	if err != nil {
		return "", false, err
	}
	if err := tx.Commit(); err != nil {
		return "", false, err
	}
	return id, created, nil
}

// grantComplimentaryCredits adds free wedding credits once for each source, which
// is unique, so repeating a grant never adds more.
func grantComplimentaryCredits(ctx context.Context, tx *sql.Tx, mode, org, source string, quantity int) (string, bool, error) {
	var id string
	err := tx.QueryRowContext(ctx, `INSERT INTO professional_credit_grants (organization_id,mode,source,kind,quantity)
		SELECT id,$2,$3,'complimentary',$4 FROM professional_organizations WHERE id=$1
		ON CONFLICT(source) DO NOTHING RETURNING id`, org, mode, source, quantity).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		var existingOrg, existingMode, kind string
		var existingQuantity int
		err = tx.QueryRowContext(ctx, `SELECT id,organization_id,mode,kind,quantity FROM professional_credit_grants WHERE source=$1`,
			source).Scan(&id, &existingOrg, &existingMode, &kind, &existingQuantity)
		if errors.Is(err, sql.ErrNoRows) {
			return "", false, errors.New("organization not found")
		}
		if err == nil && (!strings.EqualFold(existingOrg, org) || existingMode != mode || kind != "complimentary" || existingQuantity != quantity) {
			return "", false, errors.New("this support case already has a different grant")
		}
		return id, false, err
	}
	if err != nil {
		return "", false, err
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO professional_wedding_credits (grant_id)
		SELECT $1 FROM generate_series(1,$2::integer)`, id, quantity)
	return id, err == nil, err
}

// freeWeddingSource names the one free wedding each planner gets. The
// planner's account is in it, so a second agency doesn't get another.
func freeWeddingSource(mode, account string) string {
	return "free-wedding:" + mode + ":" + account
}
