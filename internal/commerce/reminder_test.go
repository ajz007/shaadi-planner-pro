package commerce

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/sesv2"
)

// A reminder carries the mail apps' unsubscribe headers, and only a refusal
// from SES, never a lost answer, may be tried again.
func TestSendReminder(t *testing.T) {
	var body string
	status := http.StatusOK
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		body = string(raw)
		if status == 0 {
			panic(http.ErrAbortHandler) // The connection drops after SES has the email.
		}
		if status != http.StatusOK {
			w.Header().Set("X-Amzn-ErrorType", "TooManyRequestsException")
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		io.WriteString(w, `{}`)
	}))
	defer server.Close()
	shop := &Shop{mailer: receiptMailer{from: "Planner <receipts@example.test>", client: sesv2.New(sesv2.Options{
		Region: "ap-south-1", BaseEndpoint: aws.String(server.URL), Credentials: credentials.NewStaticCredentialsProvider("test", "test", ""),
	})}}
	const stop = "https://planner.example.test/reminders/stop/token"
	for _, test := range []struct {
		status        int
		retry, failed bool
	}{{http.StatusOK, false, false}, {http.StatusTooManyRequests, true, true}, {0, false, true}} {
		status, body = test.status, ""
		retry, err := shop.SendReminder(context.Background(), "owner@example.test", "Your invitation is saved", "Carry on here", stop)
		if retry != test.retry || (err != nil) != test.failed {
			t.Errorf("status %d: retry %v, error %v", test.status, retry, err)
		}
		for _, want := range []string{"owner@example.test", "Your invitation is saved", "Carry on here", `"List-Unsubscribe"`, stop, "List-Unsubscribe=One-Click"} {
			if !strings.Contains(body, want) {
				t.Errorf("status %d: the request has no %q: %s", test.status, want, body)
			}
		}
	}
	// A formatted email carries the plain text beside the page; others have no page.
	if strings.Contains(body, `"Html"`) {
		t.Errorf("a plain email has a page: %s", body)
	}
	status = http.StatusOK
	if _, err := shop.SendProfessionalPilotNotification(context.Background(), "asha@example.test", "Approved", "Plain steps", "<p>Formatted steps</p>"); err != nil {
		t.Fatal(err)
	}
	var sent struct {
		Content struct {
			Simple struct {
				Body struct{ Text, Html struct{ Data string } }
			}
		}
	}
	if err := json.Unmarshal([]byte(body), &sent); err != nil {
		t.Fatal(err)
	}
	if got := sent.Content.Simple.Body; got.Text.Data != "Plain steps" || got.Html.Data != "<p>Formatted steps</p>" {
		t.Errorf("sent %+v", got)
	}
}
