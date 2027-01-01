package workspace

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"net/mail"
	"os"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/oauth2"
)

var workspaceUUID = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func Configure(ctx context.Context, publicOrigin string) (*workspaceHTTP, error) {
	connection, id, secret := os.Getenv("SHAADI_DATABASE_URL"), os.Getenv("SHAADI_GOOGLE_CLIENT_ID"), os.Getenv("SHAADI_GOOGLE_CLIENT_SECRET")
	localTest := os.Getenv("SHAADI_LOCAL_TEST_LOGIN") == "1"
	professionalPilot := os.Getenv("SHAADI_PROFESSIONAL_PILOT") == "1"
	professionalOnboarding := professionalPilot && os.Getenv("SHAADI_PROFESSIONAL_ONBOARDING") == "1"
	professionalCreators := os.Getenv("SHAADI_PROFESSIONAL_PILOT_EMAILS")
	notificationsRequested := os.Getenv("SHAADI_PROFESSIONAL_PILOT_EMAIL_NOTIFICATIONS") == "1"
	adminEmail := strings.ToLower(strings.TrimSpace(os.Getenv("SHAADI_ADMIN_GOOGLE_EMAIL")))
	if adminEmail != "" {
		address, err := mail.ParseAddress(adminEmail)
		if err != nil || address.Address != adminEmail {
			return nil, errors.New("SHAADI_ADMIN_GOOGLE_EMAIL must contain a single Google account email")
		}
	}
	if publicOrigin != "" && localTest {
		return nil, errors.New("local test sign-in is only available in loopback mode")
	}
	if publicOrigin == "" && id == "" && secret == "" && !localTest {
		return nil, nil
	}
	if connection == "" || (!localTest && (id == "" || secret == "")) {
		return nil, errors.New("workspace sign-in requires a database URL and both Google OAuth credentials")
	}
	if localTest {
		config, err := pgx.ParseConfig(connection)
		if err != nil || config.Database != "shaadi_local" || (config.Host != "127.0.0.1" && config.Host != "localhost") ||
			id != "" || secret != "" {
			return nil, errors.New("local test sign-in requires a local shaadi_local database and no Google credentials")
		}
		for _, fallback := range config.Fallbacks {
			if fallback.Host != "127.0.0.1" && fallback.Host != "localhost" {
				return nil, errors.New("local test database fallbacks must be loopback addresses")
			}
		}
	}
	origin := publicOrigin
	if origin == "" {
		origin = os.Getenv("SHAADI_WORKSPACE_ORIGIN")
		if origin == "" {
			origin = "http://localhost:8080"
		}
		if origin != "http://localhost:8080" && origin != "http://127.0.0.1:8080" {
			return nil, errors.New("workspace origin must match the local demo address")
		}
	}
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		return nil, errors.New("could not connect to or migrate the workspace database")
	}
	store.invitationPack = os.Getenv("SHAADI_INVITATION_PACK") == "1"
	if os.Getenv("SHAADI_FAMILY_PASS_REQUIRED") == "1" {
		store.passMode = os.Getenv("SHAADI_EXCEL_MODE")
		if store.passMode != "test" && store.passMode != "live" {
			store.db.Close()
			return nil, errors.New("Family Pass access requires a configured checkout mode")
		}
	}
	creditMode := ""
	if professionalPilot && os.Getenv("SHAADI_PROFESSIONAL_CREDITS") == "1" {
		// Keep the legacy explicit Family Pass path intact. Credits cannot
		// bypass a deployment's entitlement configuration.
		if store.passMode == "" {
			store.db.Close()
			return nil, errors.New("professional credits require Family Pass access and a configured checkout mode")
		}
		creditMode = store.passMode
	}
	renderer, err := newLambdaVideoRenderer(ctx)
	if err != nil {
		store.db.Close()
		return nil, err
	}
	photos, err := newS3PhotoObjects(ctx)
	if err != nil {
		store.db.Close()
		return nil, err
	}
	if photos != nil {
		store.photos = photos
	} else if publicOrigin != "" {
		log.Print("SHAADI_PHOTO_BUCKET is not set, so family photos are kept in the database.")
	}
	var video videoRenderer
	if renderer != nil {
		video = renderer
	}
	if localTest {
		return &workspaceHTTP{store: store, origin: origin, localTest: true, video: video, professionalPilot: professionalPilot, professionalOnboarding: professionalOnboarding, professionalCreators: professionalCreators, professionalCreditMode: creditMode}, nil
	}
	config := oauth2.Config{
		ClientID: id, ClientSecret: secret, RedirectURL: origin + "/auth/google/callback",
		Scopes: []string{"openid", "profile", "email"},
		Endpoint: oauth2.Endpoint{
			AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token",
			AuthStyle: oauth2.AuthStyleInParams,
		},
	}
	return &workspaceHTTP{store: store, origin: origin, login: googleWorkspaceLogin{config: config}, adminEmail: adminEmail, video: video, professionalPilot: professionalPilot, professionalOnboarding: professionalOnboarding, professionalCreators: professionalCreators, professionalCreditMode: creditMode, professionalPilotNotifications: notificationsRequested && professionalOnboarding && adminEmail != ""}, nil
}

