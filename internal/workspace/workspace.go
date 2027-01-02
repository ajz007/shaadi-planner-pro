package workspace

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
	_ "time/tzdata"
	"unicode/utf8"

	_ "github.com/jackc/pgx/v5/stdlib"
)

//go:embed migrations/001_workspace.sql
var initialWorkspaceMigration string

//go:embed migrations/002_sessions.sql
var workspaceSessionMigration string

//go:embed migrations/003_workbook_import.sql
var workspaceImportMigration string

//go:embed migrations/004_live_guests.sql
var workspaceGuestMigration string

//go:embed migrations/005_live_transport.sql
var workspaceTransportMigration string

//go:embed migrations/006_repair_arrival_times.sql
var workspaceArrivalRepairMigration string

//go:embed migrations/007_live_logistics.sql
var workspaceLogisticsMigration string

//go:embed migrations/008_live_finance.sql
var workspaceFinanceMigration string

//go:embed migrations/009_readiness_places_documents.sql
var workspaceReadinessMigration string

//go:embed migrations/010_guest_stay_required.sql
var workspaceGuestStayMigration string

//go:embed migrations/011_guest_rsvp.sql
var workspaceGuestRSVPMigration string

//go:embed migrations/012_wedding_run_sheet.sql
var workspaceRunSheetMigration string

//go:embed migrations/013_guest_wedding_page.sql
var workspaceGuestPageMigration string

//go:embed migrations/014_reusable_guest_schedules.sql
var workspaceReusableScheduleMigration string

//go:embed migrations/015_function_guest_visibility.sql
var workspaceFunctionVisibilityMigration string

//go:embed migrations/016_guest_labels.sql
var workspaceGuestLabelsMigration string

//go:embed migrations/017_category_budgets.sql
var workspaceBudgetMigration string

//go:embed migrations/018_wedding_invitation.sql
var workspaceInvitationMigration string

//go:embed migrations/019_invitation_publishing.sql
var workspaceInvitationPublishingMigration string

//go:embed migrations/020_family_passes.sql
var familyPassMigration string

//go:embed migrations/021_family_pass_access.sql
var familyPassAccessMigration string

//go:embed migrations/022_admin_analytics.sql
var adminAnalyticsMigration string

//go:embed migrations/023_google_account_emails.sql
var googleAccountEmailsMigration string

//go:embed migrations/024_wedding_videos.sql
var weddingVideosMigration string

//go:embed migrations/025_wedding_team_access.sql
var weddingTeamAccessMigration string

//go:embed migrations/026_delegated_family_invites.sql
var delegatedFamilyInvitesMigration string

//go:embed migrations/027_payment_payers.sql
var paymentPayersMigration string

//go:embed migrations/028_invitation_funnel.sql
var invitationFunnelMigration string

//go:embed migrations/029_invitation_plan.sql
var invitationPlanMigration string

//go:embed migrations/030_invitation_share.sql
var invitationShareMigration string

//go:embed migrations/031_invitation_upgrade.sql
var invitationUpgradeMigration string

//go:embed migrations/032_save_the_date_design.sql
var saveTheDateDesignMigration string

//go:embed migrations/033_couple_names.sql
var coupleNamesMigration string

//go:embed migrations/034_account_signins.sql
var accountSigninsMigration string

//go:embed migrations/035_room_planner.sql
var roomPlannerMigration string

//go:embed migrations/036_room_hotels.sql
var roomHotelsMigration string

//go:embed migrations/037_room_booking_details.sql
var roomBookingDetailsMigration string

//go:embed migrations/038_stay_dates.sql
var stayDatesMigration string

//go:embed migrations/039_guest_phone.sql
var guestPhoneMigration string

//go:embed migrations/040_travel_departure.sql
var travelDepartureMigration string

//go:embed migrations/041_wedding_photos.sql
var weddingPhotosMigration string

//go:embed migrations/042_guest_page_photo_name.sql
var guestPagePhotoNameMigration string

