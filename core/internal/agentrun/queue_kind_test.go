package agentrun_test

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/comamessenger/comamessenger/core/internal/agent"
	"github.com/comamessenger/comamessenger/core/internal/agentrun"
	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/testdb"
)

func TestBuiltinQueueFilterAndLegacyClaims(t *testing.T) {
	pool := testdb.New(t)
	seedRunWorkerModel(t, pool)
	owner := identity.User{ActorID: runTestOwnerID, OrgID: runTestOrgID, OrgRole: "owner"}
	agents := agent.NewService(pool)
	runs := agentrun.NewService(pool)
	ext, err := agents.Create(t.Context(), owner, agent.CreateInput{DisplayName: "External", Handle: "external", Kind: "external", EndpointURL: "http://127.0.0.1", Recipe: "custom", ChatIDs: []string{runTestChatID}, AllowedScopes: []agent.Scope{agent.ScopeRuntimeExecute}})
	if err != nil {
		t.Fatal(err)
	}
	extKey, err := agents.CreateKey(t.Context(), owner, ext.ID, agent.CreateKeyInput{Name: "dedicated", RateLimitPerMinute: 1000, Scopes: []agent.Scope{agent.ScopeRuntimeExecute}})
	if err != nil {
		t.Fatal(err)
	}
	yes := true
	if _, err = agents.Update(t.Context(), owner, ext.ID, agent.UpdateInput{Enabled: &yes}); err != nil {
		t.Fatal(err)
	}
	builtin, err := agents.Create(t.Context(), owner, agent.CreateInput{DisplayName: "Builtin", Handle: "builtin", Kind: "builtin", Enabled: true, ChatIDs: []string{runTestChatID}, AllowedScopes: []agent.Scope{agent.ScopeRuntimeWorker}, Provider: "openai", Model: "test"})
	if err != nil {
		t.Fatal(err)
	}
	workerKey, err := agents.CreateKey(t.Context(), owner, builtin.ID, agent.CreateKeyInput{Name: "shared", RateLimitPerMinute: 1000, Scopes: []agent.Scope{agent.ScopeRuntimeWorker}})
	if err != nil {
		t.Fatal(err)
	}
	worker, workerAuth, err := agents.AuthenticateKey(t.Context(), workerKey.Secret)
	if err != nil {
		t.Fatal(err)
	}
	external, externalAuth, err := agents.AuthenticateKey(t.Context(), extKey.Secret)
	if err != nil {
		t.Fatal(err)
	}
	invoke := func(actor string) agentrun.Run {
		t.Helper()
		r, err := runs.Invoke(t.Context(), owner, actor, agentrun.InvokeInput{ChatID: runTestChatID, ClientRunID: mustRunID(t), Input: json.RawMessage(`{}`)})
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	extRun, builtinRun := invoke(ext.ID), invoke(builtin.ID)
	claimed, err := runs.ClaimForAgent(t.Context(), worker, workerAuth, agentrun.ClaimInput{WorkerID: mustRunID(t), AgentKind: "builtin"})
	if err != nil || claimed.ID != builtinRun.ID {
		t.Fatalf("builtin claim=%+v err=%v", claimed, err)
	}
	if _, err := runs.ClaimForAgent(t.Context(), external, externalAuth, agentrun.ClaimInput{WorkerID: mustRunID(t), AgentKind: "builtin"}); !errors.Is(err, agentrun.ErrNotFound) {
		t.Fatalf("dedicated key escaped filter: %v", err)
	}
	own, err := runs.ClaimForAgent(t.Context(), external, externalAuth, agentrun.ClaimInput{WorkerID: mustRunID(t), AgentKind: "external"})
	if err != nil || own.ID != extRun.ID {
		t.Fatalf("external claim=%+v err=%v", own, err)
	}
	_, err = runs.CompleteForAgent(t.Context(), external, externalAuth, own.ID, agentrun.RuntimeCompletion{LeaseToken: own.LeaseToken})
	if err != nil {
		t.Fatal(err)
	}
	legacyRun := invoke(ext.ID)
	legacy, err := runs.ClaimForAgent(t.Context(), worker, workerAuth, agentrun.ClaimInput{WorkerID: mustRunID(t)})
	if err != nil || legacy.ID != legacyRun.ID {
		t.Fatalf("legacy claim=%+v err=%v", legacy, err)
	}
}

func TestRunObserverCannotInspectNonmemberChat(t *testing.T) {
	pool := testdb.New(t)
	seedRunWorkerModel(t, pool)
	owner := identity.User{ActorID: runTestOwnerID, OrgID: runTestOrgID, OrgRole: "owner"}
	agents := agent.NewService(pool)
	runs := agentrun.NewService(pool)
	a, err := agents.Create(t.Context(), owner, agent.CreateInput{DisplayName: "Scoped", Handle: "scoped", Kind: "builtin", Enabled: true, ChatIDs: []string{runTestChatID}, Provider: "openai", Model: "test"})
	if err != nil {
		t.Fatal(err)
	}
	r, err := runs.Invoke(t.Context(), owner, a.ID, agentrun.InvokeInput{ChatID: runTestChatID, ClientRunID: mustRunID(t), Input: json.RawMessage(`{"private":"synthetic-canary"}`)})
	if err != nil {
		t.Fatal(err)
	}
	observer := identity.User{ActorID: mustRunID(t), OrgID: runTestOrgID, OrgRole: "owner"}
	if _, err := runs.Get(t.Context(), observer, r.ID); !errors.Is(err, agentrun.ErrNotFound) {
		t.Fatalf("private run readable: %v", err)
	}
	if _, err := runs.ToolCalls(t.Context(), observer, r.ID); !errors.Is(err, agentrun.ErrNotFound) {
		t.Fatalf("private trace readable: %v", err)
	}
	page, err := runs.List(t.Context(), observer, a.ID)
	if err != nil || len(page.Runs) != 0 {
		t.Fatalf("list leaked: %+v %v", page, err)
	}
	workspace, err := runs.ListWorkspace(t.Context(), observer, agentrun.WorkspaceRunsInput{})
	if err != nil || len(workspace.Runs) != 0 {
		t.Fatalf("workspace leaked: %+v %v", workspace, err)
	}
}
