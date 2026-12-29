package workspace

import (
	"os"
	"strings"
	"testing"
)

func TestProfessionalApprovedEmail(t *testing.T) {
	const origin = "https://planner.example.test"
	app := &workspaceHTTP{origin: origin, professionalCreditMode: "live"}
	item := professionalPilotMailItem{kind: "applicant_approved", address: "asha@example.test", name: "Asha & <b>Co</b>\r\nWeddings", state: "approved"}
	const kit = origin + "/planner-kit/"
	item.account = "account-1"
	if _, _, text, page := app.professionalPilotMessage(item); strings.Contains(text+page, "Excel planner") {
		t.Error("offers the Excel files when the shop has none")
	}
	app.professionalKitLink = func(account string) string { return kit + account }
	address, subject, text, page := app.professionalPilotMessage(item)
	if address != item.address || strings.ContainsAny(subject, "\r\n") || strings.Contains(subject, "Asha") {
		t.Fatalf("address %q subject %q", address, subject)
	}
	for _, body := range []string{text, page} {
		for _, want := range []string{origin + "/#professional", origin + "/contact", plannerVideoURL, kit + "account-1", "asha@example.test",
			"Create your organization", "Create your first wedding", "Add the guest list", "first client wedding is free"} {
			if !strings.Contains(body, want) {
				t.Errorf("missing %q in: %s", want, body)
			}
		}
	}
	if !strings.Contains(page, "Asha &amp; &lt;b&gt;Co&lt;/b&gt; Weddings") || strings.Contains(page, "<b>Co") {
		t.Error("business name isn't escaped in the page")
	}
	if strings.Contains(page, "ZgotmplZ") {
		t.Error("the page has a blocked value")
	}
	// Set to a file name to look at the email in a browser.
	if path := os.Getenv("SHAADI_APPROVED_EMAIL_PREVIEW"); path != "" {
		item.name = "Asha Weddings"
		_, _, text, page = app.professionalPilotMessage(item)
		if err := os.WriteFile(path, []byte(page), 0o600); err != nil {
			t.Fatal(err)
		}
		t.Log(text)
	}
	app.professionalCreditMode = ""
	if _, _, text, page = app.professionalPilotMessage(item); strings.Contains(text+page, "wedding is free") {
		t.Error("promises a free wedding while credits are off")
	}
	item.kind = "applicant_received"
	if _, _, text, page = app.professionalPilotMessage(item); page != "" || text == "" {
		t.Error("other notices stay plain text")
	}
}