//go:embed migrations/043_invitation_couple_photo.sql
var invitationCouplePhotoMigration string

//go:embed migrations/044_invitation_preview_link.sql
var invitationPreviewLinkMigration string

//go:embed migrations/045_professional_organizations.sql
var professionalOrganizationsMigration string

//go:embed migrations/046_professional_weddings.sql
var professionalWeddingsMigration string

//go:embed migrations/047_professional_templates.sql
var professionalTemplatesMigration string

//go:embed migrations/048_invitation_reminders.sql
var invitationRemindersMigration string

//go:embed migrations/049_professional_client_portals.sql
var professionalClientPortalsMigration string

//go:embed migrations/050_professional_credits.sql
var professionalCreditsMigration string

//go:embed migrations/051_professional_onboarding.sql
var professionalOnboardingMigration string

//go:embed migrations/052_professional_campaigns.sql
var professionalCampaignsMigration string

//go:embed migrations/053_professional_pilot_review.sql
var professionalPilotReviewMigration string

//go:embed migrations/054_rsvp_link_sent.sql
var rsvpLinkSentMigration string

//go:embed migrations/055_pickup_driver_phone.sql
var pickupDriverPhoneMigration string

//go:embed migrations/056_rsvp_link_addresses.sql
var rsvpLinkAddressesMigration string

//go:embed migrations/057_rsvp_guest_list.sql
var rsvpGuestListMigration string

//go:embed migrations/058_payment_stages.sql
var paymentStagesMigration string

//go:embed migrations/059_vendor_directory.sql
var vendorDirectoryMigration string

//go:embed migrations/060_task_alerts.sql
var taskAlertsMigration string

//go:embed migrations/061_vendor_call_sheets.sql
var vendorCallSheetsMigration string

//go:embed migrations/062_agency_brand.sql
var agencyBrandMigration string

//go:embed migrations/063_couple_pages.sql
var couplePagesMigration string

//go:embed migrations/064_couple_sides.sql
var coupleSidesMigration string

//go:embed migrations/065_couple_wishes.sql
var coupleWishesMigration string

//go:embed migrations/066_couple_public_link.sql
var couplePublicLinkMigration string

//go:embed migrations/067_couple_quiz.sql
var coupleQuizMigration string

//go:embed migrations/068_couple_shoes.sql
var coupleShoesMigration string

//go:embed migrations/069_couple_songs.sql
var coupleSongsMigration string

//go:embed migrations/070_wedding_details.sql
var weddingDetailsMigration string

//go:embed migrations/071_professional_phones.sql
var professionalPhonesMigration string

//go:embed migrations/072_hotel_side_rooms.sql
var hotelSideRoomsMigration string

//go:embed migrations/073_arrival_place.sql
var arrivalPlaceMigration string

//go:embed migrations/074_room_sets.sql
var roomSetsMigration string

//go:embed migrations/075_room_rules.sql
var roomRulesMigration string

//go:embed migrations/076_whatsapp_rsvp.sql
var whatsappRSVPMigration string

//go:embed migrations/077_room_turns.sql
var roomTurnsMigration string

var (
	errWorkspaceNotFound    = errors.New("record not found or access denied")
	errWorkspaceConflict    = errors.New("record changed or no longer available")
	errWorkspaceInput       = errors.New("invalid workspace data")
	errRoomFull             = errors.New("room has no free bed")
	errRoomGuestsChanged    = errors.New("room guests changed since the plan was made")
	errRoomsHaveGuests      = errors.New("rooms to drop have guests")
	errHotelRoomsChanged    = errors.New("hotel rooms changed since the form was opened")
	errFamilyPassRequired   = errors.New("family pass required")
	errFamilyWeddingExpired = errors.New("wedding date is outside access period")
)

type workspaceStore struct {
	db       *sql.DB
	passMode string
	// invitationPack lets accounts create free invitation-only weddings.
	invitationPack bool
	// photos keeps family photos in S3; nil keeps them in PostgreSQL.
	photos photoObjects
}

