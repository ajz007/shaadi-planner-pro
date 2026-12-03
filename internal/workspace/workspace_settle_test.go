package workspace

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"
)

func paidBy(person string) *string { return &person }

func payments(entries ...any) []vendorPayment {
	var list []vendorPayment
	for i := 0; i < len(entries); i += 2 {
		payment := vendorPayment{Amount: int64(entries[i+1].(int))}
		if person := entries[i].(string); person != "" {
			payment.PaidBy = paidBy(person)
		}
		list = append(list, payment)
	}
	return list
}

func balanceOf(t *testing.T, result settleResult, person string) settleBalance {
	t.Helper()
	for _, b := range result.Balances {
		if b.PersonID == person {
			return b
		}
	}
	t.Fatalf("no balance for %s in %+v", person, result.Balances)
	return settleBalance{}
}

func TestSplitByWeightAddsUp(t *testing.T) {
	parts := splitByWeight(100, []personWeight{{"a", 1}, {"b", 1}, {"c", 1}})
	if parts["a"]+parts["b"]+parts["c"] != 100 || parts["a"] != 34 || parts["b"] != 33 || parts["c"] != 33 {
		t.Fatalf("uneven split: %+v", parts)
	}
	parts = splitByWeight(1000001, []personWeight{{"a", 2}, {"b", 1}})
	if parts["a"]+parts["b"] != 1000001 || parts["a"] != 666667 || parts["b"] != 333334 {
		t.Fatalf("weighted split: %+v", parts)
	}
	if len(splitByWeight(500, nil)) != 0 {
		t.Fatal("split without weights")
	}
}

func TestSettleUpEqualSplit(t *testing.T) {
	contracts := []vendorContract{
		{financeRecord: financeRecord{ID: "caterer"}, Payments: payments("papa", 90000, "mama", 30000)},
		{financeRecord: financeRecord{ID: "decor"}, Payments: payments("papa", 30000)},
	}
	shares := []personWeight{{"papa", 1}, {"mama", 1}, {"chacha", 1}}
	result := computeSettleUp(contracts, shares, nil, nil)
	// 150000 paid in all; each person's share is 50000.
	if b := balanceOf(t, result, "papa"); b.Paid != 120000 || b.Share != 50000 || b.Net != 70000 {
		t.Fatalf("papa: %+v", b)
	}
	if b := balanceOf(t, result, "chacha"); b.Paid != 0 || b.Net != -50000 {
		t.Fatalf("chacha: %+v", b)
	}
	want := []settleTransfer{{"chacha", "papa", 50000}, {"mama", "papa", 20000}}
	if len(result.Transfers) != len(want) {
		t.Fatalf("transfers: %+v", result.Transfers)
	}
	for i := range want {
		if result.Transfers[i] != want[i] {
			t.Fatalf("transfer %d: %+v, want %+v", i, result.Transfers[i], want[i])
		}
	}
}

func TestSettleUpOverridesUnattributedAndVoids(t *testing.T) {
	opening := "mama"
	contracts := []vendorContract{
		// Papa alone covers the band, but Mama paid the advance.
		{financeRecord: financeRecord{ID: "band"}, OpeningPaid: 10000, OpeningPaidBy: &opening},
		// An imported balance and an old payment have no payer, and a voided payment is ignored.
		{financeRecord: financeRecord{ID: "hall"}, OpeningPaid: 5000,
			Payments: append(payments("", 7000, "papa", 20000), vendorPayment{Amount: 99999, PaidBy: paidBy("papa"), Voided: true})},
	}
	shares := []personWeight{{"papa", 1}, {"mama", 1}}
	overrides := map[string][]personWeight{"band": {{"papa", 1}}}
	result := computeSettleUp(contracts, shares, overrides, nil)
	if result.Unattributed != 12000 {
		t.Fatalf("unattributed: %d", result.Unattributed)
	}
	// Band: Papa owes all 10000 that Mama paid. Hall: 20000 split 10000 each, Papa paid it.
	if b := balanceOf(t, result, "papa"); b.Paid != 20000 || b.Share != 20000 || b.Net != 0 {
		t.Fatalf("papa: %+v", b)
	}
	if b := balanceOf(t, result, "mama"); b.Paid != 10000 || b.Share != 10000 || b.Net != 0 {
		t.Fatalf("mama: %+v", b)
	}
	if len(result.Transfers) != 0 {
		t.Fatalf("expected no transfers: %+v", result.Transfers)
	}
}