func (a *workspaceHTTP) matchesHost(r *http.Request) bool {
	_, host, _ := strings.Cut(a.origin, "://")
	return r.Host == host
}

type workspaceRequest func(http.ResponseWriter, *http.Request, string)

func (a *workspaceHTTP) protected(next workspaceRequest) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if r.Method != http.MethodGet && r.Header.Get("Origin") != a.origin {
			httpx.Fail(w, http.StatusForbidden, "Open the workspace from its configured address.")
			return
		}
		account, _, err := a.session(r.Context(), r)
		if errors.Is(err, errWorkspaceNotFound) {
			httpx.Fail(w, http.StatusUnauthorized, "Sign in to open the workspace.")
			return
		}
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		if wedding := r.PathValue("wedding"); workspaceUUID.MatchString(wedding) {
			var blocked bool
			var plan string
			err := a.store.db.QueryRowContext(r.Context(), `SELECT EXISTS (
				SELECT 1 FROM family_wedding_access a JOIN wedding_memberships m ON m.wedding_id=a.wedding_id
				WHERE a.wedding_id=$1 AND m.account_id=$2
				AND (a.delete_at <= now() OR (a.revoked_at IS NOT NULL AND NOT ($3 AND m.role='owner')))
			), COALESCE((SELECT plan FROM weddings WHERE id=$1), 'family')`,
				wedding, account, r.Pattern == "GET /api/workspace/weddings/{wedding}/snapshot.xlsx").Scan(&blocked, &plan)
			if err != nil {
				workspaceFailure(w, err)
				return
			}
			if blocked {
				httpx.Fail(w, http.StatusGone, "Access to this wedding has ended.")
				return
			}
			if plan == "invitation" && !invitationRoute(r) {
				httpx.Fail(w, http.StatusPaymentRequired, "This part of the planner comes with the Family Pass.")
				return
			}
		}
		next(w, r, account)
	}
}

