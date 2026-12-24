package workspace

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
)

func TestBudgetRollup(t *testing.T) {
	imported := []importRow{
		{Values: []string{"Decor", "300000", "50000"}},
		{Values: []string{"Travel", "10000", "2500"}},
	}
	saved := []categoryBudget{{ID: "saved", Category: "decor", Budget: 32000000, Revision: 2}}
	contracts := []vendorContract{
		{financeRecord: financeRecord{Values: []string{" DECOR "}}, Value: 29000000, Paid: 1000000},
		{financeRecord: financeRecord{Values: []string{"Decor"}}, Value: 2000000, Paid: 500000},
		{financeRecord: financeRecord{Values: []string{"Hotel/Villa"}}, Value: 4800000, Paid: 10000},
	}
	got := rollupBudgets(imported, saved, contracts)
	if len(got) != 3 {
		t.Fatalf("missing categories: %+v", got)
	}
	if got[0].ID != "saved" || got[0].Budget != 32000000 || got[0].Committed != 31000000 || got[0].Paid != 1500000 {
		t.Fatalf("category contracts, saved budget or imported payments counted incorrectly: %+v", got[0])
	}
	if got[1].Budget != 0 || got[1].Committed != 4800000 || got[1].Paid != 10000 {
		t.Fatalf("contract without budget missing: %+v", got[1])
	}
	if got[2].Paid != 250000 {
		t.Fatalf("unlinked imported actuals lost: %+v", got[2])
	}
}

func TestLiveCategoryBudget(t *testing.T) {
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
	actor, err := store.syncAccount(ctx, "budget-test:"+time.Now().Format(time.RFC3339Nano), "Budget tester")
	requireWorkspaceID(t, actor, err)
	wedding, err := store.createWedding(ctx, actor, "Budget test", "2027-02-15", "Asia/Kolkata")
	requireWorkspaceID(t, wedding, err)
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id=$1", wedding)
		store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE id=$1", actor)
	}()
	vendor, err := store.saveVendor(ctx, wedding, actor, "new", financeInput{Values: []string{"Decor", "Decorator", "290000", "", "", "", "", "", "", ""}})
	requireWorkspaceID(t, vendor, err)
	contract, err := store.saveContract(ctx, wedding, actor, "new", financeInput{VendorID: vendor, Values: []string{"", "", "", "290000", "", "", "", "", "", ""}})
	requireWorkspaceID(t, contract, err)
	read := func() weddingFinance {
		t.Helper()
		data, err := listFinance(ctx, store.db, wedding, actor)
		if err != nil {
			t.Fatal(err)
		}
		if len(data.Budgets) != 1 {
			t.Fatalf("missing category: %+v", data)
		}
		return data
	}
	if got := read().Budgets[0]; got.Committed != 29000000 || got.Paid != 0 || got.Budget != 0 {
		t.Fatalf("blank wedding: %+v", got)
	}
	budgetID, err := store.saveCategoryBudget(ctx, wedding, actor, "new", financeInput{Category: "Decor", Budget: "300000"})
	requireWorkspaceID(t, budgetID, err)
	if err := store.changePayment(ctx, wedding, actor, contract, financeInput{Revision: 1, Amount: "10000.25", Date: "2027-01-01"}); err != nil {
		t.Fatal(err)
	}
	data := read()
	if got := data.Budgets[0]; got.Paid != 1000025 || got.Budget != 30000000 {
		t.Fatalf("payment not reflected in budget: %+v", got)
	}
	if err := store.changePayment(ctx, wedding, actor, contract, financeInput{Revision: 2, VoidPayment: data.Contracts[0].Payments[0].ID}); err != nil {
		t.Fatal(err)
	}
	if got := read().Budgets[0].Paid; got != 0 {
		t.Fatalf("void not reflected: %d", got)
	}
	_, err = store.saveCategoryBudget(ctx, wedding, actor, budgetID, financeInput{Category: "Decor", Budget: "310000", Revision: 1})
	if err != nil {
		t.Fatal(err)
	}
	_, err = store.saveCategoryBudget(ctx, wedding, actor, budgetID, financeInput{Category: "Decor", Budget: "320000", Revision: 1})
	if !errors.Is(err, errWorkspaceConflict) {
		t.Fatalf("stale edit not rejected: %v", err)
	}
	_, err = store.saveCategoryBudget(ctx, wedding, actor, "new", financeInput{Category: " decor ", Budget: "1"})
	if !errors.Is(err, errWorkspaceConflict) {
		t.Fatalf("duplicate category not rejected: %v", err)
	}
	_, err = store.saveCategoryBudget(ctx, wedding, actor, "new", financeInput{Category: "Travel", Budget: "-1"})
	if !errors.Is(err, errWorkspaceInput) {
		t.Fatalf("negative budget accepted: %v", err)
	}
}