func openWorkspace(ctx context.Context, connection string) (*workspaceStore, error) {
	db, err := sql.Open("pgx", connection)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(10)
	store := &workspaceStore{db: db}
	if err := store.migrate(ctx); err != nil {
		db.Close()
		return nil, err
	}
	return store, nil
}

func (s *workspaceStore) migrate(ctx context.Context) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "SELECT pg_advisory_xact_lock(718035190)"); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "CREATE TABLE IF NOT EXISTS workspace_migrations (version integer PRIMARY KEY)"); err != nil {
		return err
	}
	migrations := []string{
		initialWorkspaceMigration, workspaceSessionMigration, workspaceImportMigration, workspaceGuestMigration,
		workspaceTransportMigration, workspaceArrivalRepairMigration, workspaceLogisticsMigration, workspaceFinanceMigration,
		workspaceReadinessMigration, workspaceGuestStayMigration, workspaceGuestRSVPMigration, workspaceRunSheetMigration,
		workspaceGuestPageMigration, workspaceReusableScheduleMigration, workspaceFunctionVisibilityMigration,
		workspaceGuestLabelsMigration, workspaceBudgetMigration, workspaceInvitationMigration, workspaceInvitationPublishingMigration, familyPassMigration, familyPassAccessMigration,
		adminAnalyticsMigration, googleAccountEmailsMigration, weddingVideosMigration, weddingTeamAccessMigration, delegatedFamilyInvitesMigration,
		paymentPayersMigration, invitationFunnelMigration, invitationPlanMigration, invitationShareMigration, invitationUpgradeMigration, saveTheDateDesignMigration, coupleNamesMigration, accountSigninsMigration, roomPlannerMigration, roomHotelsMigration, roomBookingDetailsMigration, stayDatesMigration, guestPhoneMigration, travelDepartureMigration,
		weddingPhotosMigration, guestPagePhotoNameMigration, invitationCouplePhotoMigration, invitationPreviewLinkMigration, professionalOrganizationsMigration, professionalWeddingsMigration, professionalTemplatesMigration, invitationRemindersMigration, professionalClientPortalsMigration, professionalCreditsMigration, professionalOnboardingMigration, professionalCampaignsMigration, professionalPilotReviewMigration, rsvpLinkSentMigration, pickupDriverPhoneMigration, rsvpLinkAddressesMigration, rsvpGuestListMigration, paymentStagesMigration, vendorDirectoryMigration, taskAlertsMigration, vendorCallSheetsMigration, agencyBrandMigration, couplePagesMigration, coupleSidesMigration, coupleWishesMigration, couplePublicLinkMigration, coupleQuizMigration, coupleShoesMigration, coupleSongsMigration, weddingDetailsMigration, professionalPhonesMigration, hotelSideRoomsMigration, arrivalPlaceMigration, roomSetsMigration, roomRulesMigration, whatsappRSVPMigration, roomTurnsMigration,
	}
	for i, migration := range migrations {
		version := i + 1
		var applied bool
		if err := tx.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM workspace_migrations WHERE version = $1)", version).Scan(&applied); err != nil {
			return err
		}
		if applied {
			continue
		}
		if _, err := tx.ExecContext(ctx, migration); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO workspace_migrations VALUES ($1)", version); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func validLabel(text string, max int) bool {
	n := utf8.RuneCountInString(strings.TrimSpace(text))
	return n > 0 && n <= max
}

func scanWorkspace(row *sql.Row, targets ...any) error {
	if err := row.Scan(targets...); errors.Is(err, sql.ErrNoRows) {
		return errWorkspaceNotFound
	} else {
		return err
	}
}

// The identity subject must come from a verified identity provider, never a
// client-supplied identity claim. It includes the issuer to prevent collisions.
func (s *workspaceStore) syncAccount(ctx context.Context, subject, name string) (string, error) {
	return syncWorkspaceAccount(ctx, s.db, subject, name)
}