func (a *workspaceHTTP) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/workspace/session", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if a == nil {
			httpx.Reply(w, http.StatusOK, map[string]bool{"configured": false})
			return
		}
		if !a.matchesHost(r) {
			response := map[string]any{"configured": true, "workspaceURL": a.origin + "/#workspace"}
			if a.professionalPilot && a.professionalOnboarding {
				response["professionalOnboarding"] = true
				response["professionalURL"] = a.origin + "/#professional"
			}
			httpx.Reply(w, http.StatusOK, response)
			return
		}
		account, name, err := a.session(r.Context(), r)
		if err != nil && !errors.Is(err, errWorkspaceNotFound) {
			workspaceFailure(w, err)
			return
		}
		response := map[string]any{"configured": true, "name": name, "localTest": a.localTest,
			"familyPassRequired": a.store.passMode != "", "invitationPack": a.store.invitationPack, "accountId": account}
		// Only the admin's own session is told that the admin pages exist.
		if _, admin, err := a.adminSession(r.Context(), r); err == nil && admin {
			response["admin"] = true
		}
		if a.professionalPilot && account != "" {
			response["professionalPilot"] = true
			// My weddings leads with the agency. Signing in must not fail if this can't be read.
			if agencies, err := a.professionalOrganizations(r.Context(), account); err == nil {
				response["agencies"] = agencies
			}
		}
		if a.professionalPilot && a.professionalOnboarding {
			response["professionalOnboarding"] = true
		}
		httpx.Reply(w, http.StatusOK, response)
	})
	if a == nil {
		return
	}
	if a.localTest {
		mux.HandleFunc("POST /auth/local", a.localSignIn)
	} else {
		mux.HandleFunc("GET /auth/google/start", func(w http.ResponseWriter, r *http.Request) {
			if !a.matchesHost(r) {
				http.Redirect(w, r, a.origin+"/#workspace", http.StatusSeeOther)
				return
			}
			a.startLogin(w, r)
		})
		mux.HandleFunc("GET /auth/google/callback", a.finishLogin)
	}
	if a.professionalPilot {
		a.registerProfessionalWorkspace(mux)
	}
	mux.HandleFunc("POST /api/workspace/logout", a.logout)
	mux.HandleFunc("POST /api/funnel", a.countFunnelStep)
	mux.HandleFunc("GET /api/workspace/weddings", a.protected(a.weddings))
	mux.HandleFunc("POST /api/workspace/weddings", a.protected(a.create))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}", a.protected(a.view))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/{action}", a.protected(a.action))
	mux.HandleFunc("POST /api/workspace/join", a.protected(a.join))
	mux.HandleFunc("POST /api/workspace/import/preview", a.protected(a.importPreview))
	mux.HandleFunc("POST /api/workspace/import/confirm", a.protected(a.importConfirm))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/imported-sections", a.protected(a.importedSections))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guests", a.protected(a.guests))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/transportation", a.protected(a.pickups))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/transportation/{pickup}", a.protected(a.savePickup))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/transportation/{pickup}/progress", a.protected(a.pickupProgress))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/transportation/{pickup}/arrival", a.protected(a.pickupArrival))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guests/{guest}", a.protected(a.saveGuest))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guests/import", a.protected(a.importGuests))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guests/bulk", a.protected(a.bulkEditGuests))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guest-rsvp", a.protected(a.organizerRSVP))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp", a.protected(a.createRSVP))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/links/{id}", a.protected(a.changeRSVPLink))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/replies/{id}", a.protected(a.organizerRSVPReply))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/travel/{guest}", a.protected(a.applyRSVPTravel))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guest-rsvp/whatsapp", a.protected(a.whatsappStatus))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/whatsapp", a.protected(a.sendWhatsAppInvites))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/whatsapp/stop", a.protected(a.stopWhatsAppMessages))
	if a.whatsapp != nil {
		mux.HandleFunc("GET /api/whatsapp/webhook", a.verifyWhatsAppWebhook)
		mux.HandleFunc("POST /api/whatsapp/webhook", a.whatsappWebhook)
	}
	mux.HandleFunc("POST /api/guest-rsvp", a.guestRSVP)
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/couple-page", a.protected(a.couplePageSettings))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/couple-page", a.protected(a.saveCouplePage))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/couple-page/share", a.protected(a.saveCoupleShare))
	mux.HandleFunc("GET /api/public-couple-page/{slug}", a.publicCouplePage)
	mux.HandleFunc("GET /c/{slug}", a.coupleSharePage)
	mux.HandleFunc("POST /api/guest-couple-page", a.guestCouplePage)
	mux.HandleFunc("POST /api/guest-couple-side", a.guestCoupleSide)
	mux.HandleFunc("POST /api/guest-couple-wish", a.guestCoupleWish)
	mux.HandleFunc("POST /api/guest-couple-wish/remove", a.guestRemoveCoupleWish)
	mux.HandleFunc("POST /api/guest-couple-reaction", a.guestCoupleReaction)
	mux.HandleFunc("POST /api/guest-couple-answer", a.guestCoupleAnswer)
	mux.HandleFunc("POST /api/guest-couple-shoes", a.guestCoupleShoes)
	mux.HandleFunc("POST /api/guest-couple-song", a.guestCoupleSong)
	mux.HandleFunc("POST /api/guest-couple-song/remove", a.guestRemoveCoupleSong)
	mux.HandleFunc("POST /api/guest-couple-song/vote", a.guestCoupleSongVote)
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/couple-page/songs", a.protected(a.coupleSongs))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/couple-page/songs/{id}", a.protected(a.moderateCouple("wedding_couple_songs")))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/couple-page/wishes", a.protected(a.coupleWishes))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/couple-page/wishes/{id}", a.protected(a.moderateCouple("wedding_couple_wishes")))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guest-rsvp/page", a.protected(a.guestPageSettings))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/page", a.protected(a.saveGuestPageSettings))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guest-rsvp/schedule", a.protected(a.guestScheduleLinks))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/schedule", a.protected(a.createGuestScheduleLink))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/schedule/{id}", a.protected(a.revokeGuestScheduleLink))
	mux.HandleFunc("POST /api/guest-schedule", a.guestSchedule)
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guest-rsvp/invitation", a.protected(a.invitationSettings))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation", a.protected(a.saveInvitationSettings))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guest-rsvp/invitation/music", a.protected(a.invitationMusic))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/music", a.protected(a.saveInvitationMusic))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/publish", a.protected(a.publishInvitation))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/share", a.protected(a.saveInvitationShare))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/photos", a.protected(a.uploadInvitationPhoto))
	mux.HandleFunc("GET /media/photos/{file}", a.weddingPhotoFile)
	mux.HandleFunc("GET /media/logos/{file}", a.logoFile)
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/preview-link", a.protected(a.saveInvitationPreview))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/invitation/reminder", a.protected(a.saveInvitationReminder))
	mux.HandleFunc("GET /reminders/stop/{token}", a.stopReminders)
	mux.HandleFunc("POST /reminders/stop/{token}", a.stopReminders)
	mux.HandleFunc("GET /api/invitation-preview/{slug}", a.invitationPreviewPage)
	mux.HandleFunc("GET /p/{slug}", a.previewPage)
	mux.HandleFunc("GET /api/public-invitation/{slug}", a.publicInvitationPage)
	mux.HandleFunc("GET /api/public-invitation/{slug}/music", a.publicInvitationMusic)
	mux.HandleFunc("GET /i/{slug}", a.sharePage)
	mux.HandleFunc("GET /i/{slug}/photo.jpg", a.sharedPhoto)
	mux.HandleFunc("GET /share-cards/{file}", shareCardFile)
	mux.HandleFunc("GET /sample-videos/{design}/{version}/{file}", sampleVideos(sampleVideoBucket()))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guest-rsvp/videos", a.protected(a.weddingVideos))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/videos", a.protected(a.requestWeddingVideo))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/guest-rsvp/videos/{kind}", a.protected(a.weddingVideoFile))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/guest-rsvp/videos/design", a.protected(a.saveVideoDesign))
	mux.HandleFunc("GET /api/video-photo/{token}", a.videoPhoto)
	mux.HandleFunc("POST /api/guest-invitation-music", a.guestInvitationMusic)
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/logistics/{section}", a.protected(a.logistics))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/logistics/{section}/{record}", a.protected(a.saveLogistics))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/rooms", a.protected(a.rooms))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/rooms/{action}", a.protected(a.rooms))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/planning", a.protected(a.planning))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/planning/{kind}/{record}", a.protected(a.savePlanning))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/vendors/{vendor}/documents", a.protected(a.vendorDocuments))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/vendors/{vendor}/documents", a.protected(a.uploadVendorDocuments))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/vendors/{vendor}/documents/{document}", a.protected(a.downloadVendorDocument))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/vendors/{vendor}/documents/{document}", a.protected(a.removeVendorDocument))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/team-access", a.protected(a.teamAccess))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/team-access/{person}", a.protected(a.saveTeamAccess))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/vendor-contacts", a.protected(a.vendorContacts))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/call-sheets", a.protected(a.callSheets))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/call-sheets/{vendor}", a.protected(a.saveCallSheet))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/call-sheets/{vendor}/stop", a.protected(a.stopCallSheet))
	mux.HandleFunc("POST /api/call-sheet", a.vendorCallSheet)
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/emergency-contacts", a.protected(a.emergencyContacts))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/details/{section}", a.protected(a.details))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/details/{section}/{record}", a.protected(a.saveDetail))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/finance", a.protected(a.finance))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/settle-up", a.protected(a.settleUp))
	mux.HandleFunc("POST /api/workspace/weddings/{wedding}/finance/{kind}/{record}", a.protected(a.saveFinance))
	mux.HandleFunc("GET /api/workspace/weddings/{wedding}/snapshot.xlsx", a.protected(a.weddingSnapshot))
}

