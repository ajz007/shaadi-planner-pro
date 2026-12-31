package workspace

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ajz007/shaadi-planner-pro/internal/httpx"
)

// whatsappSender reports whether this organizer may send from the business number.
func (a *workspaceHTTP) whatsappSender(ctx context.Context, actor string) (bool, error) {
	if a.whatsapp == nil {
		return false, nil
	}
	if a.localTest {
		return true, nil
	}
	var email string
	err := a.store.db.QueryRowContext(ctx, "SELECT COALESCE(google_email,'') FROM workspace_accounts WHERE id=$1", actor).Scan(&email)
	return err == nil && a.whatsapp.senders[professionalEmail(email)], err
}

type whatsappStatus struct {
	LinkID string    `json:"linkId"`
	Kind   string    `json:"kind"`
	To     string    `json:"to"`
	Phone  string    `json:"phone"`
	Status string    `json:"status"`
	Issue  string    `json:"issue,omitempty"`
	At     time.Time `json:"at"`
	Remind bool      `json:"remind,omitempty"`
}

type whatsappRecipient struct {
	LinkID string `json:"linkId"`
	Label  string `json:"label"`
	To     string `json:"to"`
	Phone  string `json:"phone"`
	// Issue says why this household can't be messaged.
	Issue string `json:"issue,omitempty"`
}

// whatsappStatus lists who can be messaged now, and the latest message to each household.
func (a *workspaceHTTP) whatsappStatus(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	allowed, err := a.whatsappSender(ctx, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if !allowed {
		httpx.Reply(w, http.StatusOK, map[string]bool{"enabled": false})
		return
	}
	recipients, err := a.whatsappRecipients(ctx, wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	messages, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, m *whatsappStatus) error {
		return row.Scan(&m.LinkID, &m.Kind, &m.To, &m.Phone, &m.Status, &m.Issue, &m.At, &m.Remind)
	}, `SELECT DISTINCT ON (m.link_id) m.link_id,m.kind,m.recipient,m.phone,m.status,m.problem,COALESCE(m.sent_at,m.created_at),
			EXISTS (SELECT 1 FROM whatsapp_messages i WHERE i.link_id=m.link_id AND i.link_hash=m.link_hash AND i.kind='invite' AND i.remind
				AND i.status NOT IN ('failed','cancelled'))
		FROM whatsapp_messages m JOIN wedding_rsvp_links l ON l.wedding_id=m.wedding_id AND l.id=m.link_id AND l.token_hash=m.link_hash
		WHERE m.wedding_id=$1 AND m.kind IN ('invite','reminder') ORDER BY m.link_id,m.created_at DESC,m.id`, wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]any{"enabled": true, "recipients": recipients, "messages": messages})
}

// whatsappNew limits a link l, with m as the message being thought about, to a
// household that hasn't been sent its invitation in any way.
const whatsappNew = whatsappLinkOpen + ` AND ` + whatsappAwaitingReply + ` AND l.sent_at IS NULL
	AND NOT EXISTS (SELECT 1 FROM whatsapp_messages s WHERE s.link_id=l.id AND s.link_hash=l.token_hash AND s.kind='invite' AND s.status NOT IN ('failed','cancelled'))`

