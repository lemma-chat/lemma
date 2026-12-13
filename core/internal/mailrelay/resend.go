package mailrelay

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/mail"
	"time"
)

// Resend uses only a sending key. Never follow redirects with credentials.
type Resend struct {
	client *http.Client
	token  string
}

func NewResend(token string) *Resend {
	return &Resend{client: &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}, token: token}
}

func (r *Resend) Send(ctx context.Context, e Envelope) (ProviderResult, error) {
	body, err := json.Marshal(map[string]any{
		"from": (&mail.Address{Name: e.FromName, Address: e.FromAddress}).String(),
		"to":   []string{e.To}, "subject": e.Subject, "text": e.Text, "html": e.HTML,
	})
	if err != nil {
		return ProviderResult{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(body))
	if err != nil {
		return ProviderResult{}, err
	}
	req.Header.Set("Authorization", "Bearer "+r.token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Idempotency-Key", e.IdempotencyKey)
	res, err := r.client.Do(req)
	if err != nil {
		return ProviderResult{}, &ProviderError{Kind: "unavailable", Code: "network"}
	}
	defer res.Body.Close()
	var out struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	parseErr := json.NewDecoder(io.LimitReader(res.Body, 64<<10)).Decode(&out)
	if res.StatusCode >= 200 && res.StatusCode < 300 {
		if parseErr != nil || out.ID == "" {
			return ProviderResult{}, &ProviderError{Kind: "unavailable", Code: "malformed_response", Status: res.StatusCode}
		}
		return ProviderResult{ID: out.ID}, nil
	}
	// The provider's error message can contain an address. Only log local codes.
	failure := &ProviderError{Status: res.StatusCode, Kind: "rejected", Code: "request_rejected"}
	switch {
	case res.StatusCode == 402 || out.Name == "daily_quota_exceeded" || out.Name == "monthly_quota_exceeded":
		failure.Kind, failure.Code = "quota", "quota_exceeded"
	case res.StatusCode == 429 || out.Name == "concurrent_idempotent_requests":
		failure.Kind, failure.Code = "rate_limited", "retry_later"
		failure.RetryAfter = retryAfter(res.Header.Get("Retry-After"))
	case res.StatusCode >= 500 || res.StatusCode == 408:
		failure.Kind, failure.Code = "unavailable", "server_error"
	}
	return ProviderResult{}, failure
}

// Resend signs the original request bytes. Only process mail sent by this
// relay, matched by provider ID in Store.ApplyEvent, never by payload address.
func (s *Server) resendWebhook(w http.ResponseWriter, r *http.Request) {
	verifier := s.options.ResendWebhook
	if verifier == nil {
		http.NotFound(w, r)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	id := r.Header.Get("svix-id")
	if id == "" || r.Header.Get("svix-signature") == "" || r.Header.Get("svix-timestamp") == "" || verifier.Verify(body, r.Header) != nil {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	var payload struct {
		Type string `json:"type"`
		Data struct {
			EmailID string `json:"email_id"`
			Bounce  struct {
				Type string `json:"type"`
			} `json:"bounce"`
		} `json:"data"`
	}
	if json.Unmarshal(body, &payload) != nil || payload.Data.EmailID == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	switch payload.Type {
	case "email.bounced":
		if payload.Data.Bounce.Type != "Permanent" {
			w.WriteHeader(http.StatusNoContent)
			return
		}
	case "email.complained":
	default:
		w.WriteHeader(http.StatusNoContent)
		return
	}
	event := webhookEvent{Trigger: payload.Type, EventID: "resend:" + id}
	event.Payload.EmailID = payload.Data.EmailID
	if err := s.handleEvent(r.Context(), event); err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
