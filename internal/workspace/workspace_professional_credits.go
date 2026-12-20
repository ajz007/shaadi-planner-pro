package workspace

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

var errProfessionalCreditRequired = errors.New("professional wedding credit required")

type professionalCreditGrant struct {
	ID        string    `json:"id"`
	Kind      string    `json:"kind"`
	Quantity  int       `json:"quantity"`
	Available int       `json:"available"`
	Used      int       `json:"used"`
	Revoked   int       `json:"revoked"`
	GrantedAt time.Time `json:"grantedAt"`
}

type professionalCreditStatus struct {
	Available int                       `json:"available"`
	Used      int                       `json:"used"`
	Revoked   int                       `json:"revoked"`
	Grants    []professionalCreditGrant `json:"grants"`
}

func (a *workspaceHTTP) professionalCredits(ctx context.Context, org, actor string) (*professionalCreditStatus, error) {
	grants, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *professionalCreditGrant) error {
		return row.Scan(&item.ID, &item.Kind, &item.Quantity, &item.Available, &item.Used, &item.Revoked, &item.GrantedAt)
	}, `SELECT g.id, g.kind, g.quantity,
		count(c.id) FILTER (WHERE c.consumed_at IS NULL AND c.revoked_at IS NULL),
		count(c.id) FILTER (WHERE c.consumed_at IS NOT NULL),
		count(c.id) FILTER (WHERE c.revoked_at IS NOT NULL),
		g.granted_at
		FROM professional_credit_grants g
		JOIN professional_organizations o ON o.id=g.organization_id
		JOIN professional_wedding_credits c ON c.grant_id=g.id
		WHERE g.organization_id=$1 AND o.owner_account_id=$2 AND g.mode=$3
		GROUP BY g.id ORDER BY g.granted_at DESC,g.id`, org, actor, a.professionalCreditMode)
	if err != nil {
		return nil, err
	}
	status := &professionalCreditStatus{Grants: grants}
	for _, grant := range grants {
		status.Available += grant.Available
		status.Used += grant.Used
		status.Revoked += grant.Revoked
	}
	return status, nil
}

// The caller already holds the verified organization's owner lock.
// Reservation, wedding creation, mapping and template application all use
// the caller's transaction. Retention never restores a spent credit.
func (a *workspaceHTTP) createWeddingWithCredit(ctx context.Context, tx *sql.Tx, org, actor, name, date, zone string) (string, error) {
	var expired bool
	if err := tx.QueryRowContext(ctx, `SELECT (($1::date + 91)::timestamp AT TIME ZONE $2) <= now()`, date, zone).Scan(&expired); err != nil {
		return "", err
	}
	if expired {
		return "", errFamilyWeddingExpired
	}
	var credit string
	err := tx.QueryRowContext(ctx, `SELECT c.id FROM professional_wedding_credits c
		JOIN professional_credit_grants g ON g.id=c.grant_id
		WHERE g.organization_id=$1 AND g.mode=$2 AND c.consumed_at IS NULL AND c.revoked_at IS NULL
		ORDER BY g.granted_at,g.id,c.id LIMIT 1 FOR UPDATE OF c`, org, a.professionalCreditMode).Scan(&credit)
	if errors.Is(err, sql.ErrNoRows) {
		return "", errProfessionalCreditRequired
	}
	if err != nil {
		return "", err
	}
	wedding, err := createWorkspaceWedding(ctx, tx, actor, name, date, zone)
	if err != nil {
		return "", err
	}
	_, err = tx.ExecContext(ctx, `UPDATE professional_wedding_credits SET wedding_id=$1,consumed_at=now()
		WHERE id=$2`, wedding, credit)
	return wedding, err
}
