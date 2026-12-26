package workspace

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

const (
	outfitSection  = "Outfits & Jewellery"
	giftSection    = "Gifts"
	contactSection = "Emergency Contacts"
)

// Columns are the workbook's, so the Excel snapshot and imported rows line up.
type detailSection struct {
	name     string
	columns  []string
	required int
	date     int
	amounts  []int
}

var detailSections = map[string]detailSection{
	"outfits": {outfitSection, []string{"Person", "Function", "Outfit", "Source", "Jewellery/Accessories", "Status", "Due Date", "Budget", "Owner", "Notes"}, 2, 6, []int{7}},
	"gifts":   {giftSection, []string{"Type", "For/From", "Gift", "Qty", "Unit Cost", "Total (Auto)", "Owner", "Status", "Due Date", "Notes"}, 2, 8, []int{4}},
	"contacts": {contactSection, []string{"Type", "Name", "Phone", "Role/Service", "Backup Phone", "Location", "Availability", "Notes"},
		1, -1, nil},
}

type weddingDetail struct {
	ID       string   `json:"id"`
	Values   []string `json:"values"`
	Revision int      `json:"revision"`
}

type weddingDetailInput struct {
	Values   []string `json:"values"`
	Revision int      `json:"revision"`
	Remove   bool     `json:"remove"`
}

// Outfits and gifts stay with the wedding's owner, as they were when only imported; co-organizers share the contacts.
const detailAccess = `EXISTS (SELECT 1 FROM wedding_memberships WHERE wedding_id = $1 AND account_id = $2
	AND (role = 'owner' OR (role = 'co-organizer' AND $3 = 'Emergency Contacts')))`

var (
	detailAmount   = regexp.MustCompile(`^\d{1,10}(\.\d{1,2})?$`)
	detailQuantity = regexp.MustCompile(`^\d{1,6}$`)
)

// detailProblem says which field can't be saved and why.
type detailProblem string

func (p detailProblem) Error() string { return string(p) }

func (section detailSection) problem(index int, value string) string {
	limit := 240
	if section.columns[index] == "Notes" {
		limit = 2000
	}
	switch {
	case index == section.required && value == "":
		return "is missing."
	case utf8.RuneCountInString(value) > limit:
		return "is too long. Keep it under " + strconv.Itoa(limit) + " characters."
	case value == "":
		return ""
	case index == section.date:
		if _, err := time.Parse(time.DateOnly, value); err != nil {
			return "must be a date."
		}
	case slices.Contains(section.amounts, index) && !detailAmount.MatchString(value):
		return "must be a number, such as 1200 or 1200.50."
	case section.name == giftSection && index == 3 && !detailQuantity.MatchString(value):
		return "must be a whole number."
	}
	return ""
}

func giftTotal(values []string) string {
	quantity, err := strconv.ParseFloat(values[3], 64)
	if err != nil {
		return ""
	}
	cost, err := strconv.ParseFloat(values[4], 64)
	if err != nil {
		return ""
	}
	return strconv.FormatFloat(math.Round(quantity*cost*100)/100, 'f', -1, 64)
}

func listDetails(ctx context.Context, db workspaceRowsQueryer, wedding, actor string, section detailSection) ([]weddingDetail, error) {
	return queryWorkspace(ctx, db, func(rows *sql.Rows, detail *weddingDetail) error {
		var fields []byte
		if err := rows.Scan(&detail.ID, &fields, &detail.Revision); err != nil {
			return err
		}
		var values []string
		if err := json.Unmarshal(fields, &values); err != nil {
			return err
		}
		detail.Values = make([]string, len(section.columns))
		copy(detail.Values, values)
		return nil
	}, `SELECT id, fields, revision FROM wedding_details WHERE wedding_id = $1 AND section = $3 AND `+detailAccess+`
		ORDER BY workbook_row NULLS LAST, created_at, id`, wedding, actor, section.name)
}

func (s *workspaceStore) requireDetailAccess(ctx context.Context, wedding, actor string, section detailSection) error {
	var allowed bool
	err := s.db.QueryRowContext(ctx, "SELECT "+detailAccess, wedding, actor, section.name).Scan(&allowed)
	if err == nil && !allowed {
		return errWorkspaceNotFound
	}
	return err
}

func (a *workspaceHTTP) details(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	section, known := detailSections[r.PathValue("section")]
	if !known || !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if err := a.store.requireDetailAccess(r.Context(), wedding, actor, section); err != nil {
		workspaceFailure(w, err)
		return
	}
	details, err := listDetails(r.Context(), a.store.db, wedding, actor, section)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, details)
}

