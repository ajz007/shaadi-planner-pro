package workspace

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Invitations and reminders go out from the business's own WhatsApp number
// through Meta's Cloud API, and a guest answers by tapping a button. It is off
// unless SHAADI_WHATSAPP_RSVP=1; see WHATSAPP-RSVP.md for the settings and the
// message templates Meta has to approve first.

const (
	whatsappGraph = "https://graph.facebook.com"
	// Guests aren't messaged at night, in the wedding's own time zone.
	whatsappFirstHour, whatsappLastHour = 9, 20
	maxWhatsAppAttempts                 = 5
	maxWhatsAppReminders                = 2
)

type whatsappRSVP struct {
	graph, version, phoneID, token string
	appSecret, verifyToken         string
	invite, reminder, language     string
	// senders are the Google emails that may send. The business pays for every
	// message and answers for the number, so nobody can until they are named.
	senders map[string]bool
	// dailyLimit is how many different people Meta lets the number message
	// first in 24 hours.
	dailyLimit int
	client     *http.Client
	// anyHour is for tests, which can't wait for the morning.
	anyHour bool
	// pausedUntil is used by the one goroutine that sends.
	pausedUntil time.Time
}

var (
	whatsappID       = regexp.MustCompile(`^[0-9]{5,30}$`)
	whatsappVersion  = regexp.MustCompile(`^v[0-9]{2}\.0$`)
	whatsappTemplate = regexp.MustCompile(`^[a-z0-9_]{1,512}$`)
	whatsappLanguage = regexp.MustCompile(`^[a-z]{2,3}(_[A-Z]{2})?$`)
)

func configureWhatsApp(setting func(string) string) (*whatsappRSVP, error) {
	value := func(name, fallback string) string {
		if value := strings.TrimSpace(setting("SHAADI_WHATSAPP_" + name)); value != "" {
			return value
		}
		return fallback
	}
	w := &whatsappRSVP{
		graph: whatsappGraph, version: value("API_VERSION", "v26.0"), phoneID: value("PHONE_NUMBER_ID", ""),
		token: value("ACCESS_TOKEN", ""), appSecret: value("APP_SECRET", ""), verifyToken: value("VERIFY_TOKEN", ""),
		invite: value("INVITE_TEMPLATE", "wedding_rsvp_invite"), reminder: value("REMINDER_TEMPLATE", "wedding_rsvp_reminder"),
		language: value("TEMPLATE_LANGUAGE", "en"), senders: map[string]bool{},
		// Redirects would carry the access token to another address.
		client: &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}
	limit, err := strconv.Atoi(value("DAILY_LIMIT", "250"))
	w.dailyLimit = limit
	switch {
	case !whatsappID.MatchString(w.phoneID):
		return nil, errors.New("set SHAADI_WHATSAPP_PHONE_NUMBER_ID to the number's ID from Meta, not the phone number")
	case w.token == "":
		return nil, errors.New("set SHAADI_WHATSAPP_ACCESS_TOKEN")
	case w.appSecret == "":
		return nil, errors.New("set SHAADI_WHATSAPP_APP_SECRET")
	case len(w.verifyToken) < 16:
		return nil, errors.New("set SHAADI_WHATSAPP_VERIFY_TOKEN to at least 16 characters")
	case !whatsappVersion.MatchString(w.version):
		return nil, errors.New("SHAADI_WHATSAPP_API_VERSION must look like v26.0")
	case !whatsappTemplate.MatchString(w.invite) || !whatsappTemplate.MatchString(w.reminder) || !whatsappLanguage.MatchString(w.language):
		return nil, errors.New("check the WhatsApp template names and language")
	case err != nil || limit < 1:
		return nil, errors.New("SHAADI_WHATSAPP_DAILY_LIMIT must be a number above zero")
	}
	for _, email := range strings.Split(value("SENDERS", ""), ",") {
		if email = professionalEmail(email); email != "" {
			w.senders[email] = true
		}
	}
	return w, nil
}

// StartWhatsApp turns on sending and the webhook. Call it before Register.
func (a *workspaceHTTP) StartWhatsApp(ctx context.Context) error {
	settings, err := configureWhatsApp(os.Getenv)
	if err != nil {
		return err
	}
	if len(settings.senders) == 0 && !a.localTest {
		log.Print("WhatsApp RSVPs are on, but nobody can send until SHAADI_WHATSAPP_SENDERS names their Google emails.")
	}
	a.whatsapp = settings
	go a.runWhatsApp(ctx)
	return nil
}

