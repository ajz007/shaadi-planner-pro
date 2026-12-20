package workspace

import (
	"context"
	"errors"
	"fmt"
	"html/template"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// An organizer of an unpaid invitation can ask for one email about it. It goes
// out three days after their last change, only if the invitation is still
// unfinished, and there is never a second one for the same invitation.

// ReminderSender sends one email. stopURL accepts the one-click unsubscribe
// that mail apps offer. retry reports that the email was certainly not sent.
type ReminderSender func(ctx context.Context, address, subject, text, stopURL string) (retry bool, err error)

const maxReminderAttempts = 3

// invitationReminder is the studio's tick box: nil when it isn't offered.
type invitationReminder struct {
	Enabled bool `json:"enabled"`
}

// reminderOffer limits a wedding w and account a to an unfinished, unpaid
// invitation and someone we can write to.
const reminderOffer = `w.plan='invitation' AND COALESCE(a.google_email,'')<>''
	AND NOT EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id=w.id)
	AND NOT EXISTS (SELECT 1 FROM wedding_invitations i WHERE i.wedding_id=w.id AND i.published IS NOT NULL)
	AND EXISTS (SELECT 1 FROM wedding_memberships m WHERE m.wedding_id=w.id AND m.account_id=a.id AND m.role IN ('owner','co-organizer'))`

// reminderChoice is what the studio shows this organizer. Opening the studio
// after the email went out is counted once, as a daily total.
func (a *workspaceHTTP) reminderChoice(ctx context.Context, wedding, actor string) (*invitationReminder, error) {
	if !a.reminders {
		return nil, nil
	}
	var offered, enabled, returned bool
	err := a.store.db.QueryRowContext(ctx, `WITH back AS (
			UPDATE invitation_reminders SET returned_at=now()
			WHERE wedding_id=$1 AND account_id=$2 AND sent_at IS NOT NULL AND returned_at IS NULL RETURNING 1)
		SELECT EXISTS (SELECT 1 FROM weddings w, workspace_accounts a WHERE w.id=$1 AND a.id=$2 AND `+reminderOffer+`)
				AND NOT EXISTS (SELECT 1 FROM invitation_reminders WHERE wedding_id=$1 AND account_id=$2 AND sent_at IS NOT NULL),
			EXISTS (SELECT 1 FROM invitation_reminders WHERE wedding_id=$1 AND account_id=$2 AND sent_at IS NULL),
			EXISTS (SELECT 1 FROM back)`, wedding, actor).Scan(&offered, &enabled, &returned)
	if err != nil {
		return nil, err
	}
	if returned {
		_ = a.store.countFunnelStep(ctx, "reminder_return", "")
	}
	if !offered {
		return nil, nil
	}
	return &invitationReminder{Enabled: enabled}, nil
}

func (a *workspaceHTTP) saveInvitationReminder(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	var input struct{ Enabled bool }
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	if !input.Enabled {
		if _, err := a.store.db.ExecContext(ctx, `DELETE FROM invitation_reminders
			WHERE wedding_id=$1 AND account_id=$2 AND sent_at IS NULL`, wedding, actor); err != nil {
			workspaceFailure(w, err)
			return
		}
		httpx.Reply(w, http.StatusOK, invitationReminder{})
		return
	}
	choice, err := a.reminderChoice(ctx, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if choice == nil {
		httpx.Fail(w, http.StatusConflict, "A reminder isn’t available for this invitation.")
		return
	}
	added, err := a.store.db.ExecContext(ctx, `INSERT INTO invitation_reminders (wedding_id,account_id) VALUES ($1,$2)
		ON CONFLICT DO NOTHING`, wedding, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if count, err := added.RowsAffected(); err == nil && count == 1 {
		_ = a.store.countFunnelStep(ctx, "reminder_on", "")
	}
	httpx.Reply(w, http.StatusOK, invitationReminder{Enabled: true})
}

// StartReminders offers reminders in the studio and sends those that are due.
// Call it before Register.
func (a *workspaceHTTP) StartReminders(ctx context.Context, send ReminderSender) {
	a.reminders = true
	go func() {
		ticker := time.NewTicker(10 * time.Minute)
		defer ticker.Stop()
		india := time.FixedZone("IST", 5*60*60+30*60)
		for {
			// Nobody wants this at night.
			if hour := time.Now().In(india).Hour(); hour >= 10 && hour < 20 {
				for range 50 {
					work, err := a.sendDueReminder(ctx, send)
					if err != nil && ctx.Err() == nil {
						log.Printf("Invitation reminders: %v", err)
					}
					if !work || err != nil {
						break
					}
				}
			}
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
}

// sendDueReminder claims one due reminder, checking again that it is still
// wanted, and sends it. It reports whether there was one.
func (a *workspaceHTTP) sendDueReminder(ctx context.Context, send ReminderSender) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	token := workspaceSecret()
	var wedding, account, address, name, removed string
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, `WITH due AS (
			SELECT r.wedding_id,r.account_id,a.google_email,w.name,d.delete_at AT TIME ZONE w.time_zone AS ends
			FROM invitation_reminders r JOIN weddings w ON w.id=r.wedding_id JOIN workspace_accounts a ON a.id=r.account_id
			JOIN wedding_invitations saved ON saved.wedding_id=w.id JOIN family_wedding_access d ON d.wedding_id=w.id
			WHERE r.sent_at IS NULL AND r.attempts<$2 AND COALESCE(r.next_try_at,now())<=now()
			AND GREATEST(r.asked_at,saved.updated_at)<=now()-interval '3 days'
			AND w.wedding_date>=(now() AT TIME ZONE w.time_zone)::date AND d.delete_at>now()+interval '1 day'
			AND `+reminderOffer+`
			ORDER BY r.asked_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED)
		UPDATE invitation_reminders r SET sent_at=now(),attempts=attempts+1,stop_hash=$1 FROM due
		WHERE r.wedding_id=due.wedding_id AND r.account_id=due.account_id
		RETURNING r.wedding_id,r.account_id,due.google_email,due.name,to_char(due.ends,'FMDD FMMonth YYYY')`,
		inviteHash(token), maxReminderAttempts), &wedding, &account, &address, &name, &removed)
	if errors.Is(err, errWorkspaceNotFound) {
		return false, nil
	}
	if err != nil {
		return false, errors.New("could not read the reminder queue")
	}
	name = strings.Join(strings.Fields(name), " ")
	stop := a.origin + "/reminders/stop/" + token
	text := fmt.Sprintf(`You asked us to remind you about your wedding invitation.

The invitation for %s is saved as you left it. Carry on here:
%s/#workspace/%s/digital-invitation

Sign in with this Google account to open it. Unfinished invitations are kept until %s.

This is the only reminder we'll send about this invitation. If you've asked for one about another invitation and no longer want it:
%s

Shaadi Planner Pro
%s/contact
`, name, a.origin, wedding, removed, stop, a.origin)
	retry, err := send(ctx, address, "Your invitation for "+name+" is saved", text, stop)
	if err == nil {
		_ = a.store.countFunnelStep(ctx, "reminder_sent", "")
		return true, nil
	}
	if retry {
		if _, failed := a.store.db.ExecContext(ctx, `UPDATE invitation_reminders SET sent_at=NULL,stop_hash=NULL,next_try_at=now()+interval '1 hour'
			WHERE wedding_id=$1 AND account_id=$2`, wedding, account); failed != nil {
			return true, errors.New("could not queue a reminder again")
		}
	}
	return true, err
}

var reminderToken = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

var stopRemindersPage = template.Must(template.New("stop").Parse(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Invitation reminders</title>
<style>body{font:1rem/1.5 system-ui,sans-serif;color:#24302a;background:#faf4ee;margin:0;padding:2rem 1rem}main{max-width:32rem;margin:auto}
button{min-height:2.75rem;padding:.5rem 1rem;border:0;border-radius:.6rem;background:#762747;color:#fff;font:inherit;font-weight:650}a{color:#762747}</style></head>
<body><main><h1>Invitation reminders</h1>{{if .}}<p>Reminders are off. We won’t email you about an unfinished invitation unless you ask again in the studio.</p>
{{else}}<p>Stop reminder emails about your unfinished invitations? Your invitations stay saved.</p><form method="post"><button>Stop reminders</button></form>{{end}}
<p><a href="/">Shaadi Planner Pro</a></p></main></body></html>`))

// stopReminders answers the link in the email. Opening it only asks, because
// mail scanners open links too; the button, or the mail app's own
// unsubscribe, posts. The answer is the same whether the link is known or not.
func (a *workspaceHTTP) stopReminders(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex")
	// The form's request must name its origin, which no-referrer would hide.
	w.Header().Set("Referrer-Policy", "same-origin")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
	token := r.PathValue("token")
	if !reminderToken.MatchString(token) {
		http.NotFound(w, r)
		return
	}
	if r.Method == http.MethodPost {
		if _, err := a.store.db.ExecContext(r.Context(), `DELETE FROM invitation_reminders WHERE sent_at IS NULL
			AND account_id=(SELECT account_id FROM invitation_reminders WHERE stop_hash=$1)`, inviteHash(token)); err != nil {
			http.Error(w, "Reminders can't be changed right now. Try again in a minute.", http.StatusServiceUnavailable)
			return
		}
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_ = stopRemindersPage.Execute(w, r.Method == http.MethodPost)
}