// RegisterInvitationPack adds the Invitation Pack checkout for an
// invitation-only wedding. The shop checks that the account organizes it.
func (a *workspaceHTTP) RegisterInvitationPack(mux *http.ServeMux, status, create func(http.ResponseWriter, *http.Request, string)) {
	if a != nil {
		mux.HandleFunc("GET /api/workspace/weddings/{wedding}/invitation-pack", a.protected(status))
		mux.HandleFunc("POST /api/workspace/weddings/{wedding}/invitation-pack", a.protected(create))
	}
}

// RegisterInvitationUpgrade adds the upgrade from an Invitation Pack wedding
// to the Family Pass. The shop checks that the account organizes it.
func (a *workspaceHTTP) RegisterInvitationUpgrade(mux *http.ServeMux, status, create func(http.ResponseWriter, *http.Request, string)) {
	if a != nil {
		mux.HandleFunc("GET /api/workspace/weddings/{wedding}/invitation-upgrade", a.protected(status))
		mux.HandleFunc("POST /api/workspace/weddings/{wedding}/invitation-upgrade", a.protected(create))
	}
}

func (a *workspaceHTTP) RegisterFamilyPass(mux *http.ServeMux, status, create func(http.ResponseWriter, *http.Request, string)) {
	if a != nil {
		mux.HandleFunc("GET /api/workspace/family-pass", a.protected(status))
		mux.HandleFunc("POST /api/workspace/family-pass", a.protected(create))
	}
}

