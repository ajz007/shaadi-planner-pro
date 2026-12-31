package workspace

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
	"golang.org/x/oauth2"
)

const workspaceSessionCookie = "shaadi_session"
const workspaceFlowCookie = "shaadi_google_flow"
const workspaceSessionAge = 8 * time.Hour

const googleSubjectPrefix = "https://accounts.google.com:"

type workspaceIdentity struct{ subject, name, email string }

type workspaceLogin interface {
	authorizationURL(state, verifier string) string
	identity(ctx context.Context, code, verifier string) (workspaceIdentity, error)
}

type googleWorkspaceLogin struct{ config oauth2.Config }

func (g googleWorkspaceLogin) authorizationURL(state, verifier string) string {
	return g.config.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier), oauth2.SetAuthURLParam("prompt", "select_account"))
}

func (g googleWorkspaceLogin) identity(ctx context.Context, code, verifier string) (workspaceIdentity, error) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	token, err := g.config.Exchange(ctx, code, oauth2.VerifierOption(verifier))
	if err != nil {
		return workspaceIdentity{}, err
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://openidconnect.googleapis.com/v1/userinfo", nil)
	if err != nil {
		return workspaceIdentity{}, err
	}
	response, err := g.config.Client(ctx, token).Do(request)
	if err != nil {
		return workspaceIdentity{}, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return workspaceIdentity{}, errors.New("Google profile unavailable")
	}
	var profile struct {
		Sub           string `json:"sub"`
		Name          string `json:"name"`
		Email         string `json:"email"`
		EmailVerified bool   `json:"email_verified"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 64<<10)).Decode(&profile); err != nil {
		return workspaceIdentity{}, err
	}
	if profile.Sub == "" || !profile.EmailVerified {
		return workspaceIdentity{}, errors.New("Google account is unverified")
	}
	if !validLabel(profile.Name, 120) {
		profile.Name = "Wedding planner"
	}
	return workspaceIdentity{subject: googleSubjectPrefix + profile.Sub, name: profile.Name, email: profile.Email}, nil
}

type workspaceHTTP struct {
	store      *workspaceStore
	login      workspaceLogin
	origin     string
	localTest  bool
	adminEmail string
	// Professional pilot is opt-in and separate from wedding authorization.
	professionalPilot              bool
	professionalCreators           string
	professionalOnboarding         bool
	professionalKitLink            func(account string) string
	professionalPilotNotifications bool
	professionalPilotMailWorker    bool
	// Empty when organization credit redemption is disabled; otherwise test or live.
	professionalCreditMode string
	// reminders offers the studio's reminder email (StartReminders).
	reminders bool
	// whatsapp sends RSVPs from the business number; nil when it is off.
	whatsapp *whatsappRSVP
	// video renders WhatsApp videos; nil when they are not configured.
	video videoRenderer
	// indexFile is the built app page that share links are served with.
	// Empty means web/dist/index.html.
	indexFile string
}

func workspaceSecret() string {
	var random [32]byte
	rand.Read(random[:])
	return base64.RawURLEncoding.EncodeToString(random[:])
}

func (a *workspaceHTTP) cookie(w http.ResponseWriter, name, value, path string, age int) {
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: value, Path: path, MaxAge: age, HttpOnly: true,
		Secure: strings.HasPrefix(a.origin, "https://"), SameSite: http.SameSiteLaxMode,
	})
}

func (a *workspaceHTTP) startLogin(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	state, verifier := workspaceSecret(), workspaceSecret()
	flow := state + "." + verifier
	if a.adminEmail != "" && r.URL.Query().Get("admin") == "1" {
		flow += ".admin"
	} else if r.URL.Query().Get("setup") == "1" {
		flow += ".setup"
	} else if a.professionalPilot && r.URL.Query().Get("clientPortal") == "1" {
		flow += ".client"
	} else if a.professionalPilot && a.professionalOnboarding && r.URL.Query().Get("professional") == "1" {
		flow += ".professional"
	} else if a.professionalPilot && r.URL.Query().Get("home") == "1" {
		flow += ".home"
	}
	a.cookie(w, workspaceFlowCookie, flow, "/auth/google/callback", 300)
	http.Redirect(w, r, a.login.authorizationURL(state, verifier), http.StatusSeeOther)
}

func (a *workspaceHTTP) finishLogin(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	cookie, err := r.Cookie(workspaceFlowCookie)
	a.cookie(w, workspaceFlowCookie, "", "/auth/google/callback", -1)
	if err != nil {
		http.Redirect(w, r, "/#workspace?login=failed", http.StatusSeeOther)
		return
	}
	flow, admin := strings.CutSuffix(cookie.Value, ".admin")
	flow, setup := strings.CutSuffix(flow, ".setup")
	flow, clientPortal := strings.CutSuffix(flow, ".client")
	flow, professional := strings.CutSuffix(flow, ".professional")
	flow, home := strings.CutSuffix(flow, ".home")
	state, verifier, valid := strings.Cut(flow, ".")
	code := r.URL.Query().Get("code")
	if !valid || len(state) != 43 || len(verifier) != 43 || code == "" ||
		subtle.ConstantTimeCompare([]byte(state), []byte(r.URL.Query().Get("state"))) != 1 {
		http.Redirect(w, r, "/#workspace?login=failed", http.StatusSeeOther)
		return
	}
	identity, err := a.login.identity(r.Context(), code, verifier)
	if err != nil {
		http.Redirect(w, r, "/#workspace?login=failed", http.StatusSeeOther)
		return
	}
	if !a.openSession(w, r, identity) {
		return
	}
	destination := "/#workspace"
	if admin {
		destination = "/admin"
	} else if setup {
		destination += "/setup"
	} else if clientPortal && a.professionalPilot {
		destination = "/#client-portal"
	} else if professional && a.professionalPilot && a.professionalOnboarding {
		destination = "/#professional"
	} else if home && a.professionalPilot {
		// Someone who runs or works for an agency starts at its dashboard. If this
		// can't be read, My weddings still opens and links to the agency.
		var member bool
		if err := a.store.db.QueryRowContext(r.Context(), `SELECT EXISTS (SELECT 1 FROM workspace_accounts a WHERE a.identity_subject = $1 AND (
			EXISTS (SELECT 1 FROM professional_organizations o WHERE o.owner_account_id = a.id) OR
			EXISTS (SELECT 1 FROM professional_organization_staff s WHERE s.account_id = a.id)))`, identity.subject).Scan(&member); err == nil && member {
			destination = "/#professional"
		}
	}
	http.Redirect(w, r, destination, http.StatusSeeOther)
}

func (a *workspaceHTTP) openSession(w http.ResponseWriter, r *http.Request, identity workspaceIdentity) bool {
	ctx := r.Context()
	token := workspaceSecret()
	// Rotate an existing session and remove expired records as part of sign-in.
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "Could not open your workspace.")
		return false
	}
	defer tx.Rollback()
	account, err := syncWorkspaceAccount(ctx, tx, identity.subject, identity.name)
	if err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "Could not open your workspace.")
		return false
	}
	previous := ""
	if current, err := r.Cookie(workspaceSessionCookie); err == nil {
		previous = current.Value
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM workspace_sessions WHERE expires_at <= now() OR token_hash = $1", inviteHash(previous)); err != nil {
		httpx.Fail(w, http.StatusInternalServerError, "Could not open your workspace.")
		return false
	}
	var adminEmail *string
	if strings.HasPrefix(identity.subject, googleSubjectPrefix) {
		if email := strings.TrimSpace(identity.email); email != "" {
			if _, err := tx.ExecContext(ctx, `UPDATE workspace_accounts SET google_email = $1
				WHERE id = $2 AND google_email IS DISTINCT FROM $1`, email, account); err != nil {
				httpx.Fail(w, http.StatusInternalServerError, "Could not open your workspace.")
				return false
			}
		}
		if a.adminEmail != "" && strings.EqualFold(identity.email, a.adminEmail) {
			adminEmail = &a.adminEmail
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO workspace_daily_signins (day, signins)
			VALUES ((now() AT TIME ZONE 'Asia/Kolkata')::date, 1)
			ON CONFLICT (day) DO UPDATE SET signins = workspace_daily_signins.signins + 1`); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "Could not open your workspace.")
			return false
		}
		// Per-account history for the admin report: last sign-in, how often,
		// and which days, so returning users can be told from new ones.
		if _, err := tx.ExecContext(ctx, `WITH account AS (
				UPDATE workspace_accounts SET last_signin_at = now(), signin_count = signin_count + 1 WHERE id = $1 RETURNING id
			) INSERT INTO workspace_account_signin_days (day, account_id)
			SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date, id FROM account
			ON CONFLICT DO NOTHING`, account); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "Could not open your workspace.")
			return false
		}
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO workspace_sessions (token_hash, account_id, expires_at, admin_email) VALUES ($1, $2, $3, $4)",
		inviteHash(token), account, time.Now().Add(workspaceSessionAge), adminEmail); err != nil || tx.Commit() != nil {
		httpx.Fail(w, http.StatusInternalServerError, "Could not open your workspace.")
		return false
	}
	a.cookie(w, workspaceSessionCookie, token, "/", int(workspaceSessionAge.Seconds()))
	return true
}

