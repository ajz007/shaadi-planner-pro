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
// (the first word of the full name, after honorifics like "Chi."), the name
// on the cover, which falls back to the given name as in
// web/src/invitation/names.ts, and every word of the full name. Each is
// lower-cased letters only.
type coupleNames struct {
	Groom keptPerson `json:"groom"`
	Bride keptPerson `json:"bride"`
}

type keptPerson struct {
	Given string   `json:"given"`
	Cover string   `json:"cover"`
	Words []string `json:"words"`
}

var leadingHonorifics = regexp.MustCompile(`(?i)^(chi\.|sau\.|ka\.|shri|smt\.|\s)+`)

func personNames(person invitationPerson) keptPerson {
	// Words are split at anything but letters, so "Sameera-Patel" starts with Sameera.
	var kept keptPerson
	for _, word := range strings.FieldsFunc(leadingHonorifics.ReplaceAllString(person.Name, ""), notLetter) {
		kept.Words = append(kept.Words, nameLetters(word))
	}
	if len(kept.Words) > 0 {
		kept.Given = kept.Words[0]
	}
	kept.Cover = nameLetters(person.ShortName)
	if kept.Cover == "" {
		kept.Cover = kept.Given
	}
	return kept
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
	return n.Groom.Given != "" && n.Bride.Given != ""
}

// matches allows spelling fixes and the person's own other names: the given
// name and the cover name must each be within 2 letters (3 for names of 7
// letters or more) of one of the kept names, which include every word of
// the kept full name. So Sameer → Samir, Priya → Priyaa, and a cover of
// "Faisal" for Mohammed Faisal Khan pass; another person's name doesn't.
// Surnames aren't checked.
func (n coupleNames) matches(kept coupleNames) bool {
	return n.Groom.matches(kept.Groom) && n.Bride.matches(kept.Bride)
}

func (p keptPerson) matches(kept keptPerson) bool {
	known := append([]string{kept.Given, kept.Cover}, kept.Words...)
	close := func(name string) bool {
		for _, was := range known {
			limit := 2
			if len([]rune(was)) >= 7 {
				limit = 3
			}
			if was != "" && editDistance(name, was) <= limit {
				return true
			}
		}
		return false
	}
	return close(p.Given) && close(p.Cover)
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
