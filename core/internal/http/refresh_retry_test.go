package http

import (
	"io"
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/comamessenger/comamessenger/core/internal/access"
	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/password"
	"github.com/comamessenger/comamessenger/core/internal/testdb"
)

func TestNativeRefreshRetry(t *testing.T) {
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
	service, err := identity.NewService(identity.NewRepository(pool), hash, manager, 30*24*time.Hour, time.Hour, "https://example.test", true)
	check(err)
	srv := httptest.NewServer(NewHandler(slog.New(slog.NewTextHandler(io.Discard, nil)), "", nil, Dependencies{Identity: service}))
	defer srv.Close()
	base := srv.URL + "/api/v1"
	_, err = service.Bootstrap(t.Context(), identity.BootstrapInput{OrganizationName: "Sample", OrganizationSlug: "sample", DisplayName: "Owner", Handle: "owner", Email: "owner@example.test", Password: "workspace owner phrase", Timezone: "UTC"}, identity.Device{})
	check(err)
	nonce := strings.Repeat("ab", 32)
	refresh := func(token, key string, status int) nativeTokens {
		t.Helper()
		var out nativeTokens
		e2eClientRequest(t, srv.Client(), base+"/auth/refresh", "", map[string]string{"refresh_token": token}, status, &out, key)
		return out
	}
	for _, scenario := range []string{"lost response", "missing nonce", "wrong nonce", "logout", "rotated again", "expired", "outside retry window"} {
		t.Run(scenario, func(t *testing.T) {
			login, err := service.Login(t.Context(), identity.LoginInput{Email: "owner@example.test", Password: "workspace owner phrase"}, identity.Device{})
			if err != nil {
				t.Fatal(err)
			}
			first := refresh(login.RefreshToken, nonce, 200)
			current, err := manager.Parse(first.AccessToken)
			if err != nil {
				t.Fatal(err)
			}
			retryKey := nonce
			switch scenario {
			case "lost response":
				again := refresh(login.RefreshToken, nonce, 200)
				recovered, err := manager.Parse(again.AccessToken)
				if err != nil || recovered.SessionID != current.SessionID || again.RefreshToken == "" || again.RefreshToken != first.RefreshToken || again.RefreshToken == login.RefreshToken {
					t.Fatal("retry did not recover the same rotation")
				}
				e2eRequest(t, srv.Client(), "GET", base+"/me", again.AccessToken, nil, 200, nil)
				refresh(again.RefreshToken, strings.Repeat("cd", 32), 200)
				return
			case "missing nonce":
				retryKey = ""
			case "wrong nonce":
				retryKey = strings.Repeat("cd", 32)
			case "logout":
				err = service.Logout(t.Context(), current.ActorID, current.SessionID)
			case "rotated again":
				first = refresh(first.RefreshToken, strings.Repeat("cd", 32), 200)
			case "expired":
				_, err = pool.Exec(t.Context(), `UPDATE sessions SET created_at=now()-interval '1 hour',expires_at=now()-interval '1 minute' WHERE id=$1`, current.SessionID)
			case "outside retry window":
				_, err = pool.Exec(t.Context(), `UPDATE sessions SET created_at=now()-interval '25 hours' WHERE id=$1`, current.SessionID)
			}
			if err != nil {
				t.Fatal(err)
			}
			refresh(login.RefreshToken, retryKey, 401)
			e2eRequest(t, srv.Client(), "GET", base+"/me", first.AccessToken, nil, 401, nil)
		})
	}
}