func TestSettleUpSettlementsAndUnsharedCosts(t *testing.T) {
	contracts := []vendorContract{{financeRecord: financeRecord{ID: "venue"}, Payments: payments("papa", 60000, "mama", 0)}}
	// Without any split, each payer carries their own payments and nobody owes anyone.
	result := computeSettleUp(contracts, nil, nil, nil)
	if result.Unshared != 60000 || len(result.Transfers) != 0 || balanceOf(t, result, "papa").Net != 0 {
		t.Fatalf("unshared: %+v", result)
	}
	shares := []personWeight{{"papa", 1}, {"mama", 1}, {"chacha", 1}}
	settled := []settlement{
		{From: "mama", To: "papa", Amount: 20000},
		{From: "chacha", To: "papa", Amount: 5000},
		{From: "chacha", To: "papa", Amount: 15000, Voided: true},
	}
	result = computeSettleUp(contracts, shares, nil, settled)
	if b := balanceOf(t, result, "mama"); b.Sent != 20000 || b.Net != 0 {
		t.Fatalf("mama after settling: %+v", b)
	}
	if len(result.Transfers) != 1 || result.Transfers[0] != (settleTransfer{"chacha", "papa", 15000}) {
		t.Fatalf("remaining transfer: %+v", result.Transfers)
	}
}

func TestSettleUpTransferCountAndBalance(t *testing.T) {
	people := []string{"a", "b", "c", "d", "e", "f"}
	var contracts []vendorContract
	var shares []personWeight
	for i, person := range people {
		contracts = append(contracts, vendorContract{financeRecord: financeRecord{ID: person},
			Payments: payments(person, (i+1)*(i+3)*1001)})
		shares = append(shares, personWeight{person, i%3 + 1})
	}
	result := computeSettleUp(contracts, shares, nil, nil)
	if len(result.Transfers) > len(people)-1 {
		t.Fatalf("too many transfers: %d", len(result.Transfers))
	}
	var net int64
	for _, b := range result.Balances {
		net += b.Net
	}
	if net != 0 {
		t.Fatalf("balances do not cancel out: %d", net)
	}
	var settled []settlement
	for _, transfer := range result.Transfers {
		settled = append(settled, settlement{From: transfer.From, To: transfer.To, Amount: transfer.Amount})
	}
	after := computeSettleUp(contracts, shares, nil, settled)
	if len(after.Transfers) != 0 {
		t.Fatalf("suggested transfers did not settle everyone: %+v", after.Transfers)
	}
}