func workspaceFailure(w http.ResponseWriter, err error) {
	var dbError *pgconn.PgError
	switch {
	case errors.Is(err, errWeddingDateRange):
		httpx.Fail(w, http.StatusUnprocessableEntity, "Choose a wedding date between today and two years from now.")
	case errors.Is(err, errFamilyWeddingExpired):
		httpx.Fail(w, http.StatusUnprocessableEntity, "Choose a wedding date within the Family Pass access period.")
	case errors.Is(err, errInvitationDraftLimit):
		httpx.Fail(w, http.StatusConflict, "You already have a free invitation in progress. Open it from My weddings: you can still change its names, date and design there.")
	case errors.Is(err, errCoupleNamesChanged):
		httpx.Fail(w, http.StatusConflict, "The couple’s names are fixed once you’ve paid, so one payment is for one wedding. Small spelling fixes are fine. Need a bigger correction? Write to us at support@shaadiplannerpro.com.")
	case errors.Is(err, errInvitationUnpaid):
		httpx.Fail(w, http.StatusPaymentRequired, "Get the Invitation Pack to publish your invitation and download its videos.")
	case errors.Is(err, errProfessionalCreditRequired):
		httpx.Fail(w, http.StatusPaymentRequired, "No unused wedding credit is available for this organization.")
	case errors.Is(err, errFamilyPassRequired):
		httpx.Fail(w, http.StatusPaymentRequired, "Activate a Family Pass to create a wedding.")
	case errors.Is(err, errWorkspaceNotFound):
		httpx.Fail(w, http.StatusNotFound, "This record is unavailable.")
	case errors.Is(err, errWorkspaceInput):
		httpx.Fail(w, http.StatusUnprocessableEntity, "Check the details and try again.")
	case errors.Is(err, errRoomFull):
		httpx.Fail(w, http.StatusConflict, "That room has just filled up. Choose another room.")
	case errors.Is(err, errRoomGuestsChanged):
		httpx.Fail(w, http.StatusConflict, "Some guests were moved since this plan was made, so nothing was saved. Look at the new plan and save again.")
	case errors.Is(err, errHotelRoomsChanged):
		httpx.Fail(w, http.StatusConflict, "This hotel's rooms have changed since you opened this form. Reload the page and try again.")
	case errors.Is(err, errRoomsHaveGuests):
		httpx.Fail(w, http.StatusConflict, "Some of the rooms you are taking away have guests in them. Move those guests out first, then lower the number.")
	case errors.Is(err, errWorkspaceConflict):
		httpx.Fail(w, http.StatusConflict, "The plan changed. Refresh and try again.")
	case errors.As(err, &dbError) && dbError.Code == "23505":
		httpx.Fail(w, http.StatusConflict, "This person or account already belongs to the wedding.")
	case errors.As(err, &dbError) && dbError.Code == "23503":
		httpx.Fail(w, http.StatusUnprocessableEntity, "The selected person or function is unavailable.")
	default:
		log.Printf("workspace request failed: %T", err)
		httpx.Fail(w, http.StatusInternalServerError, "The workspace could not complete this request.")
	}
}

