package workspace

import (
	"context"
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

type guestArrival struct {
	Date      string `json:"date"`
	Time      string `json:"time"`
	Mode      string `json:"mode"`
	Transport string `json:"transport"`
	Place     string `json:"place"`
}

type pickupPassenger struct {
	ID         string       `json:"id"`
	WorkbookID string       `json:"workbookId"`
	Name       string       `json:"name"`
	Household  string       `json:"household"`
	Revision   int          `json:"revision"`
	Arrival    guestArrival `json:"arrival"`
	Reviewed   guestArrival `json:"reviewed"`
}

type savedPickup struct {
	ID              string            `json:"id"`
	Date            string            `json:"date"`
	Time            string            `json:"time"`
	PickupPoint     string            `json:"pickupPoint"`
	DropPoint       string            `json:"dropPoint"`
	PickupPlaceID   string            `json:"pickupPlaceId"`
	DropPlaceID     string            `json:"dropPlaceId"`
	PickupDetail    string            `json:"pickupDetail"`
	DropDetail      string            `json:"dropDetail"`
	Vehicle         string            `json:"vehicle"`
	VehicleNumber   string            `json:"vehicleNumber"`
	Driver          string            `json:"driver"`
	DriverPhone     string            `json:"driverPhone"`
	OwnerID         string            `json:"ownerId"`
	Owner           string            `json:"owner"`
	Status          string            `json:"status"`
	DriverConfirmed string            `json:"driverConfirmed"`
	Notes           string            `json:"notes"`
	Revision        int               `json:"revision"`
	Passengers      []pickupPassenger `json:"passengers"`
	NeedsReview     bool              `json:"needsReview"`
}

func listPickups(ctx context.Context, db workspaceRowsQueryer, wedding, actor string) ([]savedPickup, error) {
	return queryWorkspace(ctx, db, func(rows *sql.Rows, pickup *savedPickup) error {
		var payload []byte
		err := rows.Scan(&pickup.ID, &pickup.Date, &pickup.Time, &pickup.PickupPoint, &pickup.DropPoint, &pickup.Vehicle,
			&pickup.VehicleNumber, &pickup.Driver, &pickup.OwnerID, &pickup.Owner, &pickup.Status, &pickup.DriverConfirmed, &pickup.Notes, &pickup.Revision, &payload,
			&pickup.PickupPlaceID, &pickup.DropPlaceID, &pickup.PickupDetail, &pickup.DropDetail, &pickup.DriverPhone)
		if err != nil {
			return err
		}
		if err := json.Unmarshal(payload, &pickup.Passengers); err != nil {
			return err
		}
		for i := range pickup.Passengers {
			passenger := &pickup.Passengers[i]
			// Learning that a guest arrives where the pickup already goes is no change.
			if passenger.Reviewed.Place == "" && strings.Contains(strings.ToLower(pickup.PickupPoint), strings.ToLower(passenger.Arrival.Place)) {
				passenger.Reviewed.Place = passenger.Arrival.Place
			}
			if pickup.Status != "Cancelled" && passenger.Arrival != passenger.Reviewed {
				pickup.NeedsReview = true
			}
		}
		return nil
	}, `SELECT p.id, COALESCE(p.pickup_date::text, ''), p.pickup_time,
		concat_ws(' · ', src.name, NULLIF(p.pickup_point,'')), concat_ws(' · ', dst.name, NULLIF(p.drop_point,'')), p.vehicle,
		p.vehicle_number, p.driver, COALESCE(p.owner_id::text, ''), COALESCE(o.name, p.imported_owner),
		p.status, p.driver_confirmed, p.notes, p.revision, COALESCE(passengers.payload, '[]'::jsonb),
		COALESCE(p.pickup_place_id::text,''), COALESCE(p.drop_place_id::text,''), p.pickup_point, p.drop_point, p.driver_phone
	FROM wedding_pickups p
	JOIN wedding_memberships m ON m.wedding_id = p.wedding_id AND m.account_id = $2 AND m.role IN ('owner', 'co-organizer')
	LEFT JOIN wedding_people o ON o.wedding_id = p.wedding_id AND o.id = p.owner_id
	LEFT JOIN wedding_places src ON src.wedding_id=p.wedding_id AND src.id=p.pickup_place_id
	LEFT JOIN wedding_places dst ON dst.wedding_id=p.wedding_id AND dst.id=p.drop_place_id
	LEFT JOIN LATERAL (
		SELECT jsonb_agg(jsonb_build_object(
			'id', g.id, 'workbookId', g.workbook_id, 'name', g.name, 'household', g.household, 'revision', g.revision,
			'arrival', jsonb_build_object('date', COALESCE(g.arrival_date::text, ''), 'time', COALESCE(to_char(g.arrival_time, 'HH24:MI'), ''),
				'mode', g.arrival_mode, 'transport', g.transport_required, 'place', g.arrival_place),
			'reviewed', jsonb_build_object('date', COALESCE(l.arrival_date::text, ''), 'time', l.arrival_time,
				'mode', l.arrival_mode, 'transport', l.transport_required, 'place', l.arrival_place)
		) ORDER BY l.position, g.id) AS payload
		FROM wedding_pickup_passengers l JOIN wedding_guests g ON g.wedding_id = l.wedding_id AND g.id = l.guest_id
		WHERE l.wedding_id = p.wedding_id AND l.pickup_id = p.id
	) passengers ON true
	WHERE p.wedding_id = $1 ORDER BY p.pickup_date NULLS LAST, p.pickup_time, p.id`, wedding, actor)
}

var pickupStatuses = []string{"Planned", "Pending", "Confirmed", "Completed", "Cancelled"}

type pickupInput struct {
	Date, Time, PickupPoint, DropPoint, Vehicle, VehicleNumber, Driver, OwnerID, Status, DriverConfirmed, Notes string
	PickupPlaceID, DropPlaceID                                                                                  string
	// Changes only when sent, so a tab opened before this field never clears it.
	DriverPhone *string
	Revision    int
	Passengers  []struct {
		ID       string
		Revision int
	}
}

func (p *pickupInput) valid(id string) bool {
	for _, value := range []*string{&p.PickupPoint, &p.DropPoint, &p.Vehicle, &p.VehicleNumber, &p.Driver, &p.Notes} {
		*value = strings.TrimSpace(*value)
		if utf8.RuneCountInString(*value) > 500 {
			return false
		}
	}
	if p.DriverPhone != nil {
		*p.DriverPhone = strings.TrimSpace(*p.DriverPhone)
		if !validGuestPhone(*p.DriverPhone) {
			return false
		}
	}
	_, dateErr := time.Parse(time.DateOnly, p.Date)
	clock, timeErr := time.Parse("15:04", p.Time)
	if dateErr != nil || timeErr != nil || clock.Format("15:04") != p.Time ||
		(p.PickupPoint == "" && p.PickupPlaceID == "") || (p.DropPoint == "" && p.DropPlaceID == "") ||
		(p.PickupPlaceID != "" && !workspaceUUID.MatchString(p.PickupPlaceID)) ||
		(p.DropPlaceID != "" && !workspaceUUID.MatchString(p.DropPlaceID)) ||
		(p.OwnerID != "" && !workspaceUUID.MatchString(p.OwnerID)) || (id != "" && p.Revision < 1) ||
		!slices.Contains(pickupStatuses, p.Status) ||
		(p.DriverConfirmed != "" && p.DriverConfirmed != "Yes" && p.DriverConfirmed != "No") ||
		len(p.Passengers) == 0 || len(p.Passengers) > 100 {
		return false
	}
	seen := make(map[string]bool)
	for _, passenger := range p.Passengers {
		key := strings.ToLower(passenger.ID)
		if !workspaceUUID.MatchString(key) || passenger.Revision < 1 || seen[key] {
			return false
		}
		seen[key] = true
	}
	return true
}

func (a *workspaceHTTP) pickups(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var role string
	if err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `SELECT role FROM wedding_memberships
		WHERE wedding_id = $1 AND account_id = $2 AND role IN ('owner', 'co-organizer')`, wedding, actor), &role); err != nil {
		workspaceFailure(w, err)
		return
	}
	pickups, err := listPickups(r.Context(), a.store.db, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, pickups)
}

