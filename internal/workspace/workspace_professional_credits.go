package workspace

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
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
	// The owner can still add their one free wedding, or it waits unused in another of their agencies.
	FreeWedding   bool   `json:"freeWedding,omitempty"`
	FreeWeddingIn string `json:"freeWeddingIn,omitempty"`
}

// An agency made before the free wedding was automatic has none, so its owner can add
// it. Anyone given complimentary credits before has had theirs.
func (a *workspaceHTTP) freeWeddingUnclaimed(ctx context.Context, db workspaceQueryer, actor string) (bool, error) {
	var unclaimed bool
	err := scanWorkspace(db.QueryRowContext(ctx, `SELECT NOT EXISTS (SELECT 1 FROM professional_credit_grants WHERE source=$1)
		AND NOT EXISTS (SELECT 1 FROM professional_credit_grants g JOIN professional_organizations o ON o.id=g.organization_id
			WHERE o.owner_account_id=$2 AND g.mode=$3 AND g.kind='complimentary')`,
		freeWeddingSource(a.professionalCreditMode, actor), actor, a.professionalCreditMode), &unclaimed)
	return unclaimed, err
}

func (a *workspaceHTTP) claimFreeWedding(w http.ResponseWriter, r *http.Request, actor string) {
	org := r.PathValue("organization")
	if !workspaceUUID.MatchString(org) || a.professionalCreditMode == "" {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	allowed, err := a.canCreateProfessional(ctx, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if !allowed {
		httpx.Fail(w, http.StatusForbidden, "The free wedding is for approved pilot accounts.")
		return
	}
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	// The account is locked first, as when creating an organization, so two agencies can't both claim.
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT id FROM workspace_accounts WHERE id=$1 FOR NO KEY UPDATE`, actor), new(string))
	if err == nil {
		err = lockProfessionalOwner(ctx, tx, org, actor)
	}
	var unclaimed bool
	if err == nil {
		unclaimed, err = a.freeWeddingUnclaimed(ctx, tx, actor)
	}
	if err == nil && !unclaimed {
		httpx.Fail(w, http.StatusConflict, "Your free wedding has already been added.")
		return
	}
	if err == nil {
		_, _, err = grantComplimentaryCredits(ctx, tx, a.professionalCreditMode, org, freeWeddingSource(a.professionalCreditMode, actor), 1)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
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
	if status.Available > 0 {
		return status, nil
	}
	allowed, err := a.canCreateProfessional(ctx, actor)
	if err == nil && allowed {
		status.FreeWedding, err = a.freeWeddingUnclaimed(ctx, a.store.db, actor)
	}
	if err != nil || status.FreeWedding {
		return status, err
	}
	err = scanWorkspace(a.store.db.QueryRowContext(ctx, `SELECT o.name FROM professional_credit_grants g
		JOIN professional_organizations o ON o.id=g.organization_id AND o.owner_account_id=$2
		JOIN professional_wedding_credits c ON c.grant_id=g.id AND c.consumed_at IS NULL AND c.revoked_at IS NULL
		WHERE g.source=$1 LIMIT 1`, freeWeddingSource(a.professionalCreditMode, actor), actor), &status.FreeWeddingIn)
	if errors.Is(err, errWorkspaceNotFound) {
		err = nil
	}
	return status, err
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