type weddingSummary struct {
	// Plan is "family" for the full planner or "invitation" for an
	// invitation-only wedding. Paid is false only for an invitation-only
	// wedding without an invitation pass.
	Plan            string     `json:"plan"`
	Paid            bool       `json:"paid"`
	CanInviteFamily bool       `json:"canInviteFamily,omitempty"`
	FinanceAccess   string     `json:"financeAccess,omitempty"`
	ExportOnly      bool       `json:"exportOnly,omitempty"`
	AccessEndsAt    *time.Time `json:"accessEndsAt,omitempty"`
	ID              string     `json:"id"`
	Name            string     `json:"name"`
	Date            string     `json:"date"`
	TimeZone        string     `json:"timeZone"`
	Role            string     `json:"role"`
	PersonID        string     `json:"personId"`
	// Organization is the agency running this wedding. Only its owner and the
	// staff assigned here see it; the couple's family never do.
	Organization *weddingOrganization `json:"organization,omitempty"`
}

type weddingOrganization struct {
	ID string `json:"id"`
	agencyBrand
}

type workspacePerson struct {
	Joined bool   `json:"joined,omitempty"`
	ID     string `json:"id"`
	Name   string `json:"name"`
}

type workspaceFunction struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Venue      string    `json:"venue"`
	StartsAt   time.Time `json:"startsAt"`
	Duration   *int      `json:"duration"` // minutes, when set
	FamilyOnly bool      `json:"familyOnly"`
}

type workspaceRowsQueryer interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}

