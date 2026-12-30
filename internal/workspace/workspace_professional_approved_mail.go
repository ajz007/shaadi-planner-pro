package workspace

import (
	_ "embed"
	"fmt"
	"html/template"
	"strings"
)

//go:embed professional_approved_email.html
var professionalApprovedHTML string

var professionalApprovedPage = template.Must(template.New("approved").
	Funcs(template.FuncMap{"number": func(i int) int { return i + 1 }}).Parse(professionalApprovedHTML))

// Same address as web/src/PlannerVideoLink.tsx.
const plannerVideoURL = "https://youtu.be/5IhZUaCd4yc"

type professionalApprovedStep struct{ Title, Detail string }

// professionalApprovedMessage tells an approved planner what to do next. The
// steps name the buttons in ProfessionalWorkspace.tsx and ProfessionalProjects.tsx.
// Mail apps that don't show HTML get the same details as plain text.
// kit is their private Excel download, left out of the email when empty.
func professionalApprovedMessage(origin, name, email string, freeWedding bool, kit string) (subject, text, html string, err error) {
	page := struct {
		Subject, Preview, Name, Free, Workspace, Kit, Video, Guide, Contact string
		Steps                                                               []professionalApprovedStep
	}{
		Subject:   "You’re approved: set up your agency on Shaadi Planner Pro",
		Preview:   "Sign in, create your organization and add your first client wedding.",
		Name:      name,
		Workspace: origin + "/#professional",
		Kit:       kit,
		Video:     plannerVideoURL,
		Guide:     origin + "/for-wedding-planners/getting-started",
		Contact:   origin + "/contact",
		Steps: []professionalApprovedStep{
			{"Sign in with Google", "Use the account you applied with: " + email},
			{"Create your organization", "Enter your business name and press “Create organization”."},
			{"Create your first wedding", "Press “New wedding”, then add the client’s name and the wedding date."},
			{"Add the guest list", "Type guests in, or import them from an Excel file."},
			{"Bring in your team and client (optional)", "Invite staff to the weddings they manage, and share progress with the couple."},
		},
	}
	if freeWedding {
		page.Free = "Your first client wedding is free. It is added when you create your organization, and no payment is needed."
	}
	var plain, rich strings.Builder
	fmt.Fprintf(&plain, "You’re approved\n\nWelcome! %s can now use Shaadi Planner Pro to run its weddings.\n", page.Name)
	if page.Free != "" {
		fmt.Fprintf(&plain, "\n%s\n", page.Free)
	}
	fmt.Fprintf(&plain, "\nSet up your agency:\n%s\n\nYour next steps\n", page.Workspace)
	for i, step := range page.Steps {
		fmt.Fprintf(&plain, "\n%d. %s\n   %s\n", i+1, step.Title, step.Detail)
	}
	if page.Kit != "" {
		fmt.Fprintf(&plain, "\nYour free Excel planner\nThe All-in-One pack: planning workbooks, vendor and message templates, and the Sangeet Host Kit, as Excel, Word and PDF files in one ZIP file. This link is private to you:\n%s\n", page.Kit)
	}
	fmt.Fprintf(&plain, "\nWatch how it works (a short video):\n%s\n\nStep-by-step guide:\n%s\n\nNeed help getting started? Contact us:\n%s\n\nShaadi Planner Pro\n", page.Video, page.Guide, page.Contact)
	err = professionalApprovedPage.Execute(&rich, page)
	return page.Subject, plain.String(), rich.String(), err
}

// OfferPlannerKit gives planners a private download of the shop's Excel pack, in
// their approval email and on their agency page. link returns "" for none. Call
// it once, before serving requests.
func (a *workspaceHTTP) OfferPlannerKit(link func(account string) string) {
	if a != nil {
		a.professionalKitLink = link
	}
}

func (a *workspaceHTTP) plannerKit(account string) string {
	if a.professionalKitLink == nil {
		return ""
	}
	return a.professionalKitLink(account)
}
