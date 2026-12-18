package http

import (
	"context"
	"io"
	"log/slog"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/comamessenger/comamessenger/core/internal/access"
	"github.com/comamessenger/comamessenger/core/internal/agent"
	"github.com/comamessenger/comamessenger/core/internal/agentmemory"
	"github.com/comamessenger/comamessenger/core/internal/agentrun"
	"github.com/comamessenger/comamessenger/core/internal/agenttool"
	"github.com/comamessenger/comamessenger/core/internal/agenttrigger"
	"github.com/comamessenger/comamessenger/core/internal/chat"
	"github.com/comamessenger/comamessenger/core/internal/files"
	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/interactive"
	"github.com/comamessenger/comamessenger/core/internal/message"
	"github.com/comamessenger/comamessenger/core/internal/password"
	"github.com/comamessenger/comamessenger/core/internal/search"
	"github.com/comamessenger/comamessenger/core/internal/storage"
	"github.com/comamessenger/comamessenger/core/internal/testdb"
	"github.com/google/uuid"
)

func TestScopedExternalRuntimeHTTP(t *testing.T) {
	pool := testdb.New(t)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	hasher, err := password.NewHasher(password.Params{MemoryKiB: 19456, Iterations: 2, Parallelism: 1})
	check(err)
	manager, err := access.NewManager("0123456789abcdef0123456789abcdef", 15*time.Minute)
	check(err)
	identities, err := identity.NewService(identity.NewRepository(pool), hasher, manager, time.Hour, time.Hour, "https://example.test", true)
	check(err)
	agents := agent.NewService(pool)
	identities.SetBearerAuthenticator(agents.AuthenticateKey)
	chats := chat.NewService(pool)
	messages := message.NewService(pool, 64*1024, 100, nil)
	blobs, err := storage.NewLocalBlobStore(t.TempDir(), 0)
	check(err)
	fileService, err := files.NewService(pool, blobs, "", 16<<20, 4<<20, 1<<20, time.Hour, time.Minute)
	check(err)
	tools, err := agenttool.NewExecutor(pool, agenttool.Services{Chats: chats, Messages: messages, Search: search.NewService(pool), Files: fileService, Memory: agentmemory.NewService(pool)}, true)
	check(err)
	interactive.NewService(pool, messages, chats, logger, interactive.DefaultLimits())
	triggers := agenttrigger.NewService(pool, logger)
	server := httptest.NewServer(NewHandler(logger, "", pool.Ping, Dependencies{Identity: identities, Agents: agents, Chats: chats, Messages: messages, AgentRuns: agentrun.NewService(pool), AgentTools: tools, AgentTriggers: triggers}))
	defer server.Close()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	go triggers.Run(ctx, 100*time.Millisecond)
	var owner identity.Tokens
	e2eRequest(t, server.Client(), "POST", server.URL+"/api/v1/bootstrap", "", map[string]any{"organization_name": "Synthetic", "organization_slug": "synthetic", "display_name": "Owner", "handle": "owner", "email": "owner@example.test", "password": "synthetic owner passphrase", "timezone": "UTC"}, 201, &owner)
	var capabilities struct {
		Protocol int      `json:"protocol"`
		Features []string `json:"features"`
	}
	e2eRequest(t, server.Client(), "GET", server.URL+"/api/v1/agent-runtime/capabilities", owner.AccessToken, nil, 200, &capabilities)
	if capabilities.Protocol != 1 || len(capabilities.Features) != 6 {
		t.Fatalf("capabilities mismatch: %+v", capabilities)
	}
	e2eRequest(t, server.Client(), "GET", server.URL+"/api/v1/agent-runtime/capabilities", "", nil, 401, nil)
	var group, direct chat.Chat
	req := func(method, path, key string, input any, status int, out any) {
		t.Helper()
		e2eRequest(t, server.Client(), method, server.URL+"/api/v1"+path, key, input, status, out)
	}
	req("POST", "/chats", owner.AccessToken, map[string]any{"kind": "group", "visibility": "private", "name": "Synthetic", "member_ids": []string{}}, 201, &group)
	var external agent.Agent
	req("POST", "/agents", owner.AccessToken, map[string]any{"kind": "external", "recipe": "custom", "display_name": "External", "handle": "external", "enabled": false, "endpoint_url": "http://127.0.0.1", "allowed_scopes": []string{"runtime:execute", "messages:write", "reactions:write"}, "chat_ids": []string{group.ID}}, 201, &external)
	var key agent.CreatedAPIKey
	req("POST", "/agents/"+external.ID+"/keys", owner.AccessToken, map[string]any{"name": "synthetic", "scopes": []string{"runtime:execute", "messages:write", "reactions:write"}, "rate_limit_per_minute": 1000}, 201, &key)
	req("POST", "/chats", owner.AccessToken, map[string]any{"kind": "direct", "visibility": "private", "member_ids": []string{external.ID}}, 201, &direct)
	req("PATCH", "/agents/"+external.ID, owner.AccessToken, map[string]any{"chat_ids": []string{group.ID, direct.ID}}, 200, &external)
	req("POST", "/agents/"+external.ID+"/publish", owner.AccessToken, map[string]any{}, 200, &external)
	for _, rule := range []map[string]any{{"type": "mention", "config": map[string]any{"chat_id": group.ID}, "enabled": true}, {"type": "every_message", "config": map[string]any{"chat_id": direct.ID}, "enabled": true}} {
		req("POST", "/agents/"+external.ID+"/triggers", owner.AccessToken, rule, 201, nil)
	}
	req("PATCH", "/agents/"+external.ID, owner.AccessToken, map[string]any{"enabled": true}, 200, &external)
	for _, c := range []struct {
		chat   string
		thread bool
		legacy bool
	}{{group.ID, true, false}, {group.ID, false, true}, {direct.ID, false, false}} {
		var source message.Message
		mentions := []string{}
		if c.chat == group.ID {
			mentions = []string{external.ID}
		}
		req("POST", "/chats/"+c.chat+"/messages", owner.AccessToken, map[string]any{"client_msg_id": uuid.NewString(), "body": "Synthetic question", "body_format": "plain", "mentioned_actor_ids": mentions, "file_ids": []string{}}, 201, &source)
		check(triggers.DispatchEvents(t.Context()))
		var run agentrun.ClaimedRun
		req("POST", "/agent-runtime/runs/claim", key.Secret, map[string]any{"worker_id": uuid.NewString(), "agent_kind": "external", "lease_seconds": 90}, 200, &run)
		path := "/chats/" + c.chat + "/agent-progress?message_id=" + source.ID
		var first time.Time
		check := func(state string, read bool) {
			t.Helper()
			var items []agentrun.MessageProgress
			req("GET", path, owner.AccessToken, nil, 200, &items)
			if len(items) != 1 || items[0].ActorID != external.ID || items[0].MessageID != source.ID || items[0].State != state || (items[0].ReadAt != nil) != read {
				t.Fatalf("expected %s, got %+v", state, items)
			}
			if read {
				if !first.IsZero() && !items[0].ReadAt.Equal(first) {
					t.Fatal("read time changed")
				}
				first = *items[0].ReadAt
			}
		}
		check("queued", false)
		req("GET", path, key.Secret, nil, 403, nil)
		heartbeat := "/agent-runtime/runs/" + run.ID + "/heartbeat"
		req("POST", heartbeat, key.Secret, map[string]any{"lease_token": uuid.NewString(), "work_phase": "thinking"}, 409, nil)
		req("POST", heartbeat, key.Secret, map[string]any{"lease_token": run.LeaseToken, "work_phase": "invalid"}, 422, nil)
		check("queued", false)
		for _, phase := range []string{"thinking", "tool"} {
			req("POST", heartbeat, key.Secret, map[string]any{"lease_token": run.LeaseToken, "work_phase": phase}, 200, nil)
			check(phase, true)
		}
		var other []agentrun.MessageProgress
		req("GET", "/chats/"+uuid.NewString()+"/agent-progress?message_id="+source.ID, owner.AccessToken, nil, 200, &other)
		if len(other) != 0 {
			t.Fatal("cross chat receipt")
		}
		var reply message.Message
		req("POST", "/agent-runtime/runs/"+run.ID+"/publish", key.Secret, map[string]any{"lease_token": run.LeaseToken, "client_msg_id": uuid.NewString(), "body": "Synthetic answer", "body_format": "plain", "mentioned_actor_ids": []string{}, "file_ids": []string{}, "reply_in_source_thread": !c.legacy}, 200, &reply)
		if c.thread && (reply.ThreadRootID == nil || *reply.ThreadRootID != source.ID) {
			t.Fatalf("group root not derived")
		}
		if !c.thread && reply.ThreadRootID != nil {
			t.Fatalf("legacy/direct timeline changed")
		}
		req("POST", "/agent-runtime/runs/"+run.ID+"/complete", key.Secret, map[string]any{"lease_token": run.LeaseToken, "result_summary": map[string]string{"action": "reply"}}, 200, nil)
		check("replied", true)
		var details struct {
			Receipts []message.Receipt `json:"receipts"`
		}
		req("GET", "/messages/"+source.ID+"/receipts", owner.AccessToken, nil, 200, &details)
		if len(details.Receipts) != 1 || details.Receipts[0].ActorID != external.ID {
			t.Fatal("missing receipt")
		}
	}
}
