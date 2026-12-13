package mailrelay

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/mail"
	"strconv"
	"strings"
	"testing"
	"time"

	svix "github.com/svix/svix-webhooks/go"
)

type resendTransport func(*http.Request) (*http.Response, error)

func (f resendTransport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func TestResend(t *testing.T) {
	for _, tc := range []struct {
		status     int
		body, kind string
	}{
		{200, `{"id":"accepted"}`, ""},
		{200, "{}", "unavailable"},
		{429, `{"name":"daily_quota_exceeded"}`, "quota"},
		{429, `{"name":"rate_limit_exceeded"}`, "rate_limited"},
		{409, `{"name":"concurrent_idempotent_requests"}`, "rate_limited"},
		{422, `{"name":"private@example.com","message":"secret"}`, "rejected"},
		{503, "unavailable", "unavailable"},
		{307, "", "rejected"},
	} {
		t.Run(fmt.Sprint(tc.status, tc.kind), func(t *testing.T) {
			p := NewResend("test-key")
			p.client.Transport = resendTransport(func(r *http.Request) (*http.Response, error) {
				if r.Method != "POST" || r.URL.String() != "https://api.resend.com/emails" || r.Header.Get("Authorization") != "Bearer test-key" || r.Header.Get("Idempotency-Key") != "stable" {
					t.Fatal("incorrect request")
				}
				var payload struct {
					From, Subject, Text, HTML string
					To                        []string
				}
				if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
					t.Fatal(err)
				}
				from, err := mail.ParseAddress(payload.From)
				if err != nil || from.Address != "no-reply@lemma.chat" || from.Name != "Команда" || len(payload.To) != 1 || payload.To[0] != "delivered@resend.dev" || payload.Subject != "subject" || payload.Text != "hello" || payload.HTML != "<p>hello</p>" {
					t.Fatal(payload)
				}
				return &http.Response{StatusCode: tc.status, Header: http.Header{"Retry-After": {"8"}, "Location": {"https://other.example"}}, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
			})
			out, err := p.Send(context.Background(), Envelope{IdempotencyKey: "stable", FromName: "Команда", FromAddress: "no-reply@lemma.chat", To: "delivered@resend.dev", Subject: "subject", Text: "hello", HTML: "<p>hello</p>"})
			if tc.kind == "" {
				if err != nil || out.ID != "accepted" {
					t.Fatalf("%+v %v", out, err)
				}
				return
			}
			failure, ok := AsProviderError(err)
			if !ok || failure.Kind != tc.kind || strings.Contains(err.Error(), "private") || strings.Contains(err.Error(), "secret") || tc.kind == "rate_limited" && failure.RetryAfter != 8*time.Second {
				t.Fatal(err)
			}
		})
	}
}

func TestResendWebhook(t *testing.T) {
	h := newHarness(t)
	_, key := h.install("https://chat.example.ru")
	msg := resetMessage("test@b.ru")
	if r := h.do(http.MethodPost, "/v1/messages", key, nextKey(), msg); r.Code != 202 {
		t.Fatal(r.Body)
	}
	verifier, err := svix.NewWebhookRaw([]byte("test-webhook-signing-key"))
	if err != nil {
		t.Fatal(err)
	}
	h.server.options.ResendWebhook = verifier
	post := func(id, typ string, when time.Time, tamper bool) int {
		body := fmt.Sprintf(`{"type":"email.bounced","data":{"email_id":"00000000-0000-0000-0000-000000000001","bounce":{"type":"%s"}}}`, typ)
		signature, err := verifier.Sign(id, when, []byte(body))
		if err != nil {
			t.Fatal(err)
		}
		if tamper {
			body += " "
		}
		req := httptest.NewRequest("POST", "/v1/webhooks/resend", strings.NewReader(body))
		req.Header.Set("svix-id", id)
		req.Header.Set("svix-timestamp", strconv.FormatInt(when.Unix(), 10))
		req.Header.Set("svix-signature", signature)
		res := httptest.NewRecorder()
		h.server.Handler().ServeHTTP(res, req)
		return res.Code
	}
	now := time.Now()
	if post("1", "Permanent", now, true) != 401 || post("2", "Permanent", now.Add(-time.Hour), false) != 401 || post("3", "Transient", now, false) != 204 {
		t.Fatal("incorrect signature or temporary bounce handling")
	}
	if r := h.do(http.MethodPost, "/v1/messages", key, nextKey(), msg); r.Code != 202 {
		t.Fatal(r.Body)
	}
	for i := 0; i < 2; i++ {
		if post("4", "Permanent", now, false) != 204 {
			t.Fatal("failed bounce")
		}
	}
	if r := h.do(http.MethodPost, "/v1/messages", key, nextKey(), msg); r.Code != 422 {
		t.Fatal(r.Code, r.Body)
	}
}
