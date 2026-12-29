package commerce

import (
	"bytes"
	"crypto/hmac"
	"encoding/base64"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// The files a paid Family Pass includes, given free to approved planners.
const plannerKitID = allInOneID

var plannerKitAccount = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

func (s *Shop) plannerKitCode(account string) string {
	return account + "." + base64.RawURLEncoding.EncodeToString(digest(s.linkSecret, "planner-kit:"+s.mode+":"+account))
}

// PlannerKitLink is the private download for one approved planner's email. It
// is empty when this shop hasn't loaded the files.
func (s *Shop) PlannerKitLink(account string) string {
	account = strings.ToLower(account)
	if s == nil || s.packages[plannerKitID] == nil || !plannerKitAccount.MatchString(account) {
		return ""
	}
	return s.origin + "/planner-kit/" + s.plannerKitCode(account)
}

// downloadPlannerKit opens straight from the email. The link carries no sign-in,
// so it works only while the planner it was made for is approved.
func (s *Shop) downloadPlannerKit(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	code := r.PathValue("code")
	account, _, _ := strings.Cut(code, ".")
	if !plannerKitAccount.MatchString(account) || !hmac.Equal([]byte(s.plannerKitCode(account)), []byte(code)) {
		http.Error(w, "This download link isn't complete. Open it again from your approval email.", http.StatusNotFound)
		return
	}
	var approved bool
	err := s.db.QueryRowContext(r.Context(), `SELECT COALESCE((SELECT decision='approved' FROM professional_pilot_decisions
		WHERE account_id=$1 ORDER BY id DESC LIMIT 1), false)`, account).Scan(&approved)
	if err != nil {
		http.Error(w, "We couldn't open your download right now. Try again in a moment.", http.StatusServiceUnavailable)
		return
	}
	if !approved {
		http.Error(w, "This download is for approved planners.", http.StatusForbidden)
		return
	}
	data := s.packages[plannerKitID]
	if data == nil {
		http.Error(w, "This download is temporarily unavailable. Please contact support if it persists.", http.StatusServiceUnavailable)
		return
	}
	// Give a slow phone connection longer than the server's usual limit.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(5 * time.Minute))
	file := releases[plannerKitID]
	w.Header().Set("Content-Type", file.contentType())
	w.Header().Set("Content-Disposition", file.disposition())
	w.Header().Set("Content-Length", fmt.Sprint(len(data)))
	bytes.NewReader(data).WriteTo(w)
}