func syncWorkspaceAccount(ctx context.Context, db interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}, subject, name string) (string, error) {
	if strings.TrimSpace(subject) == "" || !validLabel(name, 120) {
		return "", errWorkspaceInput
	}
	var id string
	err := scanWorkspace(db.QueryRowContext(ctx, `
		INSERT INTO workspace_accounts (identity_subject, display_name) VALUES ($1, $2)
		ON CONFLICT (identity_subject) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`,
		subject, strings.TrimSpace(name)), &id)
	return id, err
}

func (s *workspaceStore) createWedding(ctx context.Context, account, name, date, zone string) (string, error) {
	return s.createWeddingFromDraft(ctx, account, name, date, zone, nil)
}

type weddingDraft struct {
	Bride, Groom, Function, FunctionTime string
	// Older browser tabs sent the date both here and on the request.
	Date string
	// The design and palette chosen on the public invitations page, if any.
	Template, Palette string
	// TimeUnknown: setup filled in FunctionTime as a default, because the
	// couple didn't choose a time. Guests then read "Time to be announced".
	TimeUnknown bool
	// What a visitor wrote in the editor on the public site before signing in.
	// Its one function is filed under guestFunctionID until it has its own id.
	Content *invitationContent
	Options map[string]any
	Venue   string
}

// guestFunctionID matches guestFunctionId in web/src/invitationStart.ts.
const guestFunctionID = "00000000-0000-4000-8000-000000000001"

// content is the new invitation's content, for a function with this id.
func (d *weddingDraft) content(function string) ([]byte, error) {
	style := invitationEventStyle{}
	if d.Content != nil {
		style = d.Content.Events[guestFunctionID]
	}
	// A time setup filled in by default isn't shown to guests: they read
	// "Time to be announced" until the organizer clears the label in the
	// studio. A time the couple chose, even midnight, shows as usual.
	if d.TimeUnknown && style.TimeLabel == "" {
		style.TimeLabel = "Time to be announced"
	}
	events := map[string]invitationEventStyle{}
	if style != (invitationEventStyle{}) {
		events[function] = style
	}
	bride, groom := strings.TrimSpace(d.Bride), strings.TrimSpace(d.Groom)
	if d.Content == nil {
		return json.Marshal(map[string]any{"bride": map[string]string{"name": bride}, "groom": map[string]string{"name": groom}, "events": events})
	}
	content := *d.Content
	content.Bride.Name, content.Groom.Name, content.Events = bride, groom, events
	return json.Marshal(content)
}

// design returns the draft's chosen design, or the default design when the
// draft names none. An unknown design or palette rejects the draft.
func (d *weddingDraft) design() (id string, version int, options []byte, ok bool) {
	name := d.Template
	if name == "" {
		name = defaultInvitationTemplate
	}
	template, known := invitationTemplates[name]
	if !known {
		return "", 0, nil, false
	}
	chosen := map[string]any{}
	if d.Palette != "" {
		chosen["palette"] = d.Palette
	}
	strict := true
	if d.Options != nil {
		// Kept in a browser, perhaps since before the design last changed.
		chosen, strict = d.Options, false
	}
	normalized, valid := template.normalize(chosen, strict)
	if !valid {
		return "", 0, nil, false
	}
	options, err := json.Marshal(normalized)
	return template.ID, template.Version, options, err == nil
}

func (s *workspaceStore) createWeddingFromDraft(ctx context.Context, account, name, date, zone string, draft *weddingDraft) (string, error) {
	return s.createPlannedWedding(ctx, account, name, date, zone, draft, false)
}