func queryWorkspace[T any](ctx context.Context, db workspaceRowsQueryer, scan func(*sql.Rows, *T) error, query string, args ...any) ([]T, error) {
	rows, err := db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := []T{}
	for rows.Next() {
		var item T
		if err := scan(rows, &item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (a *workspaceHTTP) weddings(w http.ResponseWriter, r *http.Request, actor string) {
	items, err := queryWorkspace(r.Context(), a.store.db, func(row *sql.Rows, item *weddingSummary) error {
		return row.Scan(&item.ID, &item.Name, &item.Date, &item.TimeZone, &item.Role, &item.PersonID, &item.ExportOnly, &item.AccessEndsAt, &item.Plan, &item.Paid)
	}, `SELECT w.id, w.name, w.wedding_date::text, w.time_zone, m.role, m.person_id, a.revoked_at IS NOT NULL, a.delete_at,
		w.plan, w.plan = 'family' OR EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id = w.id AND p.revoked_at IS NULL)
		FROM weddings w JOIN wedding_memberships m ON w.id = m.wedding_id
		LEFT JOIN family_wedding_access a ON a.wedding_id=w.id
		WHERE m.account_id = $1 AND (a.wedding_id IS NULL OR
			(a.delete_at > now() AND (a.revoked_at IS NULL OR m.role='owner'))) ORDER BY w.created_at, w.id`, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, items)
}

func (a *workspaceHTTP) create(w http.ResponseWriter, r *http.Request, actor string) {
	var input struct {
		Name, Date, TimeZone string
		Draft                *weddingDraft
		// "invitation" creates a free invitation-only wedding.
		Plan string
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if input.Plan != "" && input.Plan != "family" && input.Plan != "invitation" {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	id, err := a.store.createPlannedWedding(r.Context(), actor, input.Name, input.Date, input.TimeZone, input.Draft, input.Plan == "invitation")
	workspaceCreated(w, id, err)
}

func (a *workspaceHTTP) view(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		httpx.Fail(w, http.StatusNotFound, "Wedding unavailable.")
		return
	}
	ctx := r.Context()
	var summary weddingSummary
	var organization weddingOrganization
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, `
		SELECT w.id, w.name, w.wedding_date::text, w.time_zone, m.role, m.person_id, m.finance_access, m.can_invite_family,
			w.plan, w.plan = 'family' OR EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id = w.id AND p.revoked_at IS NULL),
			COALESCE(o.id::text, ''), COALESCE(o.name, '')
		FROM weddings w JOIN wedding_memberships m ON w.id = m.wedding_id
		LEFT JOIN professional_organization_weddings ow ON ow.wedding_id = w.id AND $3
		LEFT JOIN professional_organizations o ON o.id = ow.organization_id AND (o.owner_account_id = $2 OR EXISTS (
			SELECT 1 FROM professional_wedding_assignments s WHERE s.wedding_id = w.id AND s.account_id = $2))
		WHERE w.id = $1 AND m.account_id = $2`, wedding, actor, a.professionalPilot),
		&summary.ID, &summary.Name, &summary.Date, &summary.TimeZone, &summary.Role, &summary.PersonID, &summary.FinanceAccess, &summary.CanInviteFamily,
		&summary.Plan, &summary.Paid, &organization.ID, &organization.Name)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if organization.ID != "" {
		brand, err := a.readProfessionalBrand(ctx, organization.ID)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		organization.LogoURL, organization.Color = brand.LogoURL, brand.Color
		summary.Organization = &organization
	}
	functions, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *workspaceFunction) error {
		return row.Scan(&item.ID, &item.Name, &item.Venue, &item.StartsAt, &item.Duration, &item.FamilyOnly)
	}, `SELECT f.id, f.name, concat_ws(' · ', p.name, NULLIF(f.venue,'')), f.starts_at, f.duration_minutes, f.family_only FROM wedding_functions f
		JOIN wedding_memberships m ON f.wedding_id = m.wedding_id
		LEFT JOIN wedding_places p ON p.wedding_id=f.wedding_id AND p.id=f.place_id
		WHERE f.wedding_id = $1 AND m.account_id = $2 ORDER BY f.starts_at, f.id`, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	people, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, item *workspacePerson) error {
		return row.Scan(&item.ID, &item.Name, &item.Joined)
	}, `SELECT p.id, p.name, EXISTS (
			SELECT 1 FROM wedding_memberships WHERE wedding_id = p.wedding_id AND person_id = p.id
		) FROM wedding_people p JOIN wedding_memberships m ON p.wedding_id = m.wedding_id
		WHERE p.wedding_id = $1 AND m.account_id = $2 AND (m.role <> 'family' OR p.id = m.person_id)
		ORDER BY p.name, p.id`, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	tasks, err := a.store.listTasks(ctx, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if summary.Organization != nil && summary.Role != "family" {
		shared, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, id *string) error { return row.Scan(id) },
			`SELECT s.value->>'taskId' FROM professional_client_portals p
			CROSS JOIN LATERAL jsonb_array_elements(p.contents->'milestones') s(value) WHERE p.wedding_id = $1 AND p.published`, wedding)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		for i := range tasks {
			tasks[i].Shared = slices.Contains(shared, tasks[i].ID)
		}
	}
	httpx.Reply(w, http.StatusOK, map[string]any{"wedding": summary, "people": people, "functions": functions, "tasks": tasks})
}

func workspaceCreated(w http.ResponseWriter, id string, err error) {
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusCreated, map[string]string{"id": id})
}

