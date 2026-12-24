package workspace

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

const callSheetMaxFunctions = 100

// callSheet is what an organizer chose to tell one vendor.
type callSheet struct {
	VendorID     string              `json:"vendorId"`
	Functions    []callSheetFunction `json:"functions"`
	ContactName  string              `json:"contactName"`
	ContactPhone string              `json:"contactPhone"`
	Notes        string              `json:"notes"`
	// URL is empty while the sheet isn't shared, or once its link has expired.
	URL      string `json:"url"`
	Revision int    `json:"revision"`
}

type callSheetFunction struct {
	ID string `json:"id"`
	// Arrive is a local time such as 14:30, or empty.
	Arrive string `json:"arrive"`
}

// vendorRead is who may see a wedding's vendors: organizers with finance access,
// and the agency's own staff on that wedding. $3 says whether agencies are on.
const vendorRead = planningOrganizer + ` AND (` + financeRead + ` OR ($3 AND EXISTS (` + weddingAgency + `)))`

// callSheetLive holds for a shared sheet s until its wedding is over. Saving a sheet
// keeps it open for at least another 30 days.
const callSheetLive = `(s.share_token IS NOT NULL AND now() < GREATEST(s.updated_at+interval '30 days',
	(SELECT GREATEST((w.wedding_date+3)::timestamp AT TIME ZONE w.time_zone,
		(SELECT max(f.starts_at)+interval '2 days' FROM wedding_functions f WHERE f.wedding_id=w.id))
	FROM weddings w WHERE w.id=s.wedding_id)))`

func (a *workspaceHTTP) callSheets(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	if err := a.requireFinanceAccess(r.Context(), wedding, actor, planningOrganizer); err != nil {
		workspaceFailure(w, err)
		return
	}
	sheets, err := queryWorkspace(r.Context(), a.store.db, func(rows *sql.Rows, sheet *callSheet) error {
		var functions []byte
		var token string
		if err := rows.Scan(&sheet.VendorID, &functions, &sheet.ContactName, &sheet.ContactPhone, &sheet.Notes, &token, &sheet.Revision); err != nil {
			return err
		}
		if token != "" {
			sheet.URL = a.callSheetURL(token)
		}
		return json.Unmarshal(functions, &sheet.Functions)
	}, `SELECT s.vendor_id,COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.function_id,'arrive',COALESCE(to_char(c.arrive_at,'HH24:MI'),'')))
			FROM wedding_call_sheet_functions c WHERE c.wedding_id=s.wedding_id AND c.vendor_id=s.vendor_id),'[]'),
		s.contact_name,s.contact_phone,s.notes,CASE WHEN `+callSheetLive+` THEN s.share_token ELSE '' END,s.revision
		FROM wedding_call_sheets s WHERE s.wedding_id=$1 AND `+vendorRead+` ORDER BY s.updated_at DESC,s.vendor_id`,
		wedding, actor, a.professionalPilot)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, sheets)
}

func (a *workspaceHTTP) callSheetURL(token string) string {
	return a.origin + "/call-sheet#" + token
}