func (a *workspaceHTTP) whatsappRecipients(ctx context.Context, wedding string) ([]whatsappRecipient, error) {
	recipients, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, to *whatsappRecipient) error {
		return row.Scan(&to.LinkID, &to.Label)
	}, `SELECT l.id,l.label FROM wedding_rsvp_links l CROSS JOIN LATERAL (SELECT l.token_hash AS link_hash) m
		WHERE l.wedding_id=$1 AND `+whatsappNew+` ORDER BY l.label,l.id`, wedding)
	if err != nil || len(recipients) == 0 {
		return recipients, err
	}
	contacts, err := whatsappContacts(ctx, a.store.db, wedding, "")
	if err != nil {
		return nil, err
	}
	first := map[string]whatsappContact{}
	phones := make([]string, 0, len(contacts))
	for _, contact := range contacts {
		if _, ok := first[contact.link]; !ok {
			first[contact.link] = contact
			phones = append(phones, contact.phone)
		}
	}
	stopped := map[string]bool{}
	rows, err := queryWorkspace(ctx, a.store.db, func(row *sql.Rows, phone *string) error { return row.Scan(phone) },
		"SELECT phone FROM whatsapp_opt_outs WHERE phone=ANY($1::text[])", phones)
	if err != nil {
		return nil, err
	}
	for _, phone := range rows {
		stopped[phone] = true
	}
	for index := range recipients {
		to := &recipients[index]
		contact, ok := first[to.LinkID]
		to.To, to.Phone = contact.name, contact.phone
		if !ok {
			to.Issue = "No mobile number with a clear country code"
		} else if stopped[contact.phone] {
			to.Issue = "This person has stopped these messages"
		}
	}
	return recipients, nil
}

func (a *workspaceHTTP) sendWhatsAppInvites(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	ctx, wedding := r.Context(), r.PathValue("wedding")
	allowed, err := a.whatsappSender(ctx, actor)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	if !allowed {
		httpx.Fail(w, http.StatusForbidden, "Sending from our WhatsApp number isn’t on for your account.")
		return
	}
	var input struct {
		Links           []string
		Consent, Remind bool
	}
	if !httpx.ReadJSON(w, r, &input) {
		return
	}
	if !input.Consent {
		httpx.Fail(w, http.StatusUnprocessableEntity, "Confirm that these guests agreed to get wedding messages on WhatsApp.")
		return
	}
	if len(input.Links) == 0 || len(input.Links) > 1000 {
		workspaceFailure(w, errWorkspaceInput)
		return
	}
	chosen := make(map[string]bool, len(input.Links))
	for _, link := range input.Links {
		if !workspaceUUID.MatchString(link) {
			workspaceFailure(w, errWorkspaceInput)
			return
		}
		chosen[strings.ToLower(link)] = true
	}
	recipients, err := a.whatsappRecipients(ctx, wedding)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	defer tx.Rollback()
	queued := int64(0)
	for _, to := range recipients {
		if !chosen[to.LinkID] || to.Issue != "" {
			continue
		}
		result, err := tx.ExecContext(ctx, `INSERT INTO whatsapp_messages (wedding_id,link_id,link_hash,phone,recipient,kind,remind,consent_by,consent_at)
			SELECT l.wedding_id,l.id,l.token_hash,m.phone,$5,'invite',$6,$2,now()
			FROM wedding_rsvp_links l CROSS JOIN LATERAL (SELECT l.token_hash AS link_hash,$4::text AS phone) m
			WHERE l.wedding_id=$1 AND l.id=$3 AND `+planningOrganizer+` AND `+whatsappNew+` ON CONFLICT DO NOTHING`,
			wedding, actor, to.LinkID, to.Phone, to.To, input.Remind)
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		count, err := result.RowsAffected()
		if err != nil {
			workspaceFailure(w, err)
			return
		}
		queued += count
	}
	if err := tx.Commit(); err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusAccepted, map[string]int64{"queued": queued, "skipped": int64(len(chosen)) - queued})
}

// stopWhatsAppMessages cancels what hasn't gone out for a wedding, reminders too.
func (a *workspaceHTTP) stopWhatsAppMessages(w http.ResponseWriter, r *http.Request, actor string) {
	if !a.rsvpOrganizer(w, r, actor) {
		return
	}
	// Stopping is never refused, even once sending is off for this account.
	if !httpx.ReadJSON(w, r, &struct{}{}) {
		return
	}
	var cancelled int
	err := a.store.db.QueryRowContext(r.Context(), `WITH silenced AS (
			UPDATE whatsapp_messages SET remind=false WHERE wedding_id=$1 AND remind AND status<>'queued'
		), stopped AS (
			UPDATE whatsapp_messages SET status='cancelled',problem='Stopped by an organizer',remind=false
			WHERE wedding_id=$1 AND status='queued' AND kind IN ('invite','reminder') RETURNING 1)
		SELECT count(*) FROM stopped`, r.PathValue("wedding")).Scan(&cancelled)
	if err != nil {
		workspaceFailure(w, err)
		return
	}
	httpx.Reply(w, http.StatusOK, map[string]int{"cancelled": cancelled})
}

