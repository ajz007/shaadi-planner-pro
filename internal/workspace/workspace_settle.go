package workspace

import (
	"context"
	"database/sql"
	"net/http"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// personWeight is one person's relative share of vendor costs.
type personWeight struct {
	PersonID string `json:"personId"`
	Weight   int    `json:"weight"`
}

type settlement struct {
	ID     string `json:"id"`
	From   string `json:"from"`
	To     string `json:"to"`
	Amount int64  `json:"amount"`
	Date   string `json:"date"`
	Notes  string `json:"notes"`
	Voided bool   `json:"voided"`
}

type settleBalance struct {
	PersonID string `json:"personId"`
	Paid     int64  `json:"paid"`
	Share    int64  `json:"share"`
	Sent     int64  `json:"sent"`
	Received int64  `json:"received"`
	Net      int64  `json:"net"`
}

type settleTransfer struct {
	From   string `json:"from"`
	To     string `json:"to"`
	Amount int64  `json:"amount"`
}

type settleResult struct {
	Balances  []settleBalance  `json:"balances"`
	Transfers []settleTransfer `json:"transfers"`
	// Paid amounts with no recorded payer, such as imported opening balances.
	Unattributed int64 `json:"unattributed"`
	// Attributed amounts on contracts with no split; each payer carries their own.
	Unshared int64 `json:"unshared"`
}

// splitByWeight divides amount by weight using the largest remainder, so parts always add up to amount.
func splitByWeight(amount int64, weights []personWeight) map[string]int64 {
	parts := map[string]int64{}
	var total int64
	for _, w := range weights {
		total += int64(w.Weight)
	}
	if total <= 0 || amount == 0 {
		return parts
	}
	type remainder struct {
		person string
		rest   int64
	}
	rests := make([]remainder, 0, len(weights))
	left := amount
	for _, w := range weights {
		share := amount * int64(w.Weight)
		parts[w.PersonID] += share / total
		left -= share / total
		rests = append(rests, remainder{w.PersonID, share % total})
	}
	sort.SliceStable(rests, func(i, j int) bool {
		if rests[i].rest != rests[j].rest {
			return rests[i].rest > rests[j].rest
		}
		return rests[i].person < rests[j].person
	})
	for i := 0; left > 0; i, left = i+1, left-1 {
		parts[rests[i%len(rests)].person]++
	}
	return parts
}

// computeSettleUp works out what each person paid, their fair share of what has been paid so far,
// and the fewest transfers that even everyone out.
func computeSettleUp(contracts []vendorContract, defaults []personWeight, overrides map[string][]personWeight,
	settlements []settlement) settleResult {
	balances := map[string]*settleBalance{}
	get := func(person string) *settleBalance {
		if balances[person] == nil {
			balances[person] = &settleBalance{PersonID: person}
		}
		return balances[person]
	}
	for _, w := range defaults {
		get(w.PersonID)
	}
	var result settleResult
	for _, contract := range contracts {
		var attributed int64
		byPayer := map[string]int64{}
		if contract.OpeningPaidBy != nil {
			byPayer[*contract.OpeningPaidBy] += contract.OpeningPaid
		} else {
			result.Unattributed += contract.OpeningPaid
		}
		for _, payment := range contract.Payments {
			switch {
			case payment.Voided:
			case payment.PaidBy == nil:
				result.Unattributed += payment.Amount
			default:
				byPayer[*payment.PaidBy] += payment.Amount
			}
		}
		for person, amount := range byPayer {
			get(person).Paid += amount
			attributed += amount
		}
		weights := defaults
		if override := overrides[contract.ID]; len(override) > 0 {
			weights = override
		}
		if len(weights) == 0 {
			result.Unshared += attributed
			for person, amount := range byPayer {
				get(person).Share += amount
			}
			continue
		}
		for person, amount := range splitByWeight(attributed, weights) {
			get(person).Share += amount
		}
	}
	for _, s := range settlements {
		if s.Voided {
			continue
		}
		get(s.From).Sent += s.Amount
		get(s.To).Received += s.Amount
	}
	var creditors, debtors []*settleBalance
	for _, b := range balances {
		b.Net = b.Paid + b.Sent - b.Received - b.Share
		result.Balances = append(result.Balances, *b)
		if b.Net > 0 {
			creditors = append(creditors, &settleBalance{PersonID: b.PersonID, Net: b.Net})
		} else if b.Net < 0 {
			debtors = append(debtors, &settleBalance{PersonID: b.PersonID, Net: -b.Net})
		}
	}
	largestFirst := func(items []*settleBalance) {
		sort.Slice(items, func(i, j int) bool {
			if items[i].Net != items[j].Net {
				return items[i].Net > items[j].Net
			}
			return items[i].PersonID < items[j].PersonID
		})
	}
	largestFirst(creditors)
	largestFirst(debtors)
	for c, d := 0, 0; c < len(creditors) && d < len(debtors); {
		amount := min(creditors[c].Net, debtors[d].Net)
		result.Transfers = append(result.Transfers, settleTransfer{From: debtors[d].PersonID, To: creditors[c].PersonID, Amount: amount})
		creditors[c].Net -= amount
		debtors[d].Net -= amount
		if creditors[c].Net == 0 {
			c++
		}
		if debtors[d].Net == 0 {
			d++
		}
	}
	sort.Slice(result.Balances, func(i, j int) bool {
		if result.Balances[i].Net != result.Balances[j].Net {
			return result.Balances[i].Net > result.Balances[j].Net
		}
		return result.Balances[i].PersonID < result.Balances[j].PersonID
	})
	if result.Balances == nil {
		result.Balances = []settleBalance{}
	}
	if result.Transfers == nil {
		result.Transfers = []settleTransfer{}
	}
	return result
}

type settleUpData struct {
	People      []workspacePerson         `json:"people"`
	Shares      []personWeight            `json:"shares"`
	Overrides   map[string][]personWeight `json:"overrides"`
	Contracts   []settleContract          `json:"contracts"`
	Settlements []settlement              `json:"settlements"`
	Result      settleResult              `json:"result"`
}

type settleContract struct {
	ID       string `json:"id"`
	Vendor   string `json:"vendor"`
	Category string `json:"category"`
}

func scanWeights(ctx context.Context, db workspaceRowsQueryer, query string, args ...any) ([]personWeight, error) {
	return queryWorkspace(ctx, db, func(rows *sql.Rows, w *personWeight) error {
		return rows.Scan(&w.PersonID, &w.Weight)
	}, query, args...)
}

func loadSettleUp(ctx context.Context, db workspaceRowsQueryer, wedding, actor string) (settleUpData, error) {
	finance, err := listFinance(ctx, db, wedding, actor)
	if err != nil {
		return settleUpData{}, err
	}
	data := settleUpData{Overrides: map[string][]personWeight{}, Contracts: []settleContract{}}
	data.People, err = queryWorkspace(ctx, db, func(rows *sql.Rows, person *workspacePerson) error {
		return rows.Scan(&person.ID, &person.Name)
	}, `SELECT id, name FROM wedding_people WHERE wedding_id = $1 AND `+financeRead+` ORDER BY lower(name), id`, wedding, actor)
	if err != nil {
		return settleUpData{}, err
	}
	data.Shares, err = scanWeights(ctx, db, `SELECT person_id, weight FROM wedding_cost_shares
		WHERE wedding_id = $1 AND `+financeRead+` ORDER BY person_id`, wedding, actor)
	if err != nil {
		return settleUpData{}, err
	}
	type override struct {
		contract string
		personWeight
	}
	overrides, err := queryWorkspace(ctx, db, func(rows *sql.Rows, o *override) error {
		return rows.Scan(&o.contract, &o.PersonID, &o.Weight)
	}, `SELECT contract_id, person_id, weight FROM wedding_contract_shares
		WHERE wedding_id = $1 AND `+financeRead+` ORDER BY contract_id, person_id`, wedding, actor)
	if err != nil {
		return settleUpData{}, err
	}
	for _, o := range overrides {
		data.Overrides[o.contract] = append(data.Overrides[o.contract], o.personWeight)
	}
	data.Settlements, err = queryWorkspace(ctx, db, func(rows *sql.Rows, s *settlement) error {
		return rows.Scan(&s.ID, &s.From, &s.To, &s.Amount, &s.Date, &s.Notes, &s.Voided)
	}, `SELECT id, from_person, to_person, amount_paise, settled_on::text, notes, voided_at IS NOT NULL
		FROM wedding_settlements WHERE wedding_id = $1 AND `+financeRead+` ORDER BY settled_on DESC, id`, wedding, actor)
	if err != nil {
		return settleUpData{}, err
	}
	for _, contract := range finance.Contracts {
		data.Contracts = append(data.Contracts, settleContract{ID: contract.ID, Category: contract.Values[0], Vendor: contract.Values[1]})
	}
	data.Result = computeSettleUp(finance.Contracts, data.Shares, data.Overrides, data.Settlements)
	return data, nil
}

func (a *workspaceHTTP) settleUp(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if err := a.requireFinanceAccess(r.Context(), wedding, actor, financeRead); err != nil {
		workspaceFailure(w, err)
		return
	}
	data, err := loadSettleUp(r.Context(), a.store.db, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, data)
}

// saveShares replaces the wedding's default split ("default") or one contract's override split.
func (s *workspaceStore) saveShares(ctx context.Context, wedding, actor, target string, input financeInput) error {
	seen := map[string]bool{}
	for _, w := range input.Shares {
		if !workspaceUUID.MatchString(w.PersonID) || seen[w.PersonID] || w.Weight < 0 || w.Weight > 1000 {
			return errWorkspaceInput
		}
		seen[w.PersonID] = true
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var allowed bool
	if err := tx.QueryRowContext(ctx, "SELECT "+financeWrite, wedding, actor).Scan(&allowed); err != nil {
		return err
	}
	if !allowed {
		return errWorkspaceNotFound
	}
	if target == "default" {
		// Serialize replacements of the wedding split; two at once would collide on re-insert.
		if _, err := tx.ExecContext(ctx, "SELECT id FROM weddings WHERE id = $1 FOR UPDATE", wedding); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_cost_shares WHERE wedding_id = $1", wedding); err != nil {
			return err
		}
	} else {
		var contract string
		if err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT id FROM wedding_contracts WHERE wedding_id = $1 AND id = $2 FOR UPDATE`,
			wedding, target), &contract); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_contract_shares WHERE contract_id = $1", target); err != nil {
			return err
		}
	}
	for _, w := range input.Shares {
		if w.Weight == 0 {
			continue
		}
		if target == "default" {
			_, err = tx.ExecContext(ctx, `INSERT INTO wedding_cost_shares (wedding_id, person_id, weight) VALUES ($1, $2, $3)`,
				wedding, w.PersonID, w.Weight)
		} else {
			_, err = tx.ExecContext(ctx, `INSERT INTO wedding_contract_shares (wedding_id, contract_id, person_id, weight)
				VALUES ($1, $2, $3, $4)`, wedding, target, w.PersonID, w.Weight)
		}
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

// changeSettlement records a transfer between two people ("new") or voids one.
func (s *workspaceStore) changeSettlement(ctx context.Context, wedding, actor, id string, input financeInput) (string, error) {
	if id != "new" {
		if !input.VoidSettlement {
			return "", errWorkspaceInput
		}
		err := scanWorkspace(s.db.QueryRowContext(ctx, `UPDATE wedding_settlements SET voided_at = now()
			WHERE wedding_id = $1 AND id = $3 AND voided_at IS NULL AND `+financeWrite+` RETURNING id`, wedding, actor, id), &id)
		if err == errWorkspaceNotFound {
			err = errWorkspaceConflict
		}
		return id, err
	}
	amount, valid := parseFinanceAmount(input.Amount)
	notes := strings.TrimSpace(input.Notes)
	_, dateErr := time.Parse(time.DateOnly, input.Date)
	if !valid || amount <= 0 || dateErr != nil || utf8.RuneCountInString(notes) > 500 ||
		!workspaceUUID.MatchString(input.From) || !workspaceUUID.MatchString(input.To) || input.From == input.To {
		return "", errWorkspaceInput
	}
	err := scanWorkspace(s.db.QueryRowContext(ctx, `INSERT INTO wedding_settlements
		(wedding_id, from_person, to_person, amount_paise, settled_on, notes, recorded_by)
		SELECT $1, $3, $4, $5, $6, $7, $2 WHERE `+financeWrite+` RETURNING id`,
		wedding, actor, input.From, input.To, amount, input.Date, notes), &id)
	return id, err
}