// createPlannedWedding creates a full planner wedding, which uses a Family
// Pass when passes are required, or a free invitation-only wedding.
func (s *workspaceStore) createPlannedWedding(ctx context.Context, account, name, date, zone string, draft *weddingDraft, invitationOnly bool) (string, error) {
	if invitationOnly && (!s.invitationPack || draft == nil) {
		return "", errWorkspaceInput
	}
	_, dateErr := time.Parse(time.DateOnly, date)
	location, zoneErr := time.LoadLocation(zone)
	if !validLabel(name, 120) || dateErr != nil || zoneErr != nil || zone == "" || zone == "Local" {
		return "", errWorkspaceInput
	}
	var startsAt time.Time
	var templateID string
	var templateVersion int
	var templateOptions []byte
	if draft != nil {
		var err error
		var designed bool
		startsAt, err = time.ParseInLocation("2006-01-02T15:04", date+"T"+draft.FunctionTime, location)
		templateID, templateVersion, templateOptions, designed = draft.design()
		if err != nil || !designed || (draft.Date != "" && draft.Date != date) ||
			!validLabel(draft.Bride, 56) || !validLabel(draft.Groom, 56) || !validLabel(draft.Function, 120) ||
			!cleanText(&draft.Venue, 200, false) {
			return "", errWorkspaceInput
		}
		// Photos need an account, so a draft made before signing in has none.
		if draft.Content != nil && (!draft.Content.normalize() || len(draft.Content.photoNames()) > 0) {
			return "", errWorkspaceInput
		}
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	var id string
	if invitationOnly {
		id, err = createInvitationWedding(ctx, tx, account, name, date, zone)
	} else {
		id, err = s.createWeddingWithPass(ctx, tx, account, name, date, zone)
	}
	if err != nil {
		return "", err
	}
	if draft != nil {
		var function string
		if err = tx.QueryRowContext(ctx, `INSERT INTO wedding_functions (wedding_id, name, venue, starts_at)
			VALUES ($1, $2, $3, $4) RETURNING id`, id, strings.TrimSpace(draft.Function), draft.Venue, startsAt).Scan(&function); err != nil {
			return "", err
		}
		content, err := draft.content(function)
		if err != nil {
			return "", err
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO wedding_invitations (wedding_id, content, template_id, template_version, template_options)
			VALUES ($1, $2::jsonb, $3, $4, $5::jsonb)`, id, string(content), templateID, templateVersion, string(templateOptions))
		if err != nil {
			return "", err
		}
	}
	return id, tx.Commit()
}

func (s *workspaceStore) createWeddingWithPass(ctx context.Context, tx *sql.Tx, account, name, date, zone string) (string, error) {
	if s.passMode == "" {
		return createWorkspaceWedding(ctx, tx, account, name, date, zone)
	}
	var expired bool
	if err := tx.QueryRowContext(ctx, `SELECT (($1::date + 91)::timestamp AT TIME ZONE $2) <= now()`, date, zone).Scan(&expired); err != nil {
		return "", err
	}
	if expired {
		return "", errFamilyWeddingExpired
	}
	var pass string
	err := tx.QueryRowContext(ctx, `
		SELECT id FROM family_passes
		WHERE account_id=$1 AND mode=$2 AND consumed_at IS NULL AND revoked_at IS NULL
		ORDER BY granted_at, id LIMIT 1 FOR UPDATE`, account, s.passMode).Scan(&pass)
	if errors.Is(err, sql.ErrNoRows) {
		return "", errFamilyPassRequired
	}
	if err != nil {
		return "", err
	}
	wedding, err := createWorkspaceWedding(ctx, tx, account, name, date, zone)
	if err != nil {
		return "", err
	}
	_, err = tx.ExecContext(ctx, "UPDATE family_passes SET wedding_id=$1, consumed_at=now() WHERE id=$2", wedding, pass)
	return wedding, err
}

type workspaceQueryer interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func createWorkspaceWedding(ctx context.Context, db workspaceQueryer, account, name, date, zone string) (string, error) {
	var id string
	err := scanWorkspace(db.QueryRowContext(ctx, `
		WITH wedding AS (
			INSERT INTO weddings (name, wedding_date, time_zone)
			SELECT $2, $3, $4 FROM workspace_accounts WHERE id = $1
			RETURNING id
		), person AS (
			INSERT INTO wedding_people (wedding_id, name)
			SELECT wedding.id, a.display_name FROM wedding CROSS JOIN workspace_accounts a WHERE a.id = $1
			RETURNING id, wedding_id
		)
		INSERT INTO wedding_memberships (wedding_id, account_id, person_id, role)
		SELECT wedding_id, $1, id, 'owner' FROM person RETURNING wedding_id`,
		account, strings.TrimSpace(name), date, zone), &id)
	return id, err
}

func (s *workspaceStore) addPerson(ctx context.Context, wedding, actor, name string) (string, error) {
	if !validLabel(name, 120) {
		return "", errWorkspaceInput
	}
	var id string
	err := scanWorkspace(s.db.QueryRowContext(ctx, `
		INSERT INTO wedding_people (wedding_id, name)
		SELECT wedding_id, $3 FROM wedding_memberships
		WHERE wedding_id = $1 AND account_id = $2 AND role IN ('owner', 'co-organizer')
		RETURNING id`, wedding, actor, strings.TrimSpace(name)), &id)
	return id, err
}

func (s *workspaceStore) addFunction(ctx context.Context, wedding, actor, name, venue string, start time.Time) (string, error) {
	if !validLabel(name, 120) || start.IsZero() || utf8.RuneCountInString(venue) > 200 {
		return "", errWorkspaceInput
	}
	var id string
	err := scanWorkspace(s.db.QueryRowContext(ctx, `
		INSERT INTO wedding_functions (wedding_id, name, venue, starts_at)
		SELECT wedding_id, $3, $4, $5 FROM wedding_memberships
		WHERE wedding_id = $1 AND account_id = $2 AND role IN ('owner', 'co-organizer')
		RETURNING id`, wedding, actor, strings.TrimSpace(name), strings.TrimSpace(venue), start), &id)
	return id, err
}

func inviteHash(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

func (s *workspaceStore) invite(ctx context.Context, wedding, actor, person, role string) (string, error) {
	if role != "family" && role != "co-organizer" {
		return "", errWorkspaceInput
	}
	var secret [32]byte
	rand.Read(secret[:])
	token := base64.RawURLEncoding.EncodeToString(secret[:])
	var id string
	err := scanWorkspace(s.db.QueryRowContext(ctx, `
		INSERT INTO wedding_invites (wedding_id, person_id, role, token_hash, expires_at, delegated_by)
		SELECT m.wedding_id, p.id, $4, $5, now() + interval '24 hours',
			CASE WHEN m.role = 'co-organizer' THEN m.account_id END
		FROM wedding_memberships m JOIN wedding_people p ON p.wedding_id = m.wedding_id
		WHERE m.wedding_id = $1 AND m.account_id = $2 AND p.id = $3
		AND (m.role = 'owner' OR (m.role = 'co-organizer' AND m.can_invite_family AND $4 = 'family'))
		AND NOT EXISTS (SELECT 1 FROM wedding_memberships WHERE wedding_id = $1 AND person_id = $3)
		FOR SHARE OF m
		RETURNING person_id`, wedding, actor, person, role, inviteHash(token)), &id)
	if err != nil {
		return "", err
	}
	return token, nil
}

func (s *workspaceStore) revokeInvite(ctx context.Context, wedding, actor, token string) error {
	var id string
	return scanWorkspace(s.db.QueryRowContext(ctx, `
		UPDATE wedding_invites i SET revoked_at = now()
		FROM wedding_memberships m
		WHERE i.wedding_id = $1 AND i.token_hash = $3 AND i.consumed_at IS NULL AND i.revoked_at IS NULL
		AND m.wedding_id = i.wedding_id AND m.account_id = $2
		AND (m.role = 'owner' OR (m.role = 'co-organizer' AND i.role = 'family' AND i.delegated_by = m.account_id))
		RETURNING i.person_id`, wedding, actor, inviteHash(token)), &id)
}

func (s *workspaceStore) acceptInvite(ctx context.Context, actor, token string) (string, error) {
	var wedding string
	err := scanWorkspace(s.db.QueryRowContext(ctx, `
		WITH accepted AS (
			UPDATE wedding_invites SET consumed_at = now()
			WHERE token_hash = $2 AND expires_at > now() AND revoked_at IS NULL AND consumed_at IS NULL
			AND NOT EXISTS (SELECT 1 FROM family_wedding_access a
				WHERE a.wedding_id = wedding_invites.wedding_id AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))
			RETURNING wedding_id, person_id, role
		)
		INSERT INTO wedding_memberships (wedding_id, account_id, person_id, role)
		SELECT wedding_id, $1, person_id, role FROM accepted RETURNING wedding_id`, actor, inviteHash(token)), &wedding)
	if errors.Is(err, errWorkspaceNotFound) {
		// A browser retry can follow successful acceptance of this single-use
		// link. Only the account assigned to the invited person can reopen it.
		err = scanWorkspace(s.db.QueryRowContext(ctx, `
			SELECT i.wedding_id FROM wedding_invites i JOIN wedding_memberships m
			  ON m.wedding_id=i.wedding_id AND m.person_id=i.person_id
			WHERE i.token_hash=$2 AND i.consumed_at IS NOT NULL AND i.revoked_at IS NULL
			  AND i.expires_at > now() AND m.account_id=$1
			  AND NOT EXISTS (SELECT 1 FROM family_wedding_access a
			    WHERE a.wedding_id=i.wedding_id AND (a.revoked_at IS NOT NULL OR a.delete_at <= now()))`,
			actor, inviteHash(token)), &wedding)
	}
	return wedding, err
}

type workspaceTask struct {
	ID        string  `json:"id"`
	Title     string  `json:"title"`
	Function  *string `json:"function"`
	Assignee  *string `json:"assignee"`
	Due       *string `json:"due"`
	Claimable bool    `json:"claimable"`
	Done      bool    `json:"done"`
	Revision  int     `json:"revision"`
	// Shared: a milestone on the client's published page. Only the agency's team is told.
	// The wedding's own page sets it; listTasks doesn't.
	Shared bool `json:"shared,omitempty"`
}

func (s *workspaceStore) addTask(ctx context.Context, wedding, actor string, task workspaceTask) (string, error) {
	if !validLabel(task.Title, 240) || (task.Claimable && task.Assignee != nil) {
		return "", errWorkspaceInput
	}
	if task.Due != nil {
		if _, err := time.Parse(time.DateOnly, *task.Due); err != nil {
			return "", errWorkspaceInput
		}
	}
	var id string
	err := scanWorkspace(s.db.QueryRowContext(ctx, `
		INSERT INTO wedding_tasks (wedding_id, title, function_id, assignee_id, due_date, claimable, assignee_unseen)
		SELECT wedding_id, $3, $4, $5, $6, $7, COALESCE($5::uuid <> person_id, false) FROM wedding_memberships
		WHERE wedding_id = $1 AND account_id = $2 AND role IN ('owner', 'co-organizer')
		RETURNING id`, wedding, actor, strings.TrimSpace(task.Title), task.Function, task.Assignee, task.Due, task.Claimable), &id)
	return id, err
}

func (s *workspaceStore) listTasks(ctx context.Context, wedding, actor string) ([]workspaceTask, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT t.id, t.title, t.function_id, t.assignee_id, t.due_date::text, t.claimable, t.done, t.revision
		FROM wedding_memberships m JOIN wedding_tasks t ON t.wedding_id = m.wedding_id
		WHERE m.wedding_id = $1 AND m.account_id = $2
		AND (m.role <> 'family' OR t.assignee_id = m.person_id OR (t.claimable AND t.assignee_id IS NULL AND NOT t.done))
		ORDER BY t.due_date NULLS LAST, t.id`, wedding, actor)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	tasks := []workspaceTask{}
	for rows.Next() {
		var task workspaceTask
		if err := rows.Scan(&task.ID, &task.Title, &task.Function, &task.Assignee, &task.Due, &task.Claimable, &task.Done, &task.Revision); err != nil {
			return nil, err
		}
		tasks = append(tasks, task)
	}
	return tasks, rows.Err()
}

func (s *workspaceStore) claimTask(ctx context.Context, wedding, actor, task string) (assignee string, err error) {
	err = scanWorkspace(s.db.QueryRowContext(ctx, `
		UPDATE wedding_tasks t SET assignee_id = m.person_id, claimed_by = m.account_id, claimed_at = now(), assignee_unseen = false, revision = t.revision + 1
		FROM wedding_memberships m
		WHERE t.wedding_id = $1 AND t.id = $3 AND t.claimable AND t.assignee_id IS NULL AND NOT t.done
		AND m.wedding_id = t.wedding_id AND m.account_id = $2
		RETURNING t.assignee_id`, wedding, actor, task), &assignee)
	if errors.Is(err, errWorkspaceNotFound) {
		err = scanWorkspace(s.db.QueryRowContext(ctx, `
			SELECT p.name FROM wedding_tasks t
			JOIN wedding_memberships m ON m.wedding_id = t.wedding_id AND m.account_id = $2
			JOIN wedding_people p ON p.wedding_id = t.wedding_id AND p.id = t.assignee_id
			WHERE t.wedding_id = $1 AND t.id = $3 AND t.claimable AND t.claimed_at IS NOT NULL`, wedding, actor, task), &assignee)
		if err == nil {
			return assignee, errWorkspaceConflict
		}
	}
	return assignee, err
}

func (s *workspaceStore) setTaskDone(ctx context.Context, wedding, actor, task string, revision int, done bool) (int, error) {
	var next int
	err := scanWorkspace(s.db.QueryRowContext(ctx, `
		UPDATE wedding_tasks t SET done = $5, revision = t.revision + 1 FROM wedding_memberships m
		WHERE t.wedding_id = $1 AND t.id = $3 AND t.revision = $4 AND m.wedding_id = t.wedding_id AND m.account_id = $2
		AND (m.role <> 'family' OR m.person_id = t.assignee_id)
		RETURNING t.revision`, wedding, actor, task, revision, done), &next)
	if errors.Is(err, errWorkspaceNotFound) {
		err = scanWorkspace(s.db.QueryRowContext(ctx, `
			SELECT t.revision FROM wedding_tasks t JOIN wedding_memberships m ON m.wedding_id = t.wedding_id AND m.account_id = $2
			WHERE t.wedding_id = $1 AND t.id = $3 AND (m.role <> 'family' OR m.person_id = t.assignee_id)`,
			wedding, actor, task), &next)
		if err == nil {
			return next, errWorkspaceConflict
		}
	}
	return next, err
}

func (s *workspaceStore) reassignTask(ctx context.Context, wedding, actor, task string, revision int, assignee *string) (int, error) {
	var next int
	err := scanWorkspace(s.db.QueryRowContext(ctx, `
		UPDATE wedding_tasks t SET assignee_id = $5, claimed_by = NULL, claimed_at = NULL,
			assignee_unseen = COALESCE($5::uuid <> m.person_id AND ($5::uuid IS DISTINCT FROM t.assignee_id OR t.assignee_unseen), false), revision = t.revision + 1
		FROM wedding_memberships m
		WHERE t.wedding_id = $1 AND t.id = $3 AND t.revision = $4 AND m.wedding_id = t.wedding_id
		AND m.account_id = $2 AND m.role IN ('owner', 'co-organizer')
		RETURNING t.revision`, wedding, actor, task, revision, assignee), &next)
	if errors.Is(err, errWorkspaceNotFound) {
		err = scanWorkspace(s.db.QueryRowContext(ctx, `
			SELECT t.revision FROM wedding_tasks t JOIN wedding_memberships m ON m.wedding_id = t.wedding_id
			WHERE t.wedding_id = $1 AND m.account_id = $2 AND t.id = $3 AND m.role IN ('owner', 'co-organizer')`,
			wedding, actor, task), &next)
		if err == nil {
			return next, errWorkspaceConflict
		}
	}
	return next, err
}

func Migrate(ctx context.Context, connection string) error {
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		return err
	}
	return store.db.Close()
}