func (a *workspaceHTTP) savePickup(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, id := r.PathValue("wedding"), r.PathValue("pickup")
	if !workspaceUUID.MatchString(wedding) || (id != "" && !workspaceUUID.MatchString(id)) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input pickupInput
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !input.valid(id) {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Enter the pickup date, time, route and at least one guest.")
		return
	}
	saved, err := a.store.savePickup(r.Context(), wedding, actor, id, input)
	if err != nil {
		pickupFailure(w, err)
		return
	}
	status := http.StatusOK
	if id == "" {
		status = http.StatusCreated
	}
	httpx.Reply(w, status, map[string]string{"id": saved})
}

func (s *workspaceStore) savePickup(ctx context.Context, wedding, actor, id string, p pickupInput) (string, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	var role string
	if err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT role FROM wedding_memberships
		WHERE wedding_id = $1 AND account_id = $2 AND role IN ('owner', 'co-organizer') FOR SHARE`, wedding, actor), &role); err != nil {
		return "", err
	}
	args := []any{wedding, p.Date, p.Time, p.PickupPoint, p.DropPoint, p.Vehicle, p.VehicleNumber, p.Driver,
		p.OwnerID, p.Status, p.DriverConfirmed, p.Notes, p.PickupPlaceID, p.DropPlaceID, p.DriverPhone}
	if id == "" {
		err = scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO wedding_pickups (wedding_id, pickup_date, pickup_time,
			pickup_point, drop_point, vehicle, vehicle_number, driver, owner_id, status, driver_confirmed, notes, pickup_place_id, drop_place_id, driver_phone)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9,'')::uuid, $10, $11, $12, NULLIF($13,'')::uuid, NULLIF($14,'')::uuid, COALESCE($15::text,'')) RETURNING id`, args...), &id)
	} else {
		args = append(args, id, p.Revision)
		var updated string
		err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE wedding_pickups SET pickup_date = $2, pickup_time = $3,
			pickup_point = $4, drop_point = $5, vehicle = $6, vehicle_number = $7, driver = $8, owner_id = NULLIF($9,'')::uuid,
			imported_owner = CASE WHEN $9 = '' THEN imported_owner ELSE '' END,
			status = $10, driver_confirmed = $11, notes = $12, pickup_place_id=NULLIF($13,'')::uuid, drop_place_id=NULLIF($14,'')::uuid,
			driver_phone = COALESCE($15::text, driver_phone), revision = revision + 1
			WHERE wedding_id = $1 AND id = $16 AND revision = $17 RETURNING id`, args...), &updated)
		if errors.Is(err, errWorkspaceNotFound) {
			return "", errWorkspaceConflict
		}
	}
	if err != nil {
		return "", err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM wedding_pickup_passengers WHERE wedding_id = $1 AND pickup_id = $2", wedding, id); err != nil {
		return "", err
	}
	for i, passenger := range p.Passengers {
		var linked string
		err := scanWorkspace(tx.QueryRowContext(ctx, `INSERT INTO wedding_pickup_passengers
			(wedding_id, pickup_id, guest_id, position, arrival_date, arrival_time, arrival_mode, transport_required, arrival_place)
			SELECT g.wedding_id, $2, g.id, $5, g.arrival_date, COALESCE(to_char(g.arrival_time, 'HH24:MI'), ''),
				g.arrival_mode, g.transport_required, g.arrival_place FROM wedding_guests g
			WHERE g.wedding_id = $1 AND g.id = $3 AND g.revision = $4 FOR SHARE
			RETURNING guest_id`, wedding, id, passenger.ID, passenger.Revision, i), &linked)
		if errors.Is(err, errWorkspaceNotFound) {
			return "", errWorkspaceConflict
		}
		if err != nil {
			return "", err
		}
	}
	return id, tx.Commit()
}

func pickupFailure(w http.ResponseWriter, err error) {
	if errors.Is(err, errWorkspaceConflict) {
		httpx.Fail(w, http.StatusConflict, "The pickup or a passenger’s guest record changed. Refresh the plan and review the latest details.")
		return
	}
	workspaceFailure(w, err)
}

// pickupProgress records the driver's answer or a new status from the pickup's
// card. Unlike a full save it doesn't count as reviewing changed arrivals.
func (a *workspaceHTTP) pickupProgress(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, id := r.PathValue("wedding"), r.PathValue("pickup")
	if !workspaceUUID.MatchString(wedding) || !workspaceUUID.MatchString(id) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input struct {
		DriverConfirmed, Status *string
		Revision                int
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if input.Revision < 1 || (input.DriverConfirmed == nil && input.Status == nil) ||
		(input.DriverConfirmed != nil && !slices.Contains([]string{"", "Yes", "No"}, *input.DriverConfirmed)) ||
		(input.Status != nil && !slices.Contains(pickupStatuses, *input.Status)) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	if err := a.store.requireOrganizer(r.Context(), wedding, actor); err != nil {
		workspaceFailure(w, err)
		return
	}
	err := scanWorkspace(a.store.db.QueryRowContext(r.Context(), `UPDATE wedding_pickups
		SET driver_confirmed = COALESCE($4::text, driver_confirmed), status = COALESCE($5::text, status), revision = revision + 1
		WHERE wedding_id = $1 AND id = $3 AND revision = $6 AND `+planningOrganizer+` RETURNING id`,
		wedding, actor, id, input.DriverConfirmed, input.Status, input.Revision), &id)
	if errors.Is(err, errWorkspaceNotFound) {
		err = errWorkspaceConflict
	}
	if err != nil {
		pickupFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

type pickupArrivalInput struct {
	// When the passengers now arrive, and when to collect them.
	ArrivalDate, ArrivalTime, Date, Time string
	Revision                             int
	Passengers                           []struct {
		ID       string
		Revision int
	}
}

func (p pickupArrivalInput) valid() bool {
	for _, day := range []string{p.ArrivalDate, p.Date} {
		if parsed, err := time.Parse(time.DateOnly, day); err != nil || parsed.Format(time.DateOnly) != day {
			return false
		}
	}
	for _, clock := range []string{p.ArrivalTime, p.Time} {
		if parsed, err := time.Parse("15:04", clock); err != nil || parsed.Format("15:04") != clock {
			return false
		}
	}
	seen := make(map[string]bool)
	for _, passenger := range p.Passengers {
		key := strings.ToLower(passenger.ID)
		if !workspaceUUID.MatchString(key) || passenger.Revision < 1 || seen[key] {
			return false
		}
		seen[key] = true
	}
	return p.Revision > 0 && len(seen) > 0 && len(seen) <= 100
}

// pickupArrival handles a late or changed arrival in one step: the passengers'
// guest records and the pickup's own time change together, or not at all.
func (a *workspaceHTTP) pickupArrival(w http.ResponseWriter, r *http.Request, actor string) {
	wedding, id := r.PathValue("wedding"), r.PathValue("pickup")
	if !workspaceUUID.MatchString(wedding) || !workspaceUUID.MatchString(id) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	var input pickupArrivalInput
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !input.valid() {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Enter the new arrival and pickup date and time, and choose at least one passenger.")
		return
	}
	if err := a.store.movePickupArrival(r.Context(), wedding, actor, id, input); err != nil {
		pickupFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *workspaceStore) movePickupArrival(ctx context.Context, wedding, actor, id string, p pickupArrivalInput) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockGuestIdentity(ctx, tx, wedding, actor); err != nil {
		return err
	}
	// A driver who agreed to the old time has not agreed to the new one.
	// Other passengers' changed arrivals still need a review, so only the ones
	// chosen here are brought up to date on the pickup.
	var updated string
	err = scanWorkspace(tx.QueryRowContext(ctx, `UPDATE wedding_pickups SET pickup_date = $3, pickup_time = $4, revision = revision + 1,
		driver_confirmed = CASE WHEN pickup_date = $3::date AND pickup_time = $4 THEN driver_confirmed ELSE '' END
		WHERE wedding_id = $1 AND id = $2 AND revision = $5 RETURNING id`, wedding, id, p.Date, p.Time, p.Revision), &updated)
	if errors.Is(err, errWorkspaceNotFound) {
		return errWorkspaceConflict
	}
	if err != nil {
		return err
	}
	for _, passenger := range p.Passengers {
		result, err := tx.ExecContext(ctx, `UPDATE wedding_guests g SET arrival_date = $4, arrival_time = $5::time, revision = g.revision + 1
			WHERE g.wedding_id = $1 AND g.id = $3 AND g.revision = $6
			AND (g.departure_date IS NULL OR g.departure_date >= $4::date)
			AND EXISTS (SELECT 1 FROM wedding_pickup_passengers l WHERE l.wedding_id = $1 AND l.pickup_id = $2 AND l.guest_id = g.id)`,
			wedding, id, passenger.ID, p.ArrivalDate, p.ArrivalTime, passenger.Revision)
		if err != nil {
			return err
		}
		if err := checkRSVPRows(result, 1); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE wedding_pickup_passengers SET arrival_date = $4, arrival_time = $5
			WHERE wedding_id = $1 AND pickup_id = $2 AND guest_id = $3`, wedding, id, passenger.ID, p.ArrivalDate, p.ArrivalTime); err != nil {
			return err
		}
	}
	return tx.Commit()
}
