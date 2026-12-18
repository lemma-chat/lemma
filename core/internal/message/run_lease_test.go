package message

import (
	"errors"
	"testing"

	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/testdb"
)

func TestImmediateRuntimeWritesRejectStaleLease(t *testing.T) {
	pool := testdb.New(t)
	f := seedFixture(t, pool)
	s := NewService(pool, 65536, 100, nil)
	actor, run, token := mustID(t), mustID(t), mustID(t)
	for _, q := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO actors(id,org_id,type,org_role,display_name,handle) VALUES($1,$2,'agent','member','Synthetic','synthetic')`, []any{actor, f.owner.OrgID}},
		{`INSERT INTO agents(actor_id,org_id,owner_actor_id,kind,enabled) VALUES($1,$2,$3,'external',true)`, []any{actor, f.owner.OrgID, f.owner.ActorID}},
		{`INSERT INTO chat_members(chat_id,org_id,actor_id,role) VALUES($1,$2,$3,'member')`, []any{f.groupID, f.owner.OrgID, actor}},
		{`INSERT INTO agent_runs(id,org_id,agent_id,chat_id,correlation_id,status,lease_token,lease_expires_at,timeout_at,started_at) VALUES($1,$2,$3,$4,gen_random_uuid(),'running',$5,now()+interval '90 seconds',now()+interval '5 minutes',now())`, []any{run, f.owner.OrgID, actor, f.groupID, token}},
	} {
		if _, err := pool.Exec(t.Context(), q.sql, q.args...); err != nil {
			t.Fatal(err)
		}
	}
	source, _, err := s.Create(t.Context(), f.owner, f.groupID, CreateInput{ClientMsgID: mustID(t), Body: "Synthetic source", BodyFormat: "plain"})
	if err != nil {
		t.Fatal(err)
	}
	agent := identity.User{ActorID: actor, OrgID: f.owner.OrgID, OrgRole: "member"}
	for _, state := range []string{"lease_expires_at=now()-interval '1 second'", "lease_token=gen_random_uuid()", "cancel_requested_at=now()", "timeout_at=now()-interval '1 second'"} {
		if _, err := pool.Exec(t.Context(), `UPDATE agent_runs SET lease_token=$2,lease_expires_at=now()+interval '90 seconds',timeout_at=now()+interval '5 minutes',cancel_requested_at=NULL WHERE id=$1`, run, token); err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(t.Context(), `UPDATE agent_runs SET `+state+` WHERE id=$1`, run); err != nil {
			t.Fatal(err)
		}
		ctx := WithAgentRunLease(t.Context(), run, token)
		if _, _, err := s.PutReaction(ctx, agent, source.ID, "👍"); !errors.Is(err, ErrForbidden) {
			t.Fatalf("reaction after %s: %v", state, err)
		}
		if _, _, err := s.CreateFinalForAgentRun(ctx, agent, f.groupID, CreateInput{ClientMsgID: mustID(t), Body: "stale", BodyFormat: "plain"}, AgentProvenance{RunID: run}); !errors.Is(err, ErrForbidden) {
			t.Fatalf("publish after %s: %v", state, err)
		}
	}
}
