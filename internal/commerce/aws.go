package commerce

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/credentials"
	"github.com/aws/aws-sdk-go-v2/service/s3"
	"github.com/aws/aws-sdk-go-v2/service/sesv2"
	"github.com/aws/aws-sdk-go-v2/service/sesv2/types"
	"github.com/aws/smithy-go"
)

func awsConfig() (aws.Config, error) {
	region := strings.TrimSpace(os.Getenv("AWS_REGION"))
	key, secret := os.Getenv("AWS_ACCESS_KEY_ID"), os.Getenv("AWS_SECRET_ACCESS_KEY")
	if region == "" || key == "" || secret == "" {
		return aws.Config{}, errors.New("Excel checkout requires AWS_REGION, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY")
	}
	return aws.Config{
		Region:      region,
		Credentials: aws.NewCredentialsCache(credentials.NewStaticCredentialsProvider(key, secret, os.Getenv("AWS_SESSION_TOKEN"))),
		HTTPClient:  &http.Client{Timeout: 5 * time.Second},
	}, nil
}

func loadPackage(ctx context.Context, client *s3.Client, bucket, key, checksum string) ([]byte, error) {
	if bucket == "" || key == "" {
		return nil, errors.New("set SHAADI_EXCEL_S3_BUCKET and upload the package to its private object key")
	}
	out, err := client.GetObject(ctx, &s3.GetObjectInput{Bucket: aws.String(bucket), Key: aws.String(key)})
	if err != nil {
		return nil, fmt.Errorf("could not read the package from S3: %w", awsFailure(err))
	}
	defer out.Body.Close()
	const limit = 8 << 20
	kit, err := io.ReadAll(io.LimitReader(out.Body, limit+1))
	if err != nil {
		return nil, errors.New("could not read the complete package from S3")
	}
	if len(kit) > limit || fmt.Sprintf("%x", sha256.Sum256(kit)) != checksum {
		return nil, errors.New("the S3 object does not match the approved package")
	}
	return kit, nil
}

type receiptMailer struct {
	client        *sesv2.Client
	from, replyTo string
}

func (m receiptMailer) send(ctx context.Context, address, text, reference string) error {
	if err := m.deliver(ctx, address, "Your ShaadiPlannerPro receipt", text, "", types.MessageTag{Name: aws.String("receipt"), Value: aws.String(reference)}); err != nil {
		return fmt.Errorf("SES receipt request failed: %w", awsFailure(err))
	}
	return nil
}

// SendReminder emails someone who asked for a reminder. stopURL goes in the
// headers mail apps use for their own unsubscribe button. retry reports that
// SES refused the email, so it was certainly not sent.
func (s *Shop) SendReminder(ctx context.Context, address, subject, text, stopURL string) (retry bool, err error) {
	err = s.mailer.deliver(ctx, address, subject, text, "", types.MessageTag{Name: aws.String("reminder"), Value: aws.String("invitation")},
		types.MessageHeader{Name: aws.String("List-Unsubscribe"), Value: aws.String("<" + stopURL + ">")},
		types.MessageHeader{Name: aws.String("List-Unsubscribe-Post"), Value: aws.String("List-Unsubscribe=One-Click")})
	if err == nil {
		return false, nil
	}
	var refused smithy.APIError
	return errors.As(err, &refused), fmt.Errorf("SES reminder request failed: %w", awsFailure(err))
}

// SendProfessionalPilotNotification reuses the verified SES sender. Only
// explicit SES client refusals are safe to retry; ambiguous transport/server
// failures may have delivered the message. No automatic SDK retry.
func (s *Shop) SendProfessionalPilotNotification(ctx context.Context, address, subject, text, html string) (bool, error) {
	if s == nil || s.mailer.client == nil {
		return false, errors.New("pilot notification mailer unavailable")
	}
	err := s.mailer.deliver(ctx, address, subject, text, html, types.MessageTag{Name: aws.String("professional"), Value: aws.String("pilot")})
	if err == nil {
		return false, nil
	}
	var refused smithy.APIError
	retry := errors.As(err, &refused) && refused.ErrorFault() == smithy.FaultClient
	return retry, fmt.Errorf("SES pilot notification request failed: %w", awsFailure(err))
}

// deliver sends text, and html beside it when there is any.
func (m receiptMailer) deliver(ctx context.Context, address, subject, text, html string, tag types.MessageTag, headers ...types.MessageHeader) error {
	input := &sesv2.SendEmailInput{
		FromEmailAddress: aws.String(m.from),
		Destination:      &types.Destination{ToAddresses: []string{address}},
		Content: &types.EmailContent{Simple: &types.Message{
			Subject: &types.Content{Data: aws.String(subject), Charset: aws.String("UTF-8")},
			Headers: headers,
			Body:    &types.Body{Text: &types.Content{Data: aws.String(text), Charset: aws.String("UTF-8")}},
		}},
		EmailTags: []types.MessageTag{tag},
	}
	if html != "" {
		input.Content.Simple.Body.Html = &types.Content{Data: aws.String(html), Charset: aws.String("UTF-8")}
	}
	if m.replyTo != "" {
		input.ReplyToAddresses = []string{m.replyTo}
	}
	// The queues own retries. SES SendEmail has no idempotency token.
	_, err := m.client.SendEmail(ctx, input, func(o *sesv2.Options) { o.Retryer = aws.NopRetryer{} })
	return err
}

func awsFailure(err error) error {
	var apiErr smithy.APIError
	if errors.As(err, &apiErr) {
		return errors.New(apiErr.ErrorCode())
	}
	return errors.New("request failed")
}