func (a *workspaceHTTP) saveDetail(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, id := r.PathValue("wedding"), r.PathValue("record")
	section, known := detailSections[r.PathValue("section")]
	if !known || !workspaceUUID.MatchString(wedding) || (id != "new" && !workspaceUUID.MatchString(id)) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if err := a.store.requireDetailAccess(r.Context(), wedding, actor, section); err != nil {
		workspaceFailure(w, err)
		return
	}
	var input weddingDetailInput
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if err := a.store.saveWeddingDetail(r.Context(), wedding, actor, id, section, input); err != nil {
		if problem := detailProblem(""); errors.As(err, &problem) {
			httpx.Fail(w, http.StatusUnprocessableEntity, problem.Error())
			return
		}
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *workspaceStore) saveWeddingDetail(ctx context.Context, wedding, actor, id string, section detailSection, input weddingDetailInput) error {
	if (id != "new" && input.Revision <= 0) || (id == "new" && input.Remove) {
		return errWorkspaceInput
	}
	var updated string
	if input.Remove {
		return runSheetConflict(scanWorkspace(s.db.QueryRowContext(ctx, `DELETE FROM wedding_details
			WHERE wedding_id = $1 AND section = $3 AND id = $4 AND revision = $5 AND `+detailAccess+` RETURNING id`,
			wedding, actor, section.name, id, input.Revision), &updated))
	}
	values, previous := input.Values, make([]string, len(section.columns))
	if len(values) != len(section.columns) {
		return errWorkspaceInput
	}
	if id != "new" {
		var stored []byte
		if err := runSheetConflict(scanWorkspace(s.db.QueryRowContext(ctx, `SELECT fields FROM wedding_details
			WHERE wedding_id = $1 AND section = $3 AND id = $4 AND revision = $5 AND `+detailAccess,
			wedding, actor, section.name, id, input.Revision), &stored)); err != nil {
			return err
		}
		var saved []string
		if err := json.Unmarshal(stored, &saved); err != nil {
			return err
		}
		copy(previous, saved)
	}
	for index := range values {
		values[index] = strings.TrimSpace(values[index])
		// A workbook can hold values this form wouldn't take. One nobody touched stays, so the rest can still be changed.
		if id != "new" && values[index] == strings.TrimSpace(previous[index]) {
			continue
		}
		if problem := section.problem(index, values[index]); problem != "" {
			return detailProblem(section.columns[index] + " " + problem)
		}
	}
	if id == "new" && values[section.required] == "" {
		return detailProblem(section.columns[section.required] + " is missing.")
	}
	if section.name == giftSection {
		values[5] = giftTotal(values)
		// "2 dozen" at 500 can't be multiplied, so the workbook's own total stays until one of the two changes.
		if values[5] == "" && values[3] == strings.TrimSpace(previous[3]) && values[4] == strings.TrimSpace(previous[4]) {
			values[5] = previous[5]
		}
	}
	fields, err := json.Marshal(values)
	if err != nil {
		return err
	}
	if id == "new" {
		return scanWorkspace(s.db.QueryRowContext(ctx, `INSERT INTO wedding_details (wedding_id, section, fields)
			SELECT $1, $3, $4::jsonb WHERE `+detailAccess+` RETURNING id`, wedding, actor, section.name, fields), &updated)
	}
	return runSheetConflict(scanWorkspace(s.db.QueryRowContext(ctx, `UPDATE wedding_details SET fields = $6::jsonb, revision = revision + 1
		WHERE wedding_id = $1 AND section = $3 AND id = $4 AND revision = $5 AND `+detailAccess+` RETURNING id`,
		wedding, actor, section.name, id, input.Revision, fields), &updated))
}

// The wedding day page reads the contacts in the shape of a workbook section.
func (a *workspaceHTTP) emergencyContacts(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, section := r.PathValue("wedding"), detailSections["contacts"]
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if err := a.store.requireDetailAccess(r.Context(), wedding, actor, section); err != nil {
		workspaceFailure(w, err)
		return
	}
	contacts, err := listDetails(r.Context(), a.store.db, wedding, actor, section)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	result := importSection{Name: section.name, Columns: section.columns, Rows: []importRow{}}
	for index, contact := range contacts {
		result.Rows = append(result.Rows, importRow{Number: index + 1, Values: contact.Values})
	}
	httpx.Reply(w, http.StatusOK, result)
}
