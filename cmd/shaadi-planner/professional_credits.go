package main

import (
	"context"
	"log"
	"os"
	"strconv"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/workspace"
)

func grantProfessionalCredits() {
	if len(os.Args) != 6 {
		log.Fatal("Usage: shaadi-planner grant-professional-credits <test|live> <organization-uuid> <quantity> <support-case>")
	}
	mode, org, supportCase := os.Args[2], os.Args[3], os.Args[5]
	quantity, err := strconv.Atoi(os.Args[4])
	if err != nil || mode != os.Getenv("SHAADI_EXCEL_MODE") || (mode != "test" && mode != "live") {
		log.Fatal("Use an integer quantity and the configured SHAADI_EXCEL_MODE.")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	id, created, err := workspace.GrantProfessionalCredits(ctx, os.Getenv("SHAADI_DATABASE_URL"), mode, org, supportCase, quantity)
	if err != nil {
		log.Fatal(err)
	}
	if created {
		log.Printf("Granted %d complimentary organization credits: %s (mode=%s organization=%s case=%s)", quantity, id, mode, org, supportCase)
		return
	}
	log.Printf("Credit grant %s already recorded for this case; no new credits granted.", id)
}