// verifyWhatsAppWebhook answers Meta's check when the webhook address is saved.
func (a *workspaceHTTP) verifyWhatsAppWebhook(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	if query.Get("hub.mode") != "subscribe" || subtle.ConstantTimeCompare([]byte(query.Get("hub.verify_token")), []byte(a.whatsapp.verifyToken)) != 1 {
		http.Error(w, "Forbidden", http.StatusForbidden)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = io.WriteString(w, query.Get("hub.challenge"))
}

type whatsappDelivery struct {
	Entry []struct {
		Changes []struct {
			Field string
			Value struct {
				Metadata struct {
					PhoneNumberID string `json:"phone_number_id"`
				}
				Messages []whatsappInbound
				Statuses []whatsappUpdate
			}
		}
	}
}

type whatsappInbound struct {
	ID, From, Timestamp, Type string
	Text                      struct{ Body string }
	Button                    struct{ Payload string }
	Interactive               struct {
		ButtonReply struct{ ID string } `json:"button_reply"`
	}
}

type whatsappUpdate struct {
	ID, Status, Timestamp string
	Message               string `json:"biz_opaque_callback_data"`
	Errors                []struct{ Code int }
}

// whatsappWebhook takes button presses, messages and delivery updates from Meta.
// Anything but success makes Meta deliver the whole batch again, so only a
// database fault is reported, and a repeat changes nothing.
func (a *workspaceHTTP) whatsappWebhook(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4<<20))
	signature, signed := strings.CutPrefix(r.Header.Get("X-Hub-Signature-256"), "sha256=")
	given, badHex := hex.DecodeString(signature)
	expected := hmac.New(sha256.New, []byte(a.whatsapp.appSecret))
	expected.Write(body)
	if err != nil || !signed || badHex != nil || !hmac.Equal(given, expected.Sum(nil)) {
		httpx.Fail(w, http.StatusForbidden, "Invalid webhook.")
		return
	}
	var delivery whatsappDelivery
	if json.Unmarshal(body, &delivery) != nil {
		log.Print("WhatsApp webhook: could not read a signed update")
		w.WriteHeader(http.StatusOK)
		return
	}
	for _, entry := range delivery.Entry {
		for _, change := range entry.Changes {
			// One Meta app can serve several numbers.
			if change.Field != "messages" || change.Value.Metadata.PhoneNumberID != a.whatsapp.phoneID {
				continue
			}
			for _, update := range change.Value.Statuses {
				err = errors.Join(err, a.saveWhatsAppUpdate(r.Context(), update))
			}
			for _, message := range change.Value.Messages {
				err = errors.Join(err, a.takeWhatsAppMessage(r.Context(), message))
			}
		}
	}
	if err != nil {
		log.Printf("WhatsApp webhook: %v", err)
		http.Error(w, "Try again.", http.StatusServiceUnavailable)
		return
	}
	w.WriteHeader(http.StatusOK)
}

// whatsappTime is when something happened by Meta's clock, never in the future.
func whatsappTime(value string) time.Time {
	now := time.Now()
	seconds, err := strconv.ParseInt(value, 10, 64)
	if at := time.Unix(seconds, 0); err == nil && at.Before(now) {
		return at
	}
	return now
}