// saveCallSheet saves a vendor's sheet and shares it. A link already shared stays the same.
func (a *workspaceHTTP) saveCallSheet(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, vendor := r.PathValue("wedding"), r.PathValue("vendor")
	if !workspaceUUID.MatchString(wedding) || !workspaceUUID.MatchString(vendor) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		Functions                        []callSheetFunction
		ContactName, ContactPhone, Notes string
		Revision                         int
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	contact, phone, notes := strings.TrimSpace(input.ContactName), strings.TrimSpace(input.ContactPhone), strings.TrimSpace(input.Notes)
	if input.Revision < 0 || len(input.Functions) > callSheetMaxFunctions || !validGuestPhone(phone) ||
		utf8.RuneCountInString(contact) > 120 || utf8.RuneCountInString(notes) > 1000 {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	functions, arrivals := make([]string, 0, len(input.Functions)), make([]string, 0, len(input.Functions))
	for _, function := range input.Functions {
		id := strings.ToLower(function.ID)
		if _, err := time.Parse("15:04", function.Arrive); (err != nil && function.Arrive != "") || !workspaceUUID.MatchString(id) || slices.Contains(functions, id) {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		functions, arrivals = append(functions, id), append(arrivals, function.Arrive)
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var found string
	if err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT v.id FROM wedding_vendors v
		WHERE v.wedding_id=$1 AND v.id=$4 AND `+vendorRead, wedding, actor, a.professionalPilot, vendor), &found); err != nil {
		workspaceFailure(w, err)
		return
	}
	var token string
	var revision int
	err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO wedding_call_sheets AS s (wedding_id,vendor_id,share_token,contact_name,contact_phone,notes)
		VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (wedding_id,vendor_id) DO UPDATE
		SET share_token=COALESCE(s.share_token,EXCLUDED.share_token),contact_name=EXCLUDED.contact_name,
			contact_phone=EXCLUDED.contact_phone,notes=EXCLUDED.notes,revision=s.revision+1,updated_at=now()
		WHERE s.revision=$7 RETURNING s.share_token,s.revision`,
		wedding, vendor, newRSVPToken(), contact, phone, notes, input.Revision), &token, &revision)
	if err != nil {
		workspaceFailure(w, runSheetConflict(err))
		return
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_call_sheet_functions WHERE wedding_id=$1 AND vendor_id=$2", wedding, vendor); err != nil {
		workspaceFailure(w, err)
		return
	}
	saved, err := tx.ExecContext(ctx, `INSERT INTO wedding_call_sheet_functions (wedding_id,vendor_id,function_id,arrive_at)
		SELECT $1,$2,f.id,NULLIF(chosen.arrive,'')::time FROM unnest($3::text[],$4::text[]) AS chosen(id,arrive)
		JOIN wedding_functions f ON f.wedding_id=$1 AND f.id=chosen.id::uuid`, wedding, vendor, functions, arrivals)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if count, err := saved.RowsAffected(); err != nil || int(count) != len(functions) {
		// A chosen function was removed meanwhile.
		workspaceFailure(w, cmp.Or(err, errWorkspaceConflict))
		return
	}
	if err := tx.Commit(); err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]any{"url": a.callSheetURL(token), "revision": revision})
}

// stopCallSheet ends the link and keeps what was written, to share again under a new address.
func (a *workspaceHTTP) stopCallSheet(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, vendor := r.PathValue("wedding"), r.PathValue("vendor")
	if !workspaceUUID.MatchString(wedding) || !workspaceUUID.MatchString(vendor) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	// Ending access must always work, so this doesn't ask for the latest revision.
	err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `UPDATE wedding_call_sheets
		SET share_token=NULL,revision=revision+1,updated_at=now()
		WHERE wedding_id=$1 AND vendor_id=$4 AND `+vendorRead+` RETURNING vendor_id`,
		wedding, actor, a.professionalPilot, vendor), &vendor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type callSheetEvent struct {
	Name     string    `json:"name"`
	StartsAt time.Time `json:"startsAt"`
	Arrive   string    `json:"arrive"`
	Venue    string    `json:"venue"`
	Address  string    `json:"address"`
	MapURL   string    `json:"mapUrl"`
}

type callSheetActivity struct {
	Date     string `json:"date"`
	Time     string `json:"time"`
	Location string `json:"location"`
	Activity string `json:"activity"`
	Duration string `json:"duration"`
}