func TestSettleUpLive(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	stamp := time.Now().Format(time.RFC3339Nano)
	owner, err := store.syncAccount(ctx, "settle-owner:"+stamp, "Settle owner")
	requireWorkspaceID(t, owner, err)
	helper, err := store.syncAccount(ctx, "settle-helper:"+stamp, "Settle helper")
	requireWorkspaceID(t, helper, err)
	wedding, err := store.createWedding(ctx, owner, "Settle test", "2027-02-15", "Asia/Kolkata")
	requireWorkspaceID(t, wedding, err)
	other, err := store.createWedding(ctx, owner, "Other wedding", "2027-03-15", "Asia/Kolkata")
	requireWorkspaceID(t, other, err)
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		for _, id := range []string{wedding, other} {
			store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id=$1", id)
		}
		store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE id = ANY($1)", []string{owner, helper})
	}()
	var papa string
	if err := store.db.QueryRowContext(ctx, "SELECT person_id FROM wedding_memberships WHERE wedding_id=$1 AND account_id=$2",
		wedding, owner).Scan(&papa); err != nil {
		t.Fatal(err)
	}
	mama, err := store.addPerson(ctx, wedding, owner, "Mama")
	requireWorkspaceID(t, mama, err)
	chacha, err := store.addPerson(ctx, wedding, owner, "Chacha")
	requireWorkspaceID(t, chacha, err)
	stranger, err := store.addPerson(ctx, other, owner, "Stranger")
	requireWorkspaceID(t, stranger, err)
	token, err := store.invite(ctx, wedding, owner, chacha, "co-organizer")
	requireWorkspaceID(t, token, err)
	if _, err := store.acceptInvite(ctx, helper, token); err != nil {
		t.Fatal(err)
	}

	vendor, err := store.saveVendor(ctx, wedding, owner, "new", financeInput{Values: []string{"Food", "Caterer", "300000", "", "", "", "", "", "", ""}})
	requireWorkspaceID(t, vendor, err)
	contract, err := store.saveContract(ctx, wedding, owner, "new", financeInput{VendorID: vendor, Values: []string{"", "", "", "300000", "", "", "", "", "", ""}})
	requireWorkspaceID(t, contract, err)
	pay := func(actor, person string, revision int, amount string) error {
		return store.changePayment(ctx, wedding, actor, contract, financeInput{Revision: revision, Amount: amount, Date: "2027-01-10", PaidBy: person})
	}

	if err := pay(helper, chacha, 1, "1000"); err == nil {
		t.Fatal("a co-organizer without finance access recorded a payment")
	}
	if _, err := store.db.ExecContext(ctx, "UPDATE wedding_memberships SET finance_access='view' WHERE wedding_id=$1 AND account_id=$2", wedding, helper); err != nil {
		t.Fatal(err)
	}
	if _, err := loadSettleUp(ctx, store.db, wedding, helper); err != nil {
		t.Fatalf("view access could not read settle up: %v", err)
	}
	if err := pay(helper, chacha, 1, "1000"); err == nil {
		t.Fatal("view-only access recorded a payment")
	}
	if _, err := store.db.ExecContext(ctx, "UPDATE wedding_memberships SET finance_access='edit' WHERE wedding_id=$1 AND account_id=$2", wedding, helper); err != nil {
		t.Fatal(err)
	}
	if err := pay(owner, stranger, 1, "1000"); !errors.Is(err, errWorkspaceInput) {
		t.Fatalf("payer from another wedding accepted: %v", err)
	}
	if err := pay(owner, papa, 1, "90000"); err != nil {
		t.Fatal(err)
	}
	if err := pay(helper, mama, 2, "30000"); err != nil {
		t.Fatal(err)
	}
	if err := pay(owner, "", 3, "500"); err != nil {
		t.Fatal(err)
	}
	if err := store.saveShares(ctx, wedding, helper, "default", financeInput{Shares: []personWeight{{papa, 1}, {mama, 1}, {chacha, 1}}}); err != nil {
		t.Fatal(err)
	}
	data, err := loadSettleUp(ctx, store.db, wedding, owner)
	if err != nil {
		t.Fatal(err)
	}
	if len(data.People) != 3 || len(data.Shares) != 3 || data.Result.Unattributed != 50000 {
		t.Fatalf("settle up data: %+v", data)
	}
	// 120000 attributed, 40000 each: Chacha owes Papa 40000 and Mama owes Papa 10000.
	want := []settleTransfer{{chacha, papa, 4000000}, {mama, papa, 1000000}}
	if len(data.Result.Transfers) != 2 || data.Result.Transfers[0] != want[0] || data.Result.Transfers[1] != want[1] {
		t.Fatalf("transfers: %+v", data.Result.Transfers)
	}

	// The unattributed payment is assigned to Chacha, which cuts what Chacha owes.
	unattributed := ""
	finance, err := listFinance(ctx, store.db, wedding, owner)
	if err != nil {
		t.Fatal(err)
	}
	for _, payment := range finance.Contracts[0].Payments {
		if payment.PaidBy == nil {
			unattributed = payment.ID
		}
	}
	if err := store.changePayment(ctx, wedding, owner, contract, financeInput{Revision: finance.Contracts[0].Revision,
		AssignPayment: unattributed, PaidBy: chacha}); err != nil {
		t.Fatal(err)
	}

	settlement, err := store.changeSettlement(ctx, wedding, helper, "new", financeInput{From: mama, To: papa, Amount: "10000", Date: "2027-01-20"})
	requireWorkspaceID(t, settlement, err)
	if _, err := store.changeSettlement(ctx, wedding, owner, "new", financeInput{From: stranger, To: papa, Amount: "1", Date: "2027-01-20"}); err == nil {
		t.Fatal("settlement with a person from another wedding accepted")
	}
	data, err = loadSettleUp(ctx, store.db, wedding, owner)
	if err != nil {
		t.Fatal(err)
	}
	settled := balanceOf(t, data.Result, mama)
	if settled.Sent != 1000000 || data.Result.Unattributed != 0 || balanceOf(t, data.Result, chacha).Paid != 50000 {
		t.Fatalf("after settling: %+v", data.Result)
	}
	if _, err := store.changeSettlement(ctx, wedding, owner, settlement, financeInput{VoidSettlement: true}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.changeSettlement(ctx, wedding, owner, settlement, financeInput{VoidSettlement: true}); !errors.Is(err, errWorkspaceConflict) {
		t.Fatalf("settlement voided twice: %v", err)
	}
	data, err = loadSettleUp(ctx, store.db, wedding, owner)
	if err != nil {
		t.Fatal(err)
	}
	if balanceOf(t, data.Result, mama).Net != settled.Net-1000000 {
		t.Fatalf("void not reflected: %+v", data.Result)
	}

	if _, err := store.db.ExecContext(ctx, "UPDATE wedding_memberships SET finance_access='none' WHERE wedding_id=$1 AND account_id=$2", wedding, helper); err != nil {
		t.Fatal(err)
	}
	hidden, err := loadSettleUp(ctx, store.db, wedding, helper)
	if err != nil {
		t.Fatal(err)
	}
	if len(hidden.People) != 0 || len(hidden.Contracts) != 0 || len(hidden.Settlements) != 0 {
		t.Fatalf("settle up visible without finance access: %+v", hidden)
	}
	if err := store.saveShares(ctx, wedding, helper, "default", financeInput{}); !errors.Is(err, errWorkspaceNotFound) {
		t.Fatalf("shares changed without finance access: %v", err)
	}
	// A vendor-specific split leaves rows two cascades away from the wedding, like payments do.
	if err := store.saveShares(ctx, wedding, owner, contract, financeInput{Shares: []personWeight{{mama, 1}}}); err != nil {
		t.Fatal(err)
	}
	// Retention deletes whole weddings; recorded payers and splits must not block that.
	if _, err := store.db.ExecContext(ctx, "DELETE FROM weddings WHERE id=$1", wedding); err != nil {
		t.Fatalf("wedding with payers could not be deleted: %v", err)
	}
}