func (a *workspaceHTTP) saveWhatsAppUpdate(ctx context.Context, update whatsappUpdate) error {
	var id string
	// Our own ID is known even if the answer to the send was lost.
	err := scanWorkspace(a.store.db.QueryRowContext(ctx, "SELECT id FROM whatsapp_messages WHERE provider_id=$1 OR id::text=$2 LIMIT 1",
		update.ID, strings.ToLower(update.Message)), &id)
	if errors.Is(err, errWorkspaceNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	var before string
	switch update.Status {
	case "failed":
		code := 0
		if len(update.Errors) > 0 {
			code = update.Errors[0].Code
		}
		return failWhatsApp(ctx, a.store.db, id, code)
	// Updates can arrive in any order, so a status only moves forward.
	case "sent":
		before = "{sending,unknown}"
	case "delivered":
		before = "{sending,unknown,sent}"
	case "read":
		before = "{sending,unknown,sent,delivered}"
	default:
		return nil
	}
	if _, err := a.store.db.ExecContext(ctx, `UPDATE whatsapp_messages SET status=$2,provider_id=COALESCE(provider_id,$3),sent_at=COALESCE(sent_at,$4)
		WHERE id=$1 AND status=ANY($5::text[])`, id, update.Status, update.ID, whatsappTime(update.Timestamp), before); err != nil {
		return err
	}
	return markWhatsAppShared(ctx, a.store.db, id)
}

var (
	whatsappPress = regexp.MustCompile(`^rsvp:(yes|no|choose):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$`)
	whatsappStop  = map[string]bool{"stop": true, "stop all": true, "stop messages": true, "unsubscribe": true, "opt out": true, "बंद": true, "बंद करो": true, "बंद करें": true}
	whatsappStart = map[string]bool{"start": true, "unstop": true, "शुरू": true}
	whatsappPhone = regexp.MustCompile(`^[0-9]{8,15}$`)
)

func (a *workspaceHTTP) takeWhatsAppMessage(ctx context.Context, message whatsappInbound) error {
	if message.ID == "" || !whatsappPhone.MatchString(message.From) {
		return nil
	}
	tx, err := a.store.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	first, err := tx.ExecContext(ctx, "INSERT INTO whatsapp_inbound (provider_id) VALUES ($1) ON CONFLICT DO NOTHING", message.ID)
	if err != nil {
		return err
	}
	if count, err := first.RowsAffected(); err != nil || count == 0 {
		return err
	}
	press := whatsappPress.FindStringSubmatch(message.Button.Payload)
	if press == nil {
		press = whatsappPress.FindStringSubmatch(message.Interactive.ButtonReply.ID)
	}
	words := strings.ToLower(strings.Trim(strings.Join(strings.Fields(message.Text.Body), " "), " .!।"))
	switch {
	case press != nil:
		err = pressWhatsApp(ctx, tx, message.From, press[1], press[2], whatsappTime(message.Timestamp))
	case message.Type == "text" && whatsappStop[words]:
		err = stopWhatsAppPhone(ctx, tx, message.From)
	case message.Type == "text" && whatsappStart[words]:
		_, err = tx.ExecContext(ctx, `WITH back AS (DELETE FROM whatsapp_opt_outs WHERE phone=$1 RETURNING phone)
			INSERT INTO whatsapp_messages (phone,kind) SELECT phone,'started' FROM back`, message.From)
	case message.Type == "reaction" || message.Type == "system" || message.Type == "unsupported":
	default:
		// Nobody reads this number, so say where to answer instead, once a day.
		_, err = tx.ExecContext(ctx, `INSERT INTO whatsapp_messages (wedding_id,link_id,link_hash,phone,kind)
			SELECT m.wedding_id,m.link_id,m.link_hash,m.phone,'help' FROM whatsapp_messages m
			WHERE m.phone=$1 AND m.kind IN ('invite','reminder') AND m.status IN ('unknown','sent','delivered','read')
			AND NOT EXISTS (SELECT 1 FROM whatsapp_messages h WHERE h.phone=$1 AND h.kind='help' AND h.created_at>now()-interval '24 hours')
			ORDER BY m.created_at DESC,m.id LIMIT 1`, message.From)
	}
	if err != nil {
		return err
	}
	return tx.Commit()
}

func stopWhatsAppPhone(ctx context.Context, tx *sql.Tx, phone string) error {
	if _, err := tx.ExecContext(ctx, `UPDATE whatsapp_messages SET status='cancelled',problem=$2
		WHERE phone=$1 AND status='queued' AND kind IN ('invite','reminder')`, phone, whatsappProblem(whatsappGuestStopped)); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `WITH stopped AS (INSERT INTO whatsapp_opt_outs (phone) VALUES ($1) ON CONFLICT DO NOTHING RETURNING phone)
		INSERT INTO whatsapp_messages (phone,kind) SELECT phone,'stopped' FROM stopped`, phone)
	return err
}

