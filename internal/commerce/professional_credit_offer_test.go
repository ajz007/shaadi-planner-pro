package commerce

import (
	"context"
	"database/sql"
	"os"
	"testing"
	"time"
)

func TestProfessionalCreditPreservesPersonalOffer(t *testing.T) {
	connection := os.Getenv("SHAADI_PROFESSIONAL_CREDITS_UPGRADE_DATABASE_URL")
	if connection == "" {
		t.Skip("requires the disposable professional credit database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := sql.Open("pgx", connection)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var database string
	if err := db.QueryRowContext(ctx, "SELECT current_database()").Scan(&database); err != nil || database != "shaadi_professional_credits" {
		t.Fatal("use dedicated professional credit database")
	}
	if err := migrate(ctx, db); err != nil {
		t.Fatal(err)
	}
	var account, org, project, grant string
	id := func(out *string, query string, args ...any) {
		t.Helper()
		if err := db.QueryRowContext(ctx, query, args...).Scan(out); err != nil {
			t.Fatal(err)
		}
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := db.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	id(&account, "INSERT INTO workspace_accounts (identity_subject,display_name) VALUES ('professional-offer-fixture','Planner') RETURNING id")
	id(&org, "INSERT INTO professional_organizations (owner_account_id,name) VALUES ($1,'Professional offer fixture') RETURNING id", account)
	id(&project, `WITH wedding AS (
		INSERT INTO weddings (name,wedding_date,time_zone) VALUES ('Organization wedding',current_date+10,'Asia/Kolkata') RETURNING id
	), person AS (
		INSERT INTO wedding_people (wedding_id,name) SELECT id,'Planner' FROM wedding RETURNING id,wedding_id
	) INSERT INTO wedding_memberships (wedding_id,account_id,person_id,role)
	SELECT wedding_id,$1,id,'owner' FROM person RETURNING wedding_id`, account)
	exec("INSERT INTO professional_organization_weddings (organization_id,wedding_id,creation_key) VALUES ($1,$2,gen_random_uuid())", org, project)
	id(&grant, "INSERT INTO professional_credit_grants (organization_id,mode,source,kind,quantity) VALUES ($1,'test','support:offer-fixture','complimentary',1) RETURNING id", org)
	exec("INSERT INTO professional_wedding_credits (grant_id,wedding_id,consumed_at) VALUES ($1,$2,now())", grant, project)
	shop := &Shop{db: db, mode: "test", firstWeddingDiscount: 100}
	status, err := shop.familyPassStatus(ctx, db, account)
	if err != nil || status.Available || status.Quote.Amount != 0 {
		t.Fatalf("credit wedding changed personal family offer: %+v %v", status, err)
	}
}