func TestPaymentStages(t *testing.T) {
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
	actor, err := store.syncAccount(ctx, "stages-test:"+time.Now().Format(time.RFC3339Nano), "Stages tester")
	requireWorkspaceID(t, actor, err)
	wedding, err := store.createWedding(ctx, actor, "Stages test", "2027-02-15", "Asia/Kolkata")
	requireWorkspaceID(t, wedding, err)
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id=$1", wedding)
		store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE id=$1", actor)
	}()
	vendor, err := store.saveVendor(ctx, wedding, actor, "new", financeInput{Values: []string{"Decor", "Decorator", "", "", "", "", "", "", "", ""}})
	requireWorkspaceID(t, vendor, err)
	input := func(value, final string, revision int, stages *[]stageInput) financeInput {
		return financeInput{VendorID: vendor, Revision: revision, Stages: stages,
			Values: []string{"", "", "", value, "", "", final, "", "", ""}}
	}
	// Each schedule reads "label amount/left due", in rupees.
	schedule := func() string {
		t.Helper()
		data, err := listFinance(ctx, store.db, wedding, actor)
		if err != nil || len(data.Contracts) != 1 {
			t.Fatalf("contracts: %+v %v", data.Contracts, err)
		}
		var items []string
		for _, item := range data.Contracts[0].Schedule {
			due := "none"
			if item.Due != nil {
				due = *item.Due
			}
			items = append(items, fmt.Sprintf("%s %d/%d %s", item.Label, item.Amount/100, item.Left/100, due))
		}
		return strings.Join(items, ", ")
	}
	expect := func(want string) {
		t.Helper()
		if got := schedule(); got != want {
			t.Fatalf("schedule\n got %s\nwant %s", got, want)
		}
	}
	// Stages are kept in the order given and settled in order of their dates.
	contract, err := store.saveContract(ctx, wedding, actor, "new", input("1000", "2027-02-10", 0,
		&[]stageInput{{"Second", "400", "2027-01-20"}, {"Advance", "300", "2027-01-05"}}))
	requireWorkspaceID(t, contract, err)
	expect("Advance 300/300 2027-01-05, Second 400/400 2027-01-20,  300/300 2027-02-10")
	if err := store.changePayment(ctx, wedding, actor, contract, financeInput{Revision: 1, Amount: "450", Date: "2027-01-01"}); err != nil {
		t.Fatal(err)
	}
	expect("Advance 300/0 2027-01-05, Second 400/250 2027-01-20,  300/300 2027-02-10")
	// A save that says nothing about stages keeps them, and can't shrink the contract below them.
	if _, err := store.saveContract(ctx, wedding, actor, contract, input("900", "someday", 2, nil)); !errors.Is(err, errWorkspaceInput) {
		t.Fatalf("a final due date that is no date was accepted: %v", err)
	}
	if _, err := store.saveContract(ctx, wedding, actor, contract, input("600", "", 2, nil)); !errors.Is(err, errWorkspaceInput) {
		t.Fatalf("contract shrunk below its stages: %v", err)
	}
	if _, err := store.saveContract(ctx, wedding, actor, contract, input("900", "", 2, nil)); err != nil {
		t.Fatal(err)
	}
	expect("Advance 300/0 2027-01-05, Second 400/250 2027-01-20,  200/200 none")
	for name, stages := range map[string][]stageInput{
		"over the contract value": {{"Advance", "901", "2027-01-05"}},
		"over it together":        {{"Advance", "500", "2027-01-05"}, {"Second", "401", "2027-01-20"}},
		"no amount":               {{"Advance", "", "2027-01-05"}},
		"no date":                 {{"Advance", "100", ""}},
		"no name":                 {{" ", "100", "2027-01-05"}},
		"too many":                make([]stageInput, maxPaymentStages+1),
	} {
		if _, err := store.saveContract(ctx, wedding, actor, contract, input("900", "", 3, &stages)); !errors.Is(err, errWorkspaceInput) {
			t.Fatalf("stages with %s: %v", name, err)
		}
	}
	// An app version from before stages could lower the value below them: no more than the contract is owed.
	for value, want := range map[int]string{
		60000: "Advance 300/0 2027-01-05, Second 400/150 2027-01-20",
		20000: "Advance 300/0 2027-01-05, Second 400/0 2027-01-20",
	} {
		if _, err := store.db.ExecContext(ctx, "UPDATE wedding_contracts SET value_paise = $2 WHERE id = $1", contract, value); err != nil {
			t.Fatal(err)
		}
		expect(want)
	}
	if _, err := store.db.ExecContext(ctx, "UPDATE wedding_contracts SET value_paise = 90000 WHERE id = $1", contract); err != nil {
		t.Fatal(err)
	}
	// Stages that cover everything leave no balance; none at all leaves only the balance.
	if _, err := store.saveContract(ctx, wedding, actor, contract, input("900", "", 3, &[]stageInput{{"All of it", "900", "2027-01-05"}})); err != nil {
		t.Fatal(err)
	}
	expect("All of it 900/450 2027-01-05")
	if _, err := store.saveContract(ctx, wedding, actor, contract, input("900", "", 4, &[]stageInput{})); err != nil {
		t.Fatal(err)
	}
	expect(" 900/450 none")
	// Final due dates imported before dates were checked may hold any text.
	for value, want := range map[string]string{"after the wedding": "none", "2027-02-31": "none", " 2027-02-28 ": "2027-02-28"} {
		if _, err := store.db.ExecContext(ctx, `UPDATE wedding_contracts SET fields = jsonb_set(fields, '{6}', to_jsonb($2::text)) WHERE id = $1`,
			contract, value); err != nil {
			t.Fatal(err)
		}
		expect(" 900/450 " + want)
	}
}
