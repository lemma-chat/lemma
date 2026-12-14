package http

import (
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path"
	"strings"
	"testing"
	"time"

	"github.com/comamessenger/comamessenger/core/internal/access"
	"github.com/comamessenger/comamessenger/core/internal/chat"
	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/password"
	"github.com/comamessenger/comamessenger/core/internal/testdb"
)

func TestAccountSafetyAPI(t *testing.T) {
	pool := testdb.New(t)
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	hash, err := password.NewHasher(password.Params{MemoryKiB: 19456, Iterations: 2, Parallelism: 1})
	check(err)
	manager, err := access.NewManager("0123456789abcdef0123456789abcdef", time.Minute*10)
	check(err)
	service, err := identity.NewService(identity.NewRepository(pool), hash, manager, time.Hour, time.Hour, "https://example.test", true)
	check(err)
	srv := httptest.NewServer(NewHandler(slog.New(slog.NewTextHandler(io.Discard, nil)), "", nil, Dependencies{Identity: service, Chats: chat.NewService(pool)}))
	defer srv.Close()
	base := srv.URL + "/api/v1"
	req := func(method, resource, token string, in any, status int, out any) {
		t.Helper()
		e2eRequest(t, srv.Client(), method, base+resource, token, in, status, out)
	}
	var owner identity.Tokens
	req("POST", "/bootstrap", "", map[string]string{"organization_name": "Sample", "organization_slug": "sample", "display_name": "Owner", "handle": "owner", "email": "owner@example.test", "password": "workspace owner phrase", "timezone": "UTC"}, 201, &owner)
	var invite identity.Invitation
	req("POST", "/invitations", owner.AccessToken, map[string]string{"email": "person@example.test", "role": "member"}, 201, &invite)
	u, err := url.Parse(invite.AcceptURL)
	check(err)
	var member nativeTokens
	e2eClientRequest(t, srv.Client(), base+"/invitations/"+path.Base(u.Path)+"/accept", "", map[string]string{"display_name": "Person", "handle": "person", "password": "correct passphrase", "timezone": "UTC"}, 201, &member)
	token := member.AccessToken
	// This is an actual native request, including the app's transport header.
	publish := func(want int) {
		t.Helper()
		r, err := http.NewRequestWithContext(t.Context(), "POST", base+"/chats", strings.NewReader(`{"kind":"group","visibility":"private","name":"Safety test","member_ids":["`+owner.User.ActorID+`"]}`))
		check(err)
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("Authorization", "Bearer "+token)
		r.Header.Set(clientKindHeader, "native")
		response, err := srv.Client().Do(r)
		check(err)
		defer response.Body.Close()
		if response.StatusCode != want {
			t.Fatalf("publish status = %d, want %d", response.StatusCode, want)
		}
	}
	publish(403)
	var state identity.Safety
	req("GET", "/me/safety", token, nil, 200, &state)
	if state.AIAllowed || state.Accepted || state.Blocked == nil {
		t.Fatal(state)
	}
	req("PUT", "/me/safety", token, map[string]any{"terms_version": "old", "ai_allowed": true}, 422, nil)
	req("PUT", "/me/safety", token, map[string]any{"terms_version": identity.TermsVersion, "ai_allowed": false}, 204, nil)
	publish(201)
	req("PUT", "/me/blocks/"+owner.User.ActorID, token, nil, 204, nil)
	req("POST", "/safety/reports", token, map[string]string{"target_id": owner.User.ActorID, "reason": "spam"}, 204, nil)
	req("GET", "/safety/reports", token, nil, 403, nil)
	req("GET", "/me/safety", token, nil, 200, &state)
	if !state.Accepted || state.AIAllowed || len(state.Blocked) != 1 {
		t.Fatal(state)
	}
	req("DELETE", "/me/blocks/"+owner.User.ActorID, token, nil, 204, nil)
	req("POST", "/me/delete", token, map[string]string{"current_password": "incorrect"}, 403, nil)
	req("POST", "/me/delete", token, map[string]string{"current_password": "correct passphrase"}, 204, nil)
	req("GET", "/me", token, nil, 401, nil)
	e2eClientRequest(t, srv.Client(), base+"/auth/refresh", "", map[string]string{"refresh_token": member.RefreshToken}, 401, nil)
	req("GET", "/me", owner.AccessToken, nil, 200, nil)
}
