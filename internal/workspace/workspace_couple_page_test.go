package workspace

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func sampleCouplePage() couplePage {
	return couplePage{Bride: couplePerson{Name: " Juhi ", City: "Pune", Look: "bun", Skin: 2, Facts: []coupleFact{
		{Label: "Job", Said: "Veterinary doctor", Truth: "Bitten by 41 patients"}, {Label: "Hobbies", Said: "Reading"}}},
		Groom: couplePerson{Name: "Parth", Look: "beard", Skin: 3}, BrideFirst: true}
}

func quizID(n int) string { return fmt.Sprintf("00000000-0000-4000-8000-%012d", n) }

func TestCouplePageContent(t *testing.T) {
	page := sampleCouplePage()
	if !page.clean() || page.Bride.Name != "Juhi" || len(page.Bride.Facts) != 1 || page.Groom.Facts == nil {
		t.Fatalf("clean page: %+v", page)
	}
	for name, change := range map[string]func(*couplePage){
		"long name":               func(p *couplePage) { p.Groom.Name = strings.Repeat("a", 31) },
		"unknown look":            func(p *couplePage) { p.Bride.Look = "robot" },
		"skin too low":            func(p *couplePage) { p.Bride.Skin = 0 },
		"skin too high":           func(p *couplePage) { p.Groom.Skin = 5 },
		"too many":                func(p *couplePage) { p.Bride.Facts = make([]coupleFact, maxCoupleFacts+1) },
		"long truth":              func(p *couplePage) { p.Bride.Facts[0].Truth = strings.Repeat("a", 161) },
		"control":                 func(p *couplePage) { p.Headline = "Two\x00families" },
		"long forfeit":            func(p *couplePage) { p.Forfeit = strings.Repeat("a", 121) },
		"quiz without a question": func(p *couplePage) { p.Quiz = []coupleQuestion{{ID: quizID(1), Options: []string{"a", "b"}}} },
		"quiz with one answer": func(p *couplePage) {
			p.Quiz = []coupleQuestion{{ID: quizID(1), Question: "Who?", Options: []string{"a"}}}
		},
		"quiz with a blank": func(p *couplePage) {
			p.Quiz = []coupleQuestion{{ID: quizID(1), Question: "Who?", Options: []string{"a", " "}}}
		},
		"quiz answer missing": func(p *couplePage) {
			p.Quiz = []coupleQuestion{{ID: quizID(1), Question: "Who?", Options: []string{"a", "b"}, Answer: 2}}
		},
		"quiz without an id": func(p *couplePage) { p.Quiz = []coupleQuestion{{Question: "Who?", Options: []string{"a", "b"}}} },
		"quiz with a double": func(p *couplePage) {
			q := coupleQuestion{ID: quizID(1), Question: "Who?", Options: []string{"a", "b"}}
			p.Quiz = []coupleQuestion{q, q}
		},
		"long quiz": func(p *couplePage) {
			for i := range maxCoupleQuestions + 1 {
				p.Quiz = append(p.Quiz, coupleQuestion{ID: quizID(i), Question: "Who?", Options: []string{"a", "b"}})
			}
		},
		"long wear line":          func(p *couplePage) { p.Wear = map[string]string{quizID(1): strings.Repeat("a", 121)} },
		"wear without a function": func(p *couplePage) { p.Wear = map[string]string{"sangeet": "Red"} },
		"line break":              func(p *couplePage) { p.Place = "Nashik\nIndia" },
	} {
		page := sampleCouplePage()
		change(&page)
		if page.clean() {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestCouplePage(t *testing.T) {
	connection := os.Getenv("SHAADI_TEST_DATABASE_URL")
	if connection == "" {
		t.Skip("set SHAADI_TEST_DATABASE_URL to a dedicated test database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	store, err := openWorkspace(ctx, connection)
	if err != nil {
		t.Fatal(err)
	}
	defer store.db.Close()
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := store.db.ExecContext(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	prefix := "couple-test:" + workspaceSecret() + ":"
	account := func(name string) string {
		t.Helper()
		var id string
		if err := store.db.QueryRowContext(ctx, `INSERT INTO workspace_accounts (identity_subject, display_name)
			VALUES ($1, $2) RETURNING id`, prefix+name, name).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	owner, stranger := account("owner"), account("stranger")
	wedding, err := store.createWedding(ctx, owner, "Couple page wedding", "2027-12-01", "Asia/Kolkata")
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM weddings WHERE id = $1", wedding); err != nil {
			t.Error(err)
		}
		if _, err := store.db.ExecContext(cleanup, "DELETE FROM workspace_accounts WHERE identity_subject LIKE $1", prefix+"%"); err != nil {
			t.Error(err)
		}
	}()
	var guest, function, link string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household)
		VALUES ($1, 'G1', 'Rajiv', '') RETURNING id`, wedding).Scan(&guest); err != nil {
		t.Fatal(err)
	}
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_functions (wedding_id, name, venue, starts_at)
		VALUES ($1, 'Wedding', '', '2027-12-01T19:00:00+05:30') RETURNING id`, wedding).Scan(&function); err != nil {
		t.Fatal(err)
	}
	token := newRSVPToken()
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_rsvp_links (wedding_id, label, token_hash, expires_at)
		VALUES ($1, 'Household', $2, now() + interval '1 day') RETURNING id`, wedding, inviteHash(token)).Scan(&link); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO wedding_rsvp_invitations (wedding_id, link_id, guest_id, function_id) VALUES ($1, $2, $3, $4)`, wedding, link, guest, function)

	const origin = "https://planner.example.test"
	app := &workspaceHTTP{store: store, origin: origin}
	send := func(method string, body any, from string, handle http.HandlerFunc, want int, into any) {
		t.Helper()
		payload, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(method, origin+"/", strings.NewReader(string(payload))).WithContext(ctx)
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Origin", from)
		r.SetPathValue("wedding", wedding)
		w := httptest.NewRecorder()
		handle(w, r)
		if w.Code != want {
			t.Fatalf("got %d, want %d: %s", w.Code, want, w.Body)
		}
		if into != nil {
			if err := json.Unmarshal(w.Body.Bytes(), into); err != nil {
				t.Fatal(err)
			}
		}
	}
	as := func(actor string, next workspaceRequest) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) { next(w, r, actor) }
	}
	save := func(actor string, page couplePage, enabled bool, revision, want int) {
		t.Helper()
		send("POST", map[string]any{"page": page, "enabled": enabled, "revision": revision}, origin, as(actor, app.saveCouplePage), want, nil)
	}
	type guestView struct {
		Date       string     `json:"date"`
		Page       couplePage `json:"page"`
		CouplePage bool       `json:"couplePage"`
	}
	open := func(token string, want int) (view guestView) {
		t.Helper()
		send("POST", map[string]string{"token": token}, origin, app.guestCouplePage, want, &view)
		return view
	}
	linked := func() bool {
		t.Helper()
		var view guestView
		send("POST", map[string]string{"token": token}, origin, app.guestRSVP, 200, &view)
		return view.CouplePage
	}

	// Nothing is shown before it is written, or while it is off.
	open(token, 404)
	if linked() {
		t.Fatal("the RSVP page led to a couple page that doesn't exist")
	}
	save(stranger, sampleCouplePage(), true, 0, 404)
	save(owner, sampleCouplePage(), false, 0, 200)
	save(owner, sampleCouplePage(), true, 0, 409)
	open(token, 404)
	if linked() {
		t.Fatal("a page that is off was offered to guests")
	}
	nameless := sampleCouplePage()
	nameless.Groom.Name = " "
	save(owner, nameless, true, 1, 422)
	save(owner, nameless, false, 1, 200)
	save(owner, sampleCouplePage(), true, 1, 409)
	save(owner, sampleCouplePage(), true, 2, 200)

	view := open(token, 200)
	if view.Date != "2027-12-01" || view.Page.Bride.Name != "Juhi" || len(view.Page.Bride.Facts) != 1 || !view.Page.BrideFirst || !linked() {
		t.Fatalf("guest page: %+v", view)
	}
	var settings struct {
		Page     *couplePage
		Enabled  bool
		Revision int
		Score    coupleScore
		Share    coupleShare
	}
	send("GET", nil, "", as(owner, app.couplePageSettings), 200, &settings)
	if settings.Page == nil || !settings.Enabled || settings.Revision != 3 {
		t.Fatalf("settings: %+v", settings)
	}
	send("GET", nil, "", as(stranger, app.couplePageSettings), 404, nil)
	send("POST", map[string]string{"token": token}, "https://elsewhere.example", app.guestCouplePage, 403, nil)
	open(newRSVPToken(), 404)
	open("short", 404)

	// The contest is off until the couple turns it on.
	join := func(token, side string, want int) (contest coupleContest) {
		t.Helper()
		send("POST", map[string]string{"token": token, "side": side}, origin, app.guestCoupleSide, want, &contest)
		return contest
	}
	contestOf := func(token string) *coupleContest {
		t.Helper()
		var view struct{ Contest *coupleContest }
		send("POST", map[string]string{"token": token}, origin, app.guestCouplePage, 200, &view)
		return view.Contest
	}
	join(token, "bride", 404)
	if contestOf(token) != nil {
		t.Fatal("a contest that is off was shown")
	}
	contested := sampleCouplePage()
	contested.Contest, contested.Forfeit = true, "sings first"
	save(owner, contested, true, 3, 200)
	exec("UPDATE wedding_guests SET side='Groom' WHERE wedding_id=$1", wedding)
	if got := contestOf(token); got == nil || got.Side != "" || got.Suggested != "groom" || got.Replied {
		t.Fatalf("contest before joining: %+v", got)
	}
	exec("UPDATE wedding_guests SET side='Both' WHERE wedding_id=$1", wedding)
	if got := contestOf(token); got.Suggested != "" {
		t.Fatalf("suggested %q for a family on both sides", got.Suggested)
	}
	join(token, "both", 422)
	join(newRSVPToken(), "bride", 404)
	send("POST", map[string]string{"token": token, "side": "bride"}, "https://elsewhere.example", app.guestCoupleSide, 403, nil)
	join(token, "bride", 200)
	// Joining twice counts once, and a household that moves takes its points along.
	if got := join(token, "bride", 200); got.Side != "bride" || got.Bride != (coupleTeam{1, 10}) || got.Groom != (coupleTeam{}) {
		t.Fatalf("after joining: %+v", got)
	}
	if got := join(token, "groom", 200); got.Side != "groom" || got.Groom != (coupleTeam{1, 10}) || got.Bride != (coupleTeam{}) {
		t.Fatalf("after moving: %+v", got)
	}
	// Any answer earns the points, and the score is the average for each household.
	exec("UPDATE wedding_rsvp_invitations SET status='declined' WHERE wedding_id=$1", wedding)
	if got := contestOf(token); !got.Replied || got.Groom != (coupleTeam{1, 30}) {
		t.Fatalf("after declining: %+v", got)
	}
	var second, secondLink string
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_guests (wedding_id, workbook_id, name, household)
		VALUES ($1, 'G2', 'Meena', '') RETURNING id`, wedding).Scan(&second); err != nil {
		t.Fatal(err)
	}
	secondToken := newRSVPToken()
	if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_rsvp_links (wedding_id, label, token_hash, expires_at)
		VALUES ($1, 'Second', $2, now() + interval '1 day') RETURNING id`, wedding, inviteHash(secondToken)).Scan(&secondLink); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO wedding_rsvp_invitations (wedding_id, link_id, guest_id, function_id) VALUES ($1, $2, $3, $4)`, wedding, secondLink, second, function)
	if got := join(secondToken, "groom", 200); got.Groom != (coupleTeam{2, 20}) {
		t.Fatalf("average of two households: %+v", got)
	}
	send("GET", nil, "", as(owner, app.couplePageSettings), 200, &settings)
	if settings.Score.Groom != (coupleTeam{2, 20}) || settings.Page.Forfeit != "sings first" {
		t.Fatalf("settings with a score: %+v", settings)
	}
	// A household whose link was taken away no longer counts.
	exec("UPDATE wedding_rsvp_links SET revoked_at=now() WHERE id=$1", secondLink)
	if got := contestOf(token); got.Groom != (coupleTeam{1, 30}) {
		t.Fatalf("after revoking a link: %+v", got)
	}
	exec("UPDATE weddings SET wedding_date=current_date-2 WHERE id=$1", wedding)
	join(token, "bride", 404)
	exec("UPDATE weddings SET wedding_date='2027-12-01' WHERE id=$1", wedding)

	// Wishes: off until the couple turns them on.
	type wall struct {
		Wishes  []coupleWish
		Contest *coupleContest
	}
	write := func(token, name, message string, want int) (view wall) {
		t.Helper()
		send("POST", map[string]string{"token": token, "name": name, "message": message}, origin, app.guestCoupleWish, want, &view)
		return view
	}
	react := func(token, id, emoji string, on bool, want int) (view wall) {
		t.Helper()
		send("POST", map[string]any{"token": token, "id": id, "emoji": emoji, "on": on}, origin, app.guestCoupleReaction, want, &view)
		return view
	}
	remove := func(token, id string) (view wall) {
		t.Helper()
		send("POST", map[string]string{"token": token, "id": id}, origin, app.guestRemoveCoupleWish, 200, &view)
		return view
	}
	moderate := func(actor, id, status string, want int) {
		t.Helper()
		send("POST", map[string]string{"status": status}, origin, func(w http.ResponseWriter, r *http.Request) {
			r.SetPathValue("id", id)
			app.moderateCouple("wedding_couple_wishes")(w, r, actor)
		}, want, nil)
	}
	wishesOf := func(token string) []coupleWish {
		t.Helper()
		var view wall
		send("POST", map[string]string{"token": token}, origin, app.guestCouplePage, 200, &view)
		return view.Wishes
	}
	exec("UPDATE wedding_rsvp_links SET revoked_at=NULL WHERE wedding_id=$1", wedding)
	write(token, "Rajiv", "Hello", 404)
	contested.Wishes = true
	save(owner, contested, true, 4, 200)
	write(token, " ", "Hello", 422)
	write(token, "Rajiv", "", 422)
	write(token, "Rajiv", strings.Repeat("a", 301), 422)
	write(newRSVPToken(), "Rajiv", "Hello", 404)
	send("POST", map[string]string{"token": token, "name": "Rajiv", "message": "Hello"}, "https://elsewhere.example", app.guestCoupleWish, 403, nil)

	// The first wish earns points once.
	posted := write(token, "Rajiv", "<b>Eat</b> well\n\n\n\nand dance", 200)
	if len(posted.Wishes) != 1 || !posted.Wishes[0].Mine || posted.Wishes[0].Message != "<b>Eat</b> well\n\nand dance" || !posted.Contest.Wished || posted.Contest.Groom != (coupleTeam{2, 28}) {
		t.Fatalf("after a wish: %+v %+v", posted.Wishes, posted.Contest)
	}
	if again := write(token, "Asha", "One more", 200); again.Contest.Groom != (coupleTeam{2, 28}) || again.Wishes[0].Name != "Asha" {
		t.Fatalf("after a second wish: %+v", again)
	}
	first := posted.Wishes[0].ID

	// One reaction of each kind per household, which can take it back.
	react(secondToken, first, "👍", true, 422)
	react(secondToken, first, "🔥", true, 200)
	react(token, first, "🔥", true, 200)
	seen := react(secondToken, first, "🔥", true, 200).Wishes[1]
	if seen.Mine || string(seen.Reactions) != `{"🔥":2}` || string(seen.Reacted) != `["🔥"]` {
		t.Fatalf("reactions: %+v %s %s", seen, seen.Reactions, seen.Reacted)
	}
	if seen = react(secondToken, first, "🔥", false, 200).Wishes[1]; string(seen.Reactions) != `{"🔥":1}` || string(seen.Reacted) != "[]" {
		t.Fatalf("reaction taken back: %s %s", seen.Reactions, seen.Reacted)
	}

	// Only the household that wrote a wish can remove it, and only organizers can hide it.
	if left := remove(secondToken, first); len(left.Wishes) != 2 {
		t.Fatal("another household removed a wish")
	}
	moderate(stranger, first, "hidden", 404)
	moderate(owner, first, "waiting", 422)
	moderate(owner, first, "hidden", 204)
	if left := remove(token, first); len(left.Wishes) != 1 {
		t.Fatalf("a hidden wish is on the wall: %+v", left.Wishes)
	}
	var list []organizerWish
	send("GET", nil, "", as(owner, app.coupleWishes), 200, &list)
	if len(list) != 2 || list[1].Status != "hidden" || list[1].Household != "Household" {
		t.Fatalf("the organizers' list: %+v", list)
	}
	send("GET", nil, "", as(stranger, app.coupleWishes), 404, nil)
	moderate(owner, first, "shown", 204)

	// With checking on, a wish waits, seen only by its own household.
	contested.CheckWishes = true
	save(owner, contested, true, 5, 200)
	waiting := write(secondToken, "Meena", "Shy hello", 200)
	if len(waiting.Wishes) != 3 || !waiting.Wishes[0].Waiting || len(wishesOf(token)) != 2 {
		t.Fatalf("a wish to check: %+v", waiting.Wishes)
	}
	shy := waiting.Wishes[0].ID
	react(token, shy, "👏", true, 200)
	moderate(owner, shy, "shown", 204)
	if now := wishesOf(token); len(now) != 3 || now[0].Waiting || string(now[0].Reactions) != "{}" {
		t.Fatalf("after showing it: %+v", now)
	}
	if left := remove(secondToken, shy); len(left.Wishes) != 2 || left.Contest.Wished {
		t.Fatalf("after removing it: %+v", left)
	}

	// A household can write only so many.
	for range maxCoupleWishes - 2 {
		write(token, "Rajiv", "Again", 200)
	}
	write(token, "Rajiv", "Too many", 409)
	write(secondToken, "Meena", "Still room for us", 200)

	// The RSVP page asks for a wish only while wishes are on and the household has none, hidden or not.
	asked := func(link string) *coupleWishAsk {
		t.Helper()
		shown, ask, err := coupleOnRSVP(ctx, store.db, wedding, link)
		if err != nil || !shown {
			t.Fatalf("the couple page on the RSVP page: %v %v", shown, err)
		}
		return ask
	}
	if ask := asked(link); ask != nil {
		t.Fatalf("asked again: %+v", ask)
	}
	exec("DELETE FROM wedding_couple_wishes WHERE wedding_id=$1 AND link_id<>$2", wedding, link)
	if ask := asked(secondLink); ask == nil || *ask != (coupleWishAsk{Bride: "Juhi", Groom: "Parth", BrideFirst: true, CheckWishes: true}) {
		t.Fatalf("asked for a wish: %+v", ask)
	}
	var rsvp struct {
		CoupleWish *coupleWishAsk
		CouplePage bool
	}
	send("POST", map[string]string{"token": secondToken}, origin, app.guestRSVP, 200, &rsvp)
	if !rsvp.CouplePage || rsvp.CoupleWish == nil {
		t.Fatalf("the RSVP page: %+v", rsvp)
	}
	write(secondToken, "Meena", "Hidden soon", 200)
	exec("UPDATE wedding_couple_wishes SET status='hidden' WHERE wedding_id=$1 AND link_id=$2", wedding, secondLink)
	if ask := asked(secondLink); ask != nil {
		t.Fatalf("asked again after a hidden wish: %+v", ask)
	}

	// The public link: nothing until an organizer makes it, and never the wishes.
	app.indexFile = writeTestIndex(t)
	share := func(actor string, body map[string]bool, want int) (share coupleShare) {
		t.Helper()
		send("POST", body, origin, as(actor, app.saveCoupleShare), want, &share)
		return share
	}
	public := func(url string, want int) (string, string) {
		t.Helper()
		var bodies []string
		for _, handle := range []http.HandlerFunc{app.publicCouplePage, app.coupleSharePage} {
			r := httptest.NewRequest("GET", url, nil).WithContext(ctx)
			r.SetPathValue("slug", strings.TrimPrefix(url, origin+"/c/"))
			w := httptest.NewRecorder()
			handle(w, r)
			if w.Code != want || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("%s: got %d, want %d: %s", url, w.Code, want, w.Body)
			}
			bodies = append(bodies, w.Body.String())
		}
		return bodies[0], bodies[1]
	}
	send("GET", nil, "", as(owner, app.couplePageSettings), 200, &settings)
	if settings.Share != (coupleShare{}) {
		t.Fatalf("a link nobody made: %+v", settings.Share)
	}
	share(stranger, map[string]bool{"enabled": true}, 404)
	link1 := share(owner, map[string]bool{"enabled": true}, 200)
	if !link1.Enabled || !strings.HasPrefix(link1.URL, origin+"/c/juhi-parth-") {
		t.Fatalf("public link: %+v", link1)
	}
	data, head := public(link1.URL, 200)
	if !strings.Contains(data, `"score":{"bride"`) || !strings.Contains(data, "Bitten by 41 patients") {
		t.Fatalf("public page: %s", data)
	}
	for _, private := range []string{"Again", "Asha", "Rajiv", "Household", link, token} {
		if strings.Contains(data, private) || strings.Contains(head, private) {
			t.Fatalf("the public link shows %q: %s", private, data)
		}
	}
	if !strings.Contains(head, "<title>Juhi weds Parth</title>") || !strings.Contains(head, "/share-cards/couple.jpg") || !strings.Contains(head, "noindex") {
		t.Fatalf("link preview: %s", head)
	}
	// Turning it off and on keeps the address; a new one ends the old.
	share(owner, map[string]bool{"enabled": false}, 200)
	public(link1.URL, 404)
	if again := share(owner, map[string]bool{"enabled": true}, 200); again != link1 {
		t.Fatalf("turned on again: %+v, want %+v", again, link1)
	}
	link2 := share(owner, map[string]bool{"enabled": true, "renew": true}, 200)
	public(link1.URL, 404)
	public(link2.URL, 200)
	open(token, 200)
	// The public invitation leads to it for as long as it works.
	leads := func(want string) {
		t.Helper()
		if path, err := sharedCouplePath(ctx, store.db, wedding); err != nil || path != want {
			t.Fatalf("from the invitation: %q %v, want %q", path, err, want)
		}
	}
	path2 := strings.TrimPrefix(link2.URL, origin)
	leads(path2)
	// It needs the page to be on, and the wedding's access.
	save(owner, contested, false, 6, 200)
	public(link2.URL, 404)
	leads("")
	// With the contest off, what the losing side does isn't in the data, nor is the checking setting.
	quiet := contested
	quiet.Contest, quiet.Forfeit = false, "washes the truck"
	save(owner, quiet, true, 7, 200)
	if data, _ := public(link2.URL, 200); strings.Contains(data, "washes") || strings.Contains(data, `"checkWishes":true`) {
		t.Fatalf("the public link has private settings: %s", data)
	}
	share(owner, map[string]bool{"enabled": false}, 200)
	leads("")
	share(owner, map[string]bool{"enabled": true}, 200)
	leads(path2)
	exec("UPDATE weddings SET plan='invitation' WHERE id=$1", wedding)
	public(link2.URL, 404)
	leads("")
	exec("UPDATE weddings SET plan='family' WHERE id=$1", wedding)
	public(origin+"/c/NOT_A_LINK", 404)

	save(owner, contested, true, 8, 200)
	// The quiz: one answer for each household, with the right one kept back until then.
	type quizView struct {
		Quiz    []guestQuestion
		Contest *coupleContest
		Page    struct{ Quiz []coupleQuestion }
	}
	quizOf := func(token string) (view quizView) {
		t.Helper()
		send("POST", map[string]string{"token": token}, origin, app.guestCouplePage, 200, &view)
		return view
	}
	answer := func(token, id string, choice, want int) (view quizView) {
		t.Helper()
		send("POST", map[string]any{"token": token, "id": id, "choice": choice}, origin, app.guestCoupleAnswer, want, &view)
		return view
	}
	if quizOf(token).Quiz != nil {
		t.Fatal("a quiz without questions was shown")
	}
	before := contestOf(token).Groom.Points
	contested.Quiz = []coupleQuestion{{ID: quizID(1), Question: "Who said it first?", Options: []string{"Juhi", "Parth"}, Answer: 1, Note: "At a petrol pump"},
		{ID: quizID(2), Question: "Who will cry first?", Options: []string{"Juhi", "Parth", "Papa"}, Answer: -1}}
	save(owner, contested, true, 9, 200)
	if quiz := quizOf(token); len(quiz.Quiz) != 2 || quiz.Page.Quiz != nil || quiz.Quiz[0].Answer != nil || quiz.Quiz[0].Note != "" || quiz.Quiz[0].Families != nil {
		t.Fatalf("the quiz gives its answers away: %+v", quiz)
	}
	// Visitors from the public link get neither the questions nor the answers.
	if data, _ := public(link2.URL, 200); strings.Contains(data, "quiz") || strings.Contains(data, "said it first") || strings.Contains(data, "petrol pump") {
		t.Fatalf("the public link has the quiz: %s", data)
	}
	answer(token, quizID(3), 0, 404)
	answer(token, quizID(1), 2, 422)
	answer(token, quizID(1), -1, 422)
	answer(newRSVPToken(), quizID(1), 0, 404)
	send("POST", map[string]string{"token": token, "id": quizID(1)}, origin, app.guestCoupleAnswer, 422, nil)
	// Wrong answers earn as much, and the first answer stands.
	answer(token, quizID(1), 0, 200)
	quiz := answer(token, quizID(1), 1, 200)
	if q := quiz.Quiz[0]; q.Choice == nil || *q.Choice != 0 || *q.Answer != 1 || q.Note != "At a petrol pump" || q.Families[0] != 1 || q.Families[1] != 0 {
		t.Fatalf("after answering: %+v", q)
	}
	if quiz.Quiz[1].Answer != nil || quiz.Contest.Answered != 1 {
		t.Fatalf("the other question: %+v %+v", quiz.Quiz[1], quiz.Contest)
	}
	quiz = answer(secondToken, quizID(1), 1, 200)
	if q := quiz.Quiz[0]; *q.Choice != 1 || q.Families[0] != 1 || quiz.Contest.Groom.Points != before+5 {
		t.Fatalf("a second household: %+v %+v, before %d", q, quiz.Contest, before)
	}
	// What comes after the wedding day doesn't change the final score.
	exec("UPDATE wedding_couple_answers SET created_at='2027-12-02T00:00:00+05:30' WHERE wedding_id=$1", wedding)
	if got := contestOf(token); got.Answered != 0 || got.Groom.Points != before {
		t.Fatalf("answers after the wedding: %+v", got)
	}
	exec("UPDATE wedding_couple_answers SET created_at='2027-12-01T23:59:00+05:30' WHERE wedding_id=$1", wedding)
	if got := contestOf(token); got.Answered != 1 {
		t.Fatalf("answers on the wedding day: %+v", got)
	}
	// Nor does a first reply to the invitation, but changing an earlier one late keeps its points.
	for _, reply := range []struct {
		at       string
		revision int
		want     bool
	}{{"2027-12-01T23:59:00+05:30", 2, true}, {"2027-12-02T00:00:00+05:30", 2, false}, {"2027-12-02T00:00:00+05:30", 3, true}} {
		exec("UPDATE wedding_rsvp_invitations SET replied_at=$2,revision=$3 WHERE wedding_id=$1 AND status<>'pending'", wedding, reply.at, reply.revision)
		if got := contestOf(token); got.Replied != reply.want {
			t.Fatalf("a reply at %s, revision %d: %+v", reply.at, reply.revision, got)
		}
	}
	exec("UPDATE wedding_rsvp_invitations SET replied_at=NULL WHERE wedding_id=$1", wedding)
	// Finding the shoes earns its points once, while the game is on.
	find := func(token string, want int) (contest coupleContest) {
		t.Helper()
		send("POST", map[string]string{"token": token}, origin, app.guestCoupleShoes, want, &contest)
		return contest
	}
	find(token, 404)
	shoeless := contestOf(token).Groom.Points
	contested.Shoes = true
	save(owner, contested, true, 10, 200)
	find(newRSVPToken(), 404)
	find(token, 200)
	if got := find(token, 200); !got.Found || got.Groom.Points != shoeless+5 || contestOf(secondToken).Found {
		t.Fatalf("after finding the shoes: %+v, before %d", got, shoeless)
	}
	exec("UPDATE wedding_couple_finds SET created_at='2027-12-02T00:00:00+05:30' WHERE wedding_id=$1", wedding)
	if got := contestOf(token); got.Found || got.Groom.Points != shoeless {
		t.Fatalf("shoes found after the wedding: %+v", got)
	}
	// A question taken out takes its points along.
	contested.Quiz = contested.Quiz[1:]
	save(owner, contested, true, 11, 200)
	if quiz := quizOf(token); len(quiz.Quiz) != 1 || quiz.Contest.Answered != 0 || quiz.Contest.Groom.Points != before {
		t.Fatalf("after taking a question out: %+v", quiz)
	}

	// A household sees the functions it is invited to, with what to wear, and
	// nothing about the others: not their lines either.
	var secret, other string
	for name, id := range map[string]*string{"Pithi": &secret, "Cocktails": &other} {
		if err := store.db.QueryRowContext(ctx, `INSERT INTO wedding_functions (wedding_id, name, venue, starts_at, family_only)
			VALUES ($1, $2, 'Terrace', '2027-11-30T10:00:00+05:30', $3) RETURNING id`, wedding, name, name == "Pithi").Scan(id); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO wedding_rsvp_invitations (wedding_id, link_id, guest_id, function_id) VALUES ($1, $2, $3, $4)`, wedding, link, guest, secret)
	contested.Wear = map[string]string{function: " Your best ", secret: "Old yellow", other: ""}
	save(owner, contested, true, 12, 200)
	functionsOf := func() (functions []coupleFunction) {
		t.Helper()
		var raw json.RawMessage
		send("POST", map[string]string{"token": token}, origin, app.guestCouplePage, 200, &raw)
		var view struct{ Functions []coupleFunction }
		if err := json.Unmarshal(raw, &view); err != nil {
			t.Fatal(err)
		}
		if len(view.Functions) < 2 && (strings.Contains(string(raw), "yellow") || strings.Contains(string(raw), secret)) {
			t.Fatalf("a hidden function was sent: %s", raw)
		}
		return view.Functions
	}
	if got := functionsOf(); len(got) != 0 {
		t.Fatalf("functions that are off: %+v", got)
	}
	contested.Functions = true
	save(owner, contested, true, 13, 200)
	if got := functionsOf(); len(got) != 1 || got[0].Name != "Wedding" || got[0].Wear != "Your best" {
		t.Fatalf("functions: %+v", got)
	}
	exec("UPDATE wedding_rsvp_invitations SET allow_family_only=true WHERE function_id=$1", secret)
	if got := functionsOf(); len(got) != 2 || got[0].Name != "Pithi" || got[0].Wear != "Old yellow" || got[0].Venue != "Terrace" {
		t.Fatalf("functions with a family-only one: %+v", got)
	}
	body, _ := public(share(owner, map[string]bool{"enabled": true}, 200).URL, 200)
	for _, private := range []string{function, "Your best", "yellow", "Terrace", `"functions":true`} {
		if strings.Contains(body, private) {
			t.Fatalf("the public link sent %q: %s", private, body)
		}
	}
	exec("DELETE FROM wedding_functions WHERE wedding_id=$1 AND id<>$2", wedding, function)

	// Songs: asking is a vote, a double is a vote for the first, and each household has its limit.
	songsOf := func(token, path string, body map[string]any, want int) (list struct {
		Songs   []coupleSong
		Contest coupleContest
	}) {
		t.Helper()
		body["token"] = token
		handle := map[string]http.HandlerFunc{"ask": app.guestCoupleSong, "vote": app.guestCoupleSongVote, "remove": app.guestRemoveCoupleSong}[path]
		send("POST", body, origin, handle, want, &list)
		return list
	}
	ask := func(token, title string, want int) []coupleSong {
		t.Helper()
		return songsOf(token, "ask", map[string]any{"name": "Rajiv", "title": title}, want).Songs
	}
	ask(token, "Zingaat", 404)
	voteless := contestOf(token)
	contested.Songs, contested.CheckWishes = true, false
	save(owner, contested, true, 14, 200)
	ask(token, " ", 422)
	ask(token, strings.Repeat("a", 61), 422)
	gallan := ask(token, "  Gallan   Goodiyaan ", 200)
	if len(gallan) != 1 || gallan[0].Title != "Gallan Goodiyaan" || gallan[0].Votes != 1 || !gallan[0].Voted || !gallan[0].Mine || gallan[0].Waiting {
		t.Fatalf("first song: %+v", gallan)
	}
	if got := contestOf(token); !got.Voted || voteless.Voted || got.Groom.Points <= voteless.Groom.Points {
		t.Fatalf("points for a vote: %+v, before %+v", got, voteless)
	}
	ask(token, "Zingaat", 200)
	if got := ask(secondToken, "gallan goodiyaan", 200); len(got) != 2 || got[0].ID != gallan[0].ID || got[0].Votes != 2 || got[0].Mine || got[0].Name != "Rajiv" {
		t.Fatalf("a song asked for twice: %+v", got)
	}
	ask(token, "Chogada", 200)
	ask(token, "Kala Chashma", 409)
	song := map[string]any{"id": gallan[0].ID, "on": false}
	if got := songsOf(secondToken, "vote", song, 200); got.Songs[0].Votes != 1 || got.Contest.Voted {
		t.Fatalf("after taking a vote back: %+v", got)
	}
	songsOf(secondToken, "vote", map[string]any{"id": "nope", "on": true}, 422)
	songsOf(newRSVPToken(), "vote", map[string]any{"id": gallan[0].ID, "on": true}, 404)
	// Only the household that asked can remove a song.
	if got := songsOf(secondToken, "remove", map[string]any{"id": gallan[0].ID}, 200); len(got.Songs) != 3 {
		t.Fatalf("a song was removed by another household: %+v", got)
	}
	// Hidden songs are for the organizers alone, and can't be voted for or removed.
	moderateSong := func(actor, status string, want int) {
		t.Helper()
		send("POST", map[string]string{"status": status}, origin, func(w http.ResponseWriter, r *http.Request) {
			r.SetPathValue("id", gallan[0].ID)
			app.moderateCouple("wedding_couple_songs")(w, r, actor)
		}, want, nil)
	}
	moderateSong(stranger, "hidden", 404)
	moderateSong(owner, "hidden", 204)
	songsOf(token, "remove", map[string]any{"id": gallan[0].ID}, 200)
	song["on"] = true
	if got := songsOf(secondToken, "vote", song, 200); len(got.Songs) != 2 || got.Contest.Voted {
		t.Fatalf("a hidden song: %+v", got)
	}
	var kept []organizerSong
	send("GET", nil, "", as(stranger, app.coupleSongs), 404, nil)
	send("GET", nil, "", as(owner, app.coupleSongs), 200, &kept)
	if len(kept) != 3 || kept[2].ID != gallan[0].ID || kept[2].Status != "hidden" || kept[2].Household != "Household" {
		t.Fatalf("organizers' songs: %+v", kept)
	}
	moderateSong(owner, "shown", 204)
	// Checked songs wait, seen only by the household that asked.
	contested.CheckWishes = true
	save(owner, contested, true, 15, 200)
	if got := ask(secondToken, "Something slow", 200); len(got) != 4 || !got[3].Waiting {
		t.Fatalf("a song to check: %+v", got)
	}
	if got := songsOf(token, "vote", song, 200); len(got.Songs) != 3 {
		t.Fatalf("a waiting song was shown to another household: %+v", got)
	}
	if body, _ := public(share(owner, map[string]bool{"enabled": true}, 200).URL, 200); strings.Contains(body, "Zingaat") || strings.Contains(body, "Rajiv") || strings.Contains(body, `"songs":true`) {
		t.Fatalf("the public link sent songs: %s", body)
	}
	// After the wedding day the list is closed, but a household can still remove its own.
	exec("UPDATE weddings SET wedding_date='2020-01-01' WHERE id=$1", wedding)
	ask(secondToken, "Too late", 404)
	songsOf(token, "vote", song, 404)
	if got := songsOf(token, "remove", map[string]any{"id": gallan[0].ID}, 200); len(got.Songs) != 2 || got.Contest.Voted {
		t.Fatalf("after the wedding: %+v", got)
	}
	exec("UPDATE weddings SET wedding_date='2027-12-01' WHERE id=$1", wedding)

	// The page ends with whatever ends the household's RSVP link.
	for _, step := range []struct{ off, on string }{
		{"UPDATE wedding_rsvp_links SET revoked_at=now() WHERE wedding_id=$1", "UPDATE wedding_rsvp_links SET revoked_at=NULL WHERE wedding_id=$1"},
		{"UPDATE wedding_rsvp_links SET expires_at=now() WHERE wedding_id=$1", "UPDATE wedding_rsvp_links SET expires_at=now()+interval '1 day' WHERE wedding_id=$1"},
		{"UPDATE weddings SET plan='invitation' WHERE id=$1", "UPDATE weddings SET plan='family' WHERE id=$1"},
		{"UPDATE wedding_functions SET family_only=true WHERE wedding_id=$1", "UPDATE wedding_functions SET family_only=false WHERE wedding_id=$1"},
	} {
		exec(step.off, wedding)
		open(token, 404)
		exec(step.on, wedding)
		open(token, 200)
	}
}