func (a *workspaceHTTP) join(w http.ResponseWriter, r *http.Request, actor string) {
	var input struct{ Token string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if len(input.Token) != 43 {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	id, err := a.store.acceptInvite(r.Context(), actor, input.Token)
	workspaceCreated(w, id, err)
}

func (a *workspaceHTTP) action(w http.ResponseWriter, r *http.Request, actor string) {
	wedding := r.PathValue("wedding")
	if !workspaceUUID.MatchString(wedding) {
		workspaceFailure(w, errWorkspaceNotFound)
		return
	}
	ctx := r.Context()
	switch r.PathValue("action") {
	case "guests":
		a.saveGuest(w, r, actor)
	case "transportation":
		a.savePickup(w, r, actor)
	case "date":
		var input struct{ Date string }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if err := a.store.changeWeddingDate(ctx, wedding, actor, input.Date); err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]string{"date": input.Date})
	case "name":
		var input struct{ Name string }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if err := a.store.renameWedding(ctx, wedding, actor, input.Name); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "people":
		var input struct{ Name string }
		if httpx.ReadJSON(w, r, &input) {
			id, err := a.store.addPerson(ctx, wedding, actor, input.Name)
			workspaceCreated(w, id, err)
		}
	case "functions":
		var input struct{ Name, Venue, StartsAt string }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		var zone string
		err := scanWorkspace(a.store.db.QueryRowContext(ctx, `
			SELECT w.time_zone FROM weddings w JOIN wedding_memberships m ON m.wedding_id = w.id
			WHERE w.id = $1 AND m.account_id = $2 AND m.role IN ('owner', 'co-organizer')`, wedding, actor), &zone)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		location, err := time.LoadLocation(zone)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		const localFormat = "2006-01-02T15:04"
		start, err := time.ParseInLocation(localFormat, input.StartsAt, location)
		if err != nil || start.Format(localFormat) != input.StartsAt {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		id, err := a.store.addFunction(ctx, wedding, actor, input.Name, input.Venue, start)
		workspaceCreated(w, id, err)
	case "tasks":
		var input struct {
			Title                   string
			Function, Assignee, Due *string
			Claimable               bool
		}
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if (input.Function != nil && !workspaceUUID.MatchString(*input.Function)) ||
			(input.Assignee != nil && !workspaceUUID.MatchString(*input.Assignee)) {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		id, err := a.store.addTask(ctx, wedding, actor, workspaceTask{
			Title: input.Title, Function: input.Function, Assignee: input.Assignee, Due: input.Due, Claimable: input.Claimable,
		})
		workspaceCreated(w, id, err)
	case "invite":
		var input struct{ Person, Role string }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if !workspaceUUID.MatchString(input.Person) {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		token, err := a.store.invite(ctx, wedding, actor, input.Person, input.Role)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusCreated, map[string]string{"token": token})
	case "revoke":
		var input struct{ Token string }
		if !httpx.ReadJSON(w, r, &input) {
			return
		}
		if len(input.Token) != 43 {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		if err := a.store.revokeInvite(ctx, wedding, actor, input.Token); err != nil {
			workspaceFailure(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	case "claim", "complete", "reassign":
		a.taskAction(w, r, actor, wedding)
	default:
		workspaceFailure(w, errWorkspaceNotFound)
	}
}

func (a *workspaceHTTP) taskAction(w http.ResponseWriter, r *http.Request, actor, wedding string) {
	var input struct {
		Task     string
		Revision int
		Done     *bool
		Assignee *string
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !workspaceUUID.MatchString(input.Task) {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	if r.PathValue("action") == "claim" {
		assignee, err := a.store.claimTask(r.Context(), wedding, actor, input.Task)
		if errors.Is(err, errWorkspaceConflict) {
			httpx.Reply(w, http.StatusConflict, map[string]string{"error": "Already claimed by " + assignee + "."})
			return
		}
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, map[string]string{"assignee": assignee})
		return
	}
	if input.Revision < 1 {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	var revision int
	var err error
	if r.PathValue("action") == "reassign" {
		if input.Assignee != nil && !workspaceUUID.MatchString(*input.Assignee) {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		revision, err = a.store.reassignTask(r.Context(), wedding, actor, input.Task, input.Revision, input.Assignee)
	} else {
		if input.Done == nil {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		revision, err = a.store.setTaskDone(r.Context(), wedding, actor, input.Task, input.Revision, *input.Done)
	}
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]int{"revision": revision})
}

func (a *workspaceHTTP) Close() {
	a.store.db.Close()
}

func (a *workspaceHTTP) MaintainImportPreviews(ctx context.Context) {
	a.store.maintainImportPreviews(ctx)
}