// vendorCallSheet is the public page behind a vendor's link. It names no guest, no
// price and no other vendor, and leaves out the timeline's own notes.
func (a *workspaceHTTP) vendorCallSheet(w http.ResponseWriter, r *http.Request) {
	if !a.matchesHost(r) || r.Header.Get("Origin") != a.origin {
		httpx.Fail(w, http.StatusForbidden, "Open the call sheet from the link you were sent.")
		return
	}
	var input struct{ Token string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !rsvpToken.MatchString(input.Token) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	tx, err := a.store.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	var page struct {
		Wedding      string              `json:"wedding"`
		Date         string              `json:"date"`
		TimeZone     string              `json:"timeZone"`
		Vendor       string              `json:"vendor"`
		Category     string              `json:"category"`
		Agency       agencyBrand         `json:"agency"`
		ContactName  string              `json:"contactName"`
		ContactPhone string              `json:"contactPhone"`
		Notes        string              `json:"notes"`
		UpdatedAt    time.Time           `json:"updatedAt"`
		Events       []callSheetEvent    `json:"events"`
		Activities   []callSheetActivity `json:"activities"`
	}
	var wedding, vendor string
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT l.id,s.vendor_id,l.name,l.wedding_date::text,l.time_zone,
		COALESCE(v.fields->>1,''),COALESCE(v.fields->>0,''),
		COALESCE(o.name,''),`+logoURL+`,COALESCE(b.color,''),
		s.contact_name,s.contact_phone,s.notes,s.updated_at
		FROM wedding_call_sheets s JOIN wedding_vendors v ON v.wedding_id=s.wedding_id AND v.id=s.vendor_id
		JOIN weddings l ON l.id=s.wedding_id
		LEFT JOIN professional_organization_weddings p ON p.wedding_id=l.id AND $2
		LEFT JOIN professional_organizations o ON o.id=p.organization_id`+brandJoin+`
		WHERE s.share_token=$1 AND `+callSheetLive+` AND l.plan='family'
			AND NOT EXISTS (SELECT 1 FROM family_wedding_access a WHERE a.wedding_id=l.id
				AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))`, input.Token, a.professionalPilot), &wedding, &vendor, &page.Wedding, &page.Date,
		&page.TimeZone, &page.Vendor, &page.Category, &page.Agency.Name, &page.Agency.LogoURL, &page.Agency.Color, &page.ContactName, &page.ContactPhone, &page.Notes, &page.UpdatedAt)
	if errors.Is(err, errWorkspaceNotFound) {
		httpx.Fail(w, http.StatusNotFound, "This call sheet has expired or is no longer shared. Ask the organizer for a new link.")
		return
	}
	if err == nil {
		page.Events, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, event *callSheetEvent) error {
			return rows.Scan(&event.Name, &event.StartsAt, &event.Arrive, &event.Venue, &event.Address, &event.MapURL)
		}, `SELECT f.name,f.starts_at,COALESCE(to_char(c.arrive_at,'HH24:MI'),''),`+guestVenue+`,COALESCE(p.address,''),COALESCE(p.map_url,'')
			FROM wedding_call_sheet_functions c JOIN wedding_functions f ON f.wedding_id=c.wedding_id AND f.id=c.function_id `+guestPlaceJoin+`
			WHERE c.wedding_id=$1 AND c.vendor_id=$2 ORDER BY f.starts_at,f.id`, wedding, vendor)
	}
	if err == nil {
		// The timeline names its vendor in plain text. What belongs to a family-only function
		// stays private unless that function was chosen for this sheet.
		page.Activities, err = queryWorkspace(ctx, tx, func(rows *sql.Rows, item *callSheetActivity) error {
			if err := rows.Scan(&item.Date, &item.Time, &item.Location, &item.Activity, &item.Duration); err != nil {
				return err
			}
			item.Date, _ = excelDate(item.Date)
			item.Time, _ = excelClock(item.Time)
			return nil
		}, `SELECT COALESCE(a.fields->>0,''),COALESCE(a.fields->>1,''),COALESCE(a.fields->>2,''),COALESCE(a.fields->>3,''),COALESCE(a.fields->>8,'')
			FROM wedding_run_sheet a WHERE a.wedding_id=$1 AND btrim(a.fields->>5)<>'' AND lower(btrim(a.fields->>5))=lower(btrim($2))
				AND NOT EXISTS (SELECT 1 FROM wedding_functions f WHERE f.wedding_id=a.wedding_id AND f.id=a.function_id AND f.family_only
					AND NOT EXISTS (SELECT 1 FROM wedding_call_sheet_functions c WHERE c.wedding_id=$1 AND c.vendor_id=$3 AND c.function_id=f.id))
			ORDER BY a.id`, wedding, page.Vendor, vendor)
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	// Without a day and time an activity can't be acted on.
	page.Activities = slices.DeleteFunc(page.Activities, func(item callSheetActivity) bool { return item.Date == "" || item.Time == "" })
	slices.SortStableFunc(page.Activities, func(x, y callSheetActivity) int {
		return cmp.Or(cmp.Compare(x.Date, y.Date), cmp.Compare(x.Time, y.Time))
	})
	httpx.Reply(w, http.StatusOK, page)
}
