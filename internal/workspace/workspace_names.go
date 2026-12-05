package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"unicode"
)

// One Invitation Pack or Family Pass is for one couple. The first time a
// paid wedding publishes its invitation or makes a video, the couple's names
// are kept; after that, publishing and videos need the same names, give or
// take a spelling fix. Without this, one payment could make clean invitations
// and videos for any number of couples. Support clears couple_names to allow
// a bigger correction (see INVITATIONS-PLAN.md).

var errCoupleNamesChanged = errors.New("couple names changed after payment")

// coupleNames are, for each person, the names guests read: the given name
// (the first word of the full name, after honorifics like "Chi.") and the
// short name designs show large, which falls back to the given name, as in
// web/src/invitation/names.ts. Each is lower-cased letters only.
type coupleNames struct {
	Groom []string `json:"groom"`
	Bride []string `json:"bride"`
}

var leadingHonorifics = regexp.MustCompile(`(?i)^(chi\.|sau\.|ka\.|shri|smt\.|\s)+`)

func personNames(person invitationPerson) []string {
	given := ""
	// Words are split at anything but letters, so "Sameera-Patel" starts with Sameera.
	if words := strings.FieldsFunc(leadingHonorifics.ReplaceAllString(person.Name, ""), notLetter); len(words) > 0 {
		given = words[0]
	}
	short := strings.TrimSpace(person.ShortName)
	if short == "" {
		short = given
	}
	return []string{nameLetters(given), nameLetters(short)}
}

func notLetter(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsMark(r) }

func nameLetters(name string) string {
	return strings.Map(func(r rune) rune {
		if notLetter(r) {
			return -1
		}
		return unicode.ToLower(r)
	}, name)
}

func namesOf(content invitationContent) coupleNames {
	return coupleNames{Groom: personNames(content.Groom), Bride: personNames(content.Bride)}
}

// complete is whether both people have a name to keep. An invitation without
// both names isn't kept yet, so a later name can't slip past the check.
func (n coupleNames) complete() bool {
	return len(n.Groom) == 2 && len(n.Bride) == 2 && n.Groom[0] != "" && n.Bride[0] != ""
}

// matches allows spelling fixes: each name may differ from the kept one by up
// to 2 letters, or 3 for names of 7 letters or more (Sameer → Samir, Priya →
// Priyaa), but not become a different name.
func (n coupleNames) matches(kept coupleNames) bool {
	close := func(now, was []string) bool {
		if len(now) != len(was) {
			return false
		}
		for i := range was {
			limit := 2
			if len([]rune(was[i])) >= 7 {
				limit = 3
			}
			if editDistance(now[i], was[i]) > limit {
				return false
			}
		}
		return true
	}
	return close(n.Groom, kept.Groom) && close(n.Bride, kept.Bride)
}

func editDistance(a, b string) int {
	x, y := []rune(a), []rune(b)
	row := make([]int, len(y)+1)
	for j := range row {
		row[j] = j
	}
	for i := 1; i <= len(x); i++ {
		diagonal := row[0]
		row[0] = i
		for j := 1; j <= len(y); j++ {
			above := row[j]
			cost := 1
			if x[i-1] == y[j-1] {
				cost = 0
			}
			row[j] = min(row[j]+1, row[j-1]+1, diagonal+cost)
			diagonal = above
		}
	}
	return row[len(y)]
}

// keepCoupleNames checks a paid wedding's names against the kept ones, and
// keeps them if none are kept yet. It returns errCoupleNamesChanged when they
// are another couple's.
func (s *workspaceStore) keepCoupleNames(ctx context.Context, wedding string, content invitationContent) error {
	names := namesOf(content)
	encoded, err := json.Marshal(names)
	if err != nil {
		return err
	}
	for attempt := 0; attempt < 2; attempt++ {
		var raw []byte
		if err := s.db.QueryRowContext(ctx, `SELECT couple_names FROM wedding_invitations WHERE wedding_id=$1`, wedding).Scan(&raw); err != nil {
			return err
		}
		if raw != nil {
			var kept coupleNames
			if json.Unmarshal(raw, &kept) == nil && !names.matches(kept) {
				return errCoupleNamesChanged
			}
			return nil
		}
		if !names.complete() {
			return nil
		}
		result, err := s.db.ExecContext(ctx, `UPDATE wedding_invitations SET couple_names=$2 WHERE wedding_id=$1 AND couple_names IS NULL`, wedding, encoded)
		if err != nil {
			return err
		}
		// Another request kept names first: check against those instead.
		if kept, err := result.RowsAffected(); err != nil || kept == 1 {
			return err
		}
	}
	return nil
}