func (a *workspaceHTTP) localSignIn(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Origin") != a.origin || "http://"+r.Host != a.origin {
		httpx.Fail(w, http.StatusForbidden, "Open the local workspace from its configured address.")
		return
	}
	var input struct{ Account string }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	names := map[string]string{"owner": "Test owner", "family": "Test family member", "cousin": "Test cousin"}
	name, ok := names[input.Account]
	if !ok {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	if a.openSession(w, r, workspaceIdentity{subject: "local-test:" + input.Account, name: name}) {
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNoContent)
	}
}

func (a *workspaceHTTP) session(ctx context.Context, r *http.Request) (account, name string, err error) {
	cookie, err := r.Cookie(workspaceSessionCookie)
	if err != nil || len(cookie.Value) != 43 {
		return "", "", errWorkspaceNotFound
	}
	err = scanWorkspace(a.store.db.QueryRowContext(ctx, `
		SELECT a.id, a.display_name FROM workspace_sessions s JOIN workspace_accounts a ON a.id = s.account_id
		WHERE s.token_hash = $1 AND s.expires_at > now()`, inviteHash(cookie.Value)), &account, &name)
	return account, name, err
}

func (a *workspaceHTTP) logout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !a.matchesHost(r) || r.Header.Get("Origin") != a.origin {
		httpx.Fail(w, http.StatusForbidden, "Open the workspace from its configured address.")
		return
	}
	if cookie, err := r.Cookie(workspaceSessionCookie); err == nil {
		if _, err := a.store.db.ExecContext(r.Context(), "DELETE FROM workspace_sessions WHERE token_hash = $1", inviteHash(cookie.Value)); err != nil {
			httpx.Fail(w, http.StatusInternalServerError, "Could not sign out. Try again.")
			return
		}
	}
	a.cookie(w, workspaceSessionCookie, "", "/", -1)
	a.cookie(w, workspaceFlowCookie, "", "/auth/google/callback", -1)
	w.WriteHeader(http.StatusNoContent)
}
