package workspace

import "testing"

func couple(groom, groomShort, bride, brideShort string) invitationContent {
	return invitationContent{
		Groom: invitationPerson{Honorific: "Chi.", Name: groom, ShortName: groomShort},
		Bride: invitationPerson{Honorific: "Sau. Ka.", Name: bride, ShortName: brideShort},
	}
}

func TestCoupleNames(t *testing.T) {
	kept := namesOf(couple("Sameer Shah", "", "Sameera Patel", ""))
	if !kept.complete() {
		t.Fatal("both names given, but not complete")
	}
	cases := []struct {
		name    string
		content invitationContent
		allowed bool
	}{
		{"same", couple("Sameer Shah", "", "Sameera Patel", ""), true},
		{"case, spacing and punctuation", couple("  sameer   SHAH ", "", "Sameera-Patel", ""), true},
		{"honorific typed into the name", couple("Chi. Sameer Shah", "", "Smt. Sameera Patel", ""), true},
		{"surname changed or added", couple("Sameer Mehta", "", "Sameera Patel Shah", ""), true},
		{"spelling fix", couple("Samir Shah", "", "Samira Patel", ""), true},
		{"short name the same as the given name", couple("Sameer Shah", "Sameer", "Sameera Patel", "Sameera"), true},
		{"another groom", couple("Rohan Shah", "", "Sameera Patel", ""), false},
		{"another bride", couple("Sameer Shah", "", "Priya Patel", ""), false},
		{"another couple in the short names only", couple("Sameer Shah", "Rohan", "Sameera Patel", "Priya"), false},
		{"names emptied", couple("", "", "", ""), false},
		{"bride and groom swapped", couple("Sameera Patel", "", "Sameer Shah", ""), true},
		{"cover name nicknamed by a spelling fix", couple("Sameer Shah", "Samee", "Sameera Patel", ""), true},
		{"another groom with the kept groom's surname", couple("Rohan Shah", "Shah", "Sameera Patel", ""), false},
	}
	for _, c := range cases {
		if got := namesOf(c.content).matches(kept); got != c.allowed {
			t.Errorf("%s: allowed=%v, want %v", c.name, got, c.allowed)
		}
	}
	// The cover may use another word of the kept full name.
	faisal := namesOf(couple("Mohammed Faisal Khan", "", "Sameera Patel", ""))
	if !namesOf(couple("Mohammed Faisal Khan", "Faisal", "Sameera Patel", "")).matches(faisal) {
		t.Error("cover name from the full name refused")
	}
	if namesOf(couple("Sameer", "", "", "")).complete() {
		t.Error("a missing bride's name was complete")
	}
	// Devanagari names compare by letters too.
	hindi := namesOf(couple("समीर शाह", "", "समीरा पटेल", ""))
	if !namesOf(couple("समीर", "", "समीरा", "")).matches(hindi) || namesOf(couple("रोहन", "", "समीरा", "")).matches(hindi) {
		t.Error("Devanagari names compared wrongly")
	}
}

func TestEditDistance(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want int
	}{{"", "", 0}, {"sameer", "samir", 2}, {"priya", "priyaa", 1}, {"rohan", "sameer", 6}, {"", "abc", 3}} {
		if got := editDistance(c.a, c.b); got != c.want {
			t.Errorf("editDistance(%q, %q) = %d, want %d", c.a, c.b, got, c.want)
		}
	}
}