// pressWhatsApp saves a household's answer. Yes and no are for everyone and every
// function the link shows; choosing function by function happens on the page.
func pressWhatsApp(ctx context.Context, tx *sql.Tx, phone, answer, id string, at time.Time) error {
	var wedding, link string
	var hash []byte
	// The number must be the one we wrote to: a payload alone proves nothing.
	err := scanWorkspace(tx.QueryRowContext(ctx, `SELECT wedding_id,link_id,link_hash FROM whatsapp_messages
		WHERE id=$1 AND phone=$2 AND kind IN ('invite','reminder')`, id, phone), &wedding, &link, &hash)
	if errors.Is(err, errWorkspaceNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	reply := func(kind string) error {
		// Two quick taps get one answer, worded from what is saved when it goes.
		_, err := tx.ExecContext(ctx, `INSERT INTO whatsapp_messages (wedding_id,link_id,link_hash,phone,kind) SELECT $1,$2,$3,$4,$5
			WHERE NOT EXISTS (SELECT 1 FROM whatsapp_messages WHERE link_id=$2 AND phone=$4 AND kind=$5 AND status='queued')`, wedding, link, hash, phone, kind)
		return err
	}
	var open bool
	err = scanWorkspace(tx.QueryRowContext(ctx, `SELECT `+whatsappLinkOpen+` FROM wedding_rsvp_links l CROSS JOIN LATERAL (SELECT $3::bytea AS link_hash) m
		WHERE l.wedding_id=$1 AND l.id=$2 FOR UPDATE OF l`, wedding, link, hash), &open)
	if err != nil {
		return err
	}
	on, err := phoneOnLink(ctx, tx, wedding, link, phone)
	if err != nil {
		return err
	}
	if !open || !on {
		return reply("ended")
	}
	if answer == "choose" {
		return reply("choose")
	}
	ids, err := queryWorkspace(ctx, tx, func(row *sql.Rows, id *string) error { return row.Scan(id) },
		`SELECT i.id FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
		WHERE i.wedding_id=$1 AND i.link_id=$2 AND `+rsvpFunctionVisible, wedding, link)
	if err != nil {
		return err
	}
	if len(ids) == 0 {
		return reply("ended")
	}
	if err := lockRSVPGuests(ctx, tx, wedding, ids); err != nil {
		return err
	}
	status := "attending"
	if answer == "no" {
		status = "declined"
	}
	// A press delivered late must not undo a newer answer.
	if _, err := tx.ExecContext(ctx, `UPDATE wedding_rsvp_invitations SET status=$3,revision=revision+1,reply_source='guest',replied_at=$4
		WHERE wedding_id=$1 AND id=ANY($2::text[]::uuid[]) AND (replied_at IS NULL OR replied_at<=$4)`, wedding, ids, status, at); err != nil {
		return err
	}
	if err := applyRSVPReplies(ctx, tx, wedding, ids); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE wedding_rsvp_links SET sent_at=now() WHERE wedding_id=$1 AND id=$2 AND sent_at IS NULL", wedding, link); err != nil {
		return err
	}
	return reply("saved")
}
