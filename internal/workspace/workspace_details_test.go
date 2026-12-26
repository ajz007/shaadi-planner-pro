package workspace

import (
	"context"
	"os"
	"reflect"
	"testing"
	"time"
)

// An imported workbook's outfits, gifts and contacts become records that can be changed; the import stays as it was.
func TestImportedDetails(t *testing.T) {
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
	tx, err := store.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	var wedding string
	if err := tx.QueryRowContext(ctx, `INSERT INTO weddings (name, wedding_date, time_zone)
		VALUES ('Imported details', '2027-02-14', 'Asia/Kolkata') RETURNING id`).Scan(&wedding); err != nil {
		t.Fatal(err)
	}
	contacts := []string{"Medical", "Nearby Hospital", "98765 43210", "24x7 emergency", "", "", "", ""}
	plan := importedWorkbook{Name: "Imported details", Date: "2027-02-14", TimeZone: "Asia/Kolkata", Sections: []importSection{
		{Name: contactSection, Columns: detailSections["contacts"].columns, Rows: []importRow{{Number: 5, Values: contacts}}},
		{Name: giftSection, Columns: detailSections["gifts"].columns},
		{Name: "Vendor notes", Columns: []string{"Name"}, Rows: []importRow{{Number: 5, Values: []string{"Not a detail"}}}},
	}}
	if err := writeImportedSections(ctx, tx, wedding, plan); err != nil {
		t.Fatal(err)
	}
	var section string
	var row, count int
	var same bool
	if err := tx.QueryRowContext(ctx, `SELECT d.section, d.workbook_row, count(*) OVER (),
		d.fields = (SELECT payload->'rows'->0->'values' FROM wedding_imported_sections WHERE wedding_id = $1 AND section_name = d.section)
		FROM wedding_details d WHERE d.wedding_id = $1`, wedding).Scan(&section, &row, &count, &same); err != nil {
		t.Fatal(err)
	}
	if section != contactSection || row != 5 || count != 1 || !same {
		t.Fatalf("imported details = %s row %d, %d records, same as the import: %v", section, row, count, same)
	}
}

func TestGiftTotal(t *testing.T) {
	got := []string{}
	for _, values := range [][]string{{"", "", "", "3", "1200.10"}, {"", "", "", "", "500"}, {"", "", "", "2", ""}} {
		got = append(got, giftTotal(values))
	}
	if want := []string{"3600.3", "", ""}; !reflect.DeepEqual(got, want) {
		t.Fatalf("totals = %v, want %v", got, want)
	}
}