func (a *workspaceHTTP) runWhatsApp(ctx context.Context) {
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()
	var tidied time.Time
	for {
		if time.Since(tidied) > 10*time.Minute {
			tidied = time.Now()
			if err := a.tidyWhatsApp(ctx); err != nil && ctx.Err() == nil {
				log.Printf("WhatsApp upkeep: %T", err)
			}
		}
		for range 50 {
			worked, err := a.sendWhatsAppMessage(ctx)
			if err != nil && ctx.Err() == nil {
				log.Printf("WhatsApp messages: %v", err)
			}
			if !worked || err != nil {
				break
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// tidyWhatsApp queues the reminders that have come due, and settles messages
// whose sending was cut off. Those may have reached the guest, so they are
// never sent again by themselves.
func (a *workspaceHTTP) tidyWhatsApp(ctx context.Context) error {
	for _, query := range []string{
		`UPDATE whatsapp_messages SET status='unknown' WHERE status='sending' AND claimed_at<now()-interval '10 minutes'`,
		`DELETE FROM whatsapp_inbound WHERE received_at<now()-interval '30 days'`,
		// The first reminder goes three days after the invitation, the second four
		// days after that, and none from the wedding day on.
		`INSERT INTO whatsapp_messages (wedding_id,link_id,link_hash,phone,recipient,kind,sequence,consent_by,consent_at)
		SELECT m.wedding_id,m.link_id,m.link_hash,m.phone,m.recipient,'reminder',COALESCE(past.reminders,0)+1,m.consent_by,m.consent_at
		FROM whatsapp_messages m JOIN weddings w ON w.id=m.wedding_id JOIN wedding_rsvp_links l ON l.wedding_id=m.wedding_id AND l.id=m.link_id
		LEFT JOIN LATERAL (SELECT count(*) AS reminders,max(COALESCE(r.sent_at,r.created_at)) AS latest FROM whatsapp_messages r
			WHERE r.link_id=m.link_id AND r.link_hash=m.link_hash AND r.kind='reminder') past ON true
		WHERE m.kind='invite' AND m.remind AND m.status IN ('sent','delivered','read')
			AND COALESCE(past.reminders,0)<` + strconv.Itoa(maxWhatsAppReminders) + `
			AND COALESCE(past.latest+interval '4 days',m.sent_at+interval '3 days')<=now()
			AND w.wedding_date>(now() AT TIME ZONE w.time_zone)::date AND ` + whatsappStillWanted + `
		ON CONFLICT DO NOTHING`,
	} {
		if _, err := a.store.db.ExecContext(ctx, query); err != nil {
			return err
		}
	}
	return nil
}

// whatsappLinkOpen is true while the version of the link l that a message m was
// made for can still be answered.
const whatsappLinkOpen = `l.token_hash=m.link_hash AND l.revoked_at IS NULL AND l.expires_at>now()
	AND NOT EXISTS (SELECT 1 FROM family_wedding_access d WHERE d.wedding_id=l.wedding_id AND (d.revoked_at IS NOT NULL OR d.delete_at<=now()))
	AND EXISTS (SELECT 1 FROM weddings pw WHERE pw.id=l.wedding_id AND pw.plan='family')`

const whatsappAwaitingReply = `EXISTS (SELECT 1 FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
	WHERE i.wedding_id=l.wedding_id AND i.link_id=l.id AND i.status='pending' AND ` + rsvpFunctionVisible + `)`

// whatsappStillWanted is checked when a message is queued and again when it is sent.
const whatsappStillWanted = whatsappLinkOpen + ` AND ` + whatsappAwaitingReply + `
	AND NOT EXISTS (SELECT 1 FROM whatsapp_opt_outs o WHERE o.phone=m.phone)`

type whatsappMessage struct {
	id, wedding, link, phone, kind string
	name, label, date              string
	linkHash                       []byte
	attempts                       int
	wanted, open, late             bool
}

func (m whatsappMessage) startsChat() bool { return m.kind == "invite" || m.kind == "reminder" }

// sendWhatsAppMessage claims one due message, checks that it is still wanted and
// sends it. It reports whether there was one.
func (a *workspaceHTTP) sendWhatsAppMessage(ctx context.Context) (bool, error) {
	settings := a.whatsapp
	if time.Now().Before(settings.pausedUntil) {
		return false, nil
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var m whatsappMessage
	// An invitation shared by hand while this one waited isn't sent again.
	// Answers to a guest go first, at any hour, and don't count towards the limit.
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT m.id,COALESCE(m.wedding_id::text,''),COALESCE(m.link_id::text,''),m.link_hash,m.phone,m.kind,m.attempts,
			COALESCE(w.name,''),COALESCE(l.label,''),COALESCE(to_char(w.wedding_date,'FMDD FMMonth YYYY'),''),
			COALESCE((m.kind<>'invite' OR l.sent_at IS NULL) AND `+whatsappStillWanted+`,false),COALESCE(`+whatsappLinkOpen+`,false),
			m.created_at<now()-CASE WHEN m.kind IN ('invite','reminder') THEN interval '7 days' ELSE interval '20 hours' END
		FROM whatsapp_messages m LEFT JOIN weddings w ON w.id=m.wedding_id LEFT JOIN wedding_rsvp_links l ON l.wedding_id=m.wedding_id AND l.id=m.link_id
		WHERE m.status='queued' AND m.next_try_at<=now() AND (m.kind NOT IN ('invite','reminder') OR (
			($1 OR extract(hour FROM now() AT TIME ZONE w.time_zone) BETWEEN `+strconv.Itoa(whatsappFirstHour)+` AND `+strconv.Itoa(whatsappLastHour-1)+`)
			AND (SELECT count(DISTINCT s.phone) FROM whatsapp_messages s WHERE s.kind IN ('invite','reminder')
				AND COALESCE(s.sent_at,s.claimed_at)>now()-interval '24 hours')<$2))
		ORDER BY m.kind IN ('invite','reminder'),m.next_try_at,m.created_at LIMIT 1 FOR UPDATE OF m SKIP LOCKED`, settings.anyHour, settings.dailyLimit),
		&m.id, &m.wedding, &m.link, &m.linkHash, &m.phone, &m.kind, &m.attempts, &m.name, &m.label, &m.date, &m.wanted, &m.open, &m.late)
	if errors.Is(err, errWorkspaceNotFound) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	stop := ""
	onLink := false
	if m.link != "" {
		if onLink, err = phoneOnLink(ctx, tx, m.wedding, m.link, m.phone); err != nil {
			return false, err
		}
	}
	// A number that was corrected since is never sent the household's private link.
	m.open = m.open && onLink
	if m.startsChat() && !m.wanted {
		stop = "No longer needed"
	} else if m.startsChat() && !onLink {
		stop = "The number was changed or removed"
	}
	if m.late {
		stop = "It couldn’t be sent in time"
	}
	if stop != "" {
		if _, err := tx.ExecContext(ctx, "UPDATE whatsapp_messages SET status='cancelled',problem=$2 WHERE id=$1", m.id, stop); err != nil {
			return false, err
		}
		return true, tx.Commit()
	}
	payload, err := a.whatsappPayload(ctx, tx, m)
	if err != nil {
		return false, err
	}
	var claimed time.Time
	if err := tx.QueryRowContext(ctx, `UPDATE whatsapp_messages SET status='sending',attempts=attempts+1,claimed_at=now() WHERE id=$1 RETURNING claimed_at`, m.id).Scan(&claimed); err != nil {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	return true, a.finishWhatsApp(ctx, m, claimed, settings.send(ctx, payload))
}

// finishWhatsApp records what Meta said. A delivery update can arrive first, so
// only a message still marked as sending is changed.
func (a *workspaceHTTP) finishWhatsApp(ctx context.Context, m whatsappMessage, claimed time.Time, sent whatsappResult) error {
	switch {
	case sent.providerID != "":
		// The update may have come already and set everything but the ID.
		if _, err := a.store.db.ExecContext(ctx, `UPDATE whatsapp_messages SET provider_id=$2,sent_at=COALESCE(sent_at,now()),
			status=CASE WHEN status IN ('sending','unknown') THEN 'sent' ELSE status END WHERE id=$1`, m.id, sent.providerID); err != nil {
			return err
		}
		return markWhatsAppShared(ctx, a.store.db, m.id)
	case sent.pause:
		// Something is wrong with the account, not this guest: wait, and keep the message.
		a.whatsapp.pausedUntil = time.Now().Add(15 * time.Minute)
		_, err := a.store.db.ExecContext(ctx, `UPDATE whatsapp_messages SET status='queued',attempts=attempts-1,claimed_at=NULL,next_try_at=now()+interval '15 minutes'
			WHERE id=$1 AND status='sending' AND claimed_at=$2`, m.id, claimed)
		return errors.Join(err, fmt.Errorf("paused for 15 minutes: Meta error %d", sent.code))
	case sent.retry && m.attempts+1 < maxWhatsAppAttempts:
		_, err := a.store.db.ExecContext(ctx, `UPDATE whatsapp_messages SET status='queued',claimed_at=NULL,next_try_at=now()+attempts*interval '1 minute'
			WHERE id=$1 AND status='sending' AND claimed_at=$2`, m.id, claimed)
		return err
	case sent.uncertain:
		_, err := a.store.db.ExecContext(ctx, `UPDATE whatsapp_messages SET status='unknown' WHERE id=$1 AND status='sending' AND claimed_at=$2`, m.id, claimed)
		return err
	}
	return failWhatsApp(ctx, a.store.db, m.id, sent.code)
}

type workspaceExecer interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}

// markWhatsAppShared shows the household as sent, with the message's own time.
func markWhatsAppShared(ctx context.Context, db workspaceExecer, id string) error {
	_, err := db.ExecContext(ctx, `UPDATE wedding_rsvp_links l SET sent_at=m.sent_at FROM whatsapp_messages m
		WHERE m.id=$1 AND m.kind='invite' AND l.wedding_id=m.wedding_id AND l.id=m.link_id AND l.token_hash=m.link_hash AND l.sent_at IS NULL
		AND m.status IN ('sent','delivered','read')`, id)
	return err
}

// failWhatsApp records that a message didn't reach the guest. The household goes
// back to not sent, so the organizer can still share the link by hand. A time
// an organizer or a reply set is kept.
func failWhatsApp(ctx context.Context, db workspaceExecer, id string, code int) error {
	if code == whatsappGuestStopped {
		if _, err := db.ExecContext(ctx, `INSERT INTO whatsapp_opt_outs (phone) SELECT phone FROM whatsapp_messages WHERE id=$1 ON CONFLICT DO NOTHING`, id); err != nil {
			return err
		}
	}
	if _, err := db.ExecContext(ctx, `UPDATE wedding_rsvp_links l SET sent_at=NULL FROM whatsapp_messages m
		WHERE m.id=$1 AND m.kind='invite' AND l.wedding_id=m.wedding_id AND l.id=m.link_id AND l.sent_at=m.sent_at
		AND NOT EXISTS (SELECT 1 FROM wedding_rsvp_invitations i WHERE i.wedding_id=l.wedding_id AND i.link_id=l.id AND i.reply_source='guest')`, id); err != nil {
		return err
	}
	_, err := db.ExecContext(ctx, "UPDATE whatsapp_messages SET status='failed',problem=$2 WHERE id=$1 AND status NOT IN ('delivered','read')", id, whatsappProblem(code))
	return err
}

// The guest told WhatsApp itself to stop this business's messages.
const whatsappGuestStopped = 131050

func whatsappProblem(code int) string {
	switch code {
	case 131049:
		return "WhatsApp held it back because this person has had many business messages lately"
	case 131026:
		return "This number can’t receive it: it may not be on WhatsApp"
	case whatsappGuestStopped:
		return "This person has stopped these messages"
	case 131030:
		return "Meta’s test number can only message numbers added in its settings"
	case 0:
		return "WhatsApp didn’t deliver it"
	}
	return "WhatsApp didn’t deliver it (Meta error " + strconv.Itoa(code) + ")"
}

type whatsappResult struct {
	providerID              string
	code                    int
	retry, pause, uncertain bool
}

func (s *whatsappRSVP) send(ctx context.Context, payload map[string]any) whatsappResult {
	body, err := json.Marshal(payload)
	if err != nil {
		return whatsappResult{}
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, s.graph+"/"+s.version+"/"+s.phoneID+"/messages", bytes.NewReader(body))
	if err != nil {
		return whatsappResult{}
	}
	request.Header.Set("Authorization", "Bearer "+s.token)
	request.Header.Set("Content-Type", "application/json")
	response, err := s.client.Do(request)
	if err != nil {
		// It may have arrived, and a second copy is worse than a late one.
		return whatsappResult{uncertain: true}
	}
	defer response.Body.Close()
	var answer struct {
		Messages []struct{ ID string }
		Error    struct{ Code int }
	}
	decoded := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&answer) == nil
	code := answer.Error.Code
	switch {
	case response.StatusCode < 300 && decoded && len(answer.Messages) == 1 && answer.Messages[0].ID != "":
		return whatsappResult{providerID: answer.Messages[0].ID}
	case response.StatusCode < 400 || (response.StatusCode >= 500 && code == 0):
		return whatsappResult{uncertain: true}
	}
	result := whatsappResult{code: code}
	switch code {
	// Sent too fast, for the number, the account or this one guest.
	case 4, 80007, 130429, 131056:
		result.retry = true
	// The token, permissions, payment, account or template needs the owner.
	case 0, 3, 10, 190, 200, 368, 131005, 131031, 131042, 131045, 132001, 132015, 132016, 133010:
		result.pause = true
	// Meta's side broke, and it can't say whether the message left.
	case 1, 2, 131000, 131016, 131057:
		result.uncertain = true
	}
	return result
}

// Meta refuses template values with line breaks, tabs or long runs of spaces.
func whatsappValue(value, fallback string) string {
	value = strings.Join(strings.Fields(value), " ")
	if utf8.RuneCountInString(value) > 120 {
		value = strings.TrimSpace(string([]rune(value)[:119])) + "…"
	}
	if value == "" {
		return fallback
	}
	return value
}

// whatsappPayload is what Meta is asked to send. The message's own ID comes back
// with every delivery update and button press.
func (a *workspaceHTTP) whatsappPayload(ctx context.Context, tx *sql.Tx, m whatsappMessage) (map[string]any, error) {
	payload := map[string]any{"messaging_product": "whatsapp", "recipient_type": "individual", "to": m.phone, "biz_opaque_callback_data": m.id}
	if m.startsChat() {
		name := a.whatsapp.invite
		if m.kind == "reminder" {
			name = a.whatsapp.reminder
		}
		components := []any{map[string]any{"type": "body", "parameters": []any{
			map[string]string{"type": "text", "text": whatsappValue(m.label, "guest")},
			map[string]string{"type": "text", "text": whatsappValue(m.name, "our wedding")},
			map[string]string{"type": "text", "text": m.date},
		}}}
		for index, answer := range []string{"yes", "no", "choose"} {
			components = append(components, map[string]any{"type": "button", "sub_type": "quick_reply", "index": strconv.Itoa(index),
				"parameters": []any{map[string]string{"type": "payload", "payload": "rsvp:" + answer + ":" + m.id}}})
		}
		payload["type"] = "template"
		payload["template"] = map[string]any{"name": name, "language": map[string]string{"code": a.whatsapp.language}, "components": components}
		return payload, nil
	}
	text, err := a.whatsappAnswer(ctx, tx, m)
	payload["type"], payload["text"] = "text", map[string]any{"body": text, "preview_url": false}
	return payload, err
}

// whatsappAnswer words an answer from what is saved now, so a guest who tapped
// twice, or whose family replied on the page, is told what we really have.
func (a *workspaceHTTP) whatsappAnswer(ctx context.Context, tx *sql.Tx, m whatsappMessage) (string, error) {
	switch m.kind {
	case "stopped":
		return "You won’t get any more wedding messages from this number. Send START if you change your mind.", nil
	case "started":
		return "Messages from this number are on again.", nil
	}
	wedding := whatsappValue(m.name, "the wedding")
	if m.kind == "ended" || !m.open {
		return "This invitation to " + wedding + " can’t be answered here any more. Please contact the family.", nil
	}
	// A further address for the link they have; only its hash is kept.
	token := newRSVPToken()
	if _, err := tx.ExecContext(ctx, `INSERT INTO wedding_rsvp_link_addresses (token_hash,wedding_id,link_id,link_hash) VALUES ($1,$2,$3,$4)`,
		inviteHash(token), m.wedding, m.link, m.linkHash); err != nil {
		return "", err
	}
	url := a.origin + "/rsvp#" + token
	switch m.kind {
	case "choose":
		return "Choose who is coming to each function for " + wedding + ", and add your arrival, pickup and stay:\n" + url, nil
	case "help":
		return "Nobody reads messages sent to this number. To reply for " + wedding + " or change your answer, open:\n" + url +
			"\n\nFor anything else, please contact the family. Send STOP to stop these messages.", nil
	}
	rows, err := tx.QueryContext(ctx, `SELECT f.name,count(*) FILTER (WHERE i.status='attending'),count(*) FILTER (WHERE i.status<>'attending')
		FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
		WHERE i.wedding_id=$1 AND i.link_id=$2 AND `+rsvpFunctionVisible+` GROUP BY f.id,f.name,f.starts_at ORDER BY f.starts_at,f.id`, m.wedding, m.link)
	if err != nil {
		return "", err
	}
	defer rows.Close()
	var coming []string
	mixed := false
	for rows.Next() {
		var function string
		var yes, no int
		if err := rows.Scan(&function, &yes, &no); err != nil {
			return "", err
		}
		if yes > 0 {
			coming = append(coming, whatsappValue(function, "a function"))
		}
		mixed = mixed || (yes > 0 && no > 0)
	}
	if err := rows.Err(); err != nil {
		return "", err
	}
	if len(coming) == 0 {
		return "Thank you for letting us know. We’ve noted that you can’t come to " + wedding + ". If your plans change:\n" + url, nil
	}
	if len(coming) > 10 {
		coming = append(coming[:10:10], strconv.Itoa(len(coming)-10)+" more")
	}
	who := "that you’re all coming to "
	if mixed {
		who = "who is coming to "
	}
	return "Thank you! We’ve noted " + who + strings.Join(coming, ", ") + ".\n\nTo change this for one person or function, and to add your arrival, pickup and stay:\n" + url, nil
}

// phoneOnLink reports whether a number still belongs to someone on the link. A
// corrected number must not leave a stranger able to answer.
func phoneOnLink(ctx context.Context, db workspaceRowsQueryer, wedding, link, phone string) (bool, error) {
	contacts, err := whatsappContacts(ctx, db, wedding, link)
	for _, contact := range contacts {
		if contact.phone == phone {
			return true, err
		}
	}
	return false, err
}

type whatsappContact struct{ link, name, phone string }

// whatsappContacts lists, for one link or all of a wedding's, the guests whose
// number WhatsApp can be given, in the order the planner lists them.
func whatsappContacts(ctx context.Context, db workspaceRowsQueryer, wedding, link string) ([]whatsappContact, error) {
	rows, err := db.QueryContext(ctx, `SELECT DISTINCT i.link_id,g.name,g.phone,g.id FROM wedding_rsvp_invitations i
		JOIN wedding_guests g ON g.wedding_id=i.wedding_id AND g.id=i.guest_id
		WHERE i.wedding_id=$1 AND ($2='' OR i.link_id::text=$2) AND g.phone<>'' ORDER BY g.name,g.id`, wedding, link)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var contacts []whatsappContact
	for rows.Next() {
		var contact whatsappContact
		var phone, guest string
		if err := rows.Scan(&contact.link, &contact.name, &phone, &guest); err != nil {
			return nil, err
		}
		if contact.phone = whatsappDigits(phone); contact.phone != "" {
			contacts = append(contacts, contact)
		}
	}
	return contacts, rows.Err()
}

var (
	notDigits     = regexp.MustCompile(`[^0-9]`)
	indianPrefix  = regexp.MustCompile(`^\s*(\+\s*91|0091)`)
	indianMobile  = regexp.MustCompile(`^[6-9][0-9]{9}$`)
	extraZero     = regexp.MustCompile(`^910([6-9][0-9]{9})$`)
	leadingIndian = regexp.MustCompile(`^(00)?91`)
)

// whatsappDigits is whatsappDigits in web/src/GuestSearch.ts, so a number means
// the same on the page and here. Empty when the country isn't clear, because a
// guess could send a private link to a stranger.
func whatsappDigits(phone string) string {
	value := strings.TrimSpace(strings.Replace(phone, "(0)", "", 1))
	digits := notDigits.ReplaceAllString(value, "")
	abroad := ""
	if strings.HasPrefix(value, "+") {
		abroad = digits
	} else if strings.HasPrefix(digits, "00") {
		abroad = digits[2:]
	}
	if abroad = extraZero.ReplaceAllString(abroad, "91$1"); abroad != "" {
		if len(abroad) < 8 || len(abroad) > 15 {
			return ""
		}
		return abroad
	}
	local := strings.TrimPrefix(digits, "0")
	if indianPrefix.MatchString(value) {
		local = leadingIndian.ReplaceAllString(digits, "")
	} else if len(digits) == 12 && strings.HasPrefix(digits, "91") {
		local = digits[2:]
	}
	if !indianMobile.MatchString(local) {
		return ""
	}
	return "91" + local
}
