package message

import (
	"errors"
	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/password"
	"github.com/comamessenger/comamessenger/core/internal/testdb"
	"testing"
	"time"
)

func TestSafetyAndAccountDeletion(t *testing.T) {
	pool := testdb.New(t)
	ctx := t.Context()
	f := seedFixture(t, pool)
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	exec := func(q string, args ...any) { t.Helper(); _, err := pool.Exec(ctx, q, args...); check(err) }
	h, err := password.NewHasher(password.Params{MemoryKiB: 19456, Iterations: 2, Parallelism: 1})
	check(err)
	const pw = "test-only-random-password"
	hash, err := h.Hash(pw)
	check(err)
	ids, err := identity.NewService(identity.NewRepository(pool), h, nil, time.Hour, time.Hour, "", true)
	check(err)
	m := NewService(pool, 65536, 100, nil)
	org, owner, member := f.owner.OrgID, f.owner.ActorID, f.member.ActorID
	ownSession, session, dm := mustID(t), mustID(t), mustID(t)
	for _, p := range []struct{ who, sid string }{{owner, ownSession}, {member, session}} {
		exec(`INSERT INTO users(org_id,actor_id,email,password_hash) VALUES($1,$2,$3,$4)`, org, p.who, p.who+"@example.test", hash)
		exec(`INSERT INTO sessions(org_id,id,actor_id,family_id,refresh_hash,expires_at) VALUES($1,$2,$3,gen_random_uuid(),decode(md5(random()::text)||md5(random()::text),'hex'),now()+interval '1 hour')`, org, p.sid, p.who)
	}
	exec(`INSERT INTO chats(id,org_id,kind,visibility,direct_pair_key,created_by) VALUES($1,$2,'direct','private','pair',$3)`, dm, org, owner)
	exec(`INSERT INTO chat_members(org_id,chat_id,actor_id,role) VALUES($1,$2,$3,'member'),($1,$2,$4,'member')`, org, dm, owner, member)
	send := func(who identity.User, chat string) (Message, error) {
		v, _, err := m.Create(ctx, who, chat, CreateInput{ClientMsgID: mustID(t), Body: "private text", BodyFormat: "plain"})
		return v, err
	}
	private, err := send(f.owner, dm)
	check(err)
	if err = ids.ReportAbuse(ctx, f.moderator, identity.ReportInput{Target: owner, Message: &private.ID, Reason: "abuse"}); !errors.Is(err, identity.ErrNotFound) {
		t.Fatal("non-member reported message", err)
	}
	for i := 0; i < 2; i++ {
		check(ids.ReportAbuse(ctx, f.member, identity.ReportInput{Target: owner, Message: &private.ID, Reason: "abuse"}))
	}
	if _, err = ids.Reports(ctx, f.member); !errors.Is(err, identity.ErrForbidden) {
		t.Fatal("member reviewed reports", err)
	}
	reports, err := ids.Reports(ctx, f.moderator)
	check(err)
	if len(reports) != 1 || reports[0].Excerpt != "private text" {
		t.Fatal(reports)
	}
	check(ids.ResolveReport(ctx, f.moderator, reports[0].ID))
	check(ids.Block(ctx, f.member, owner, true))
	for _, who := range []identity.User{f.member, f.owner} {
		if _, err = send(who, dm); !errors.Is(err, ErrForbidden) {
			t.Fatal("direct allowed", err)
		}
	}
	if _, _, err = m.PutReaction(ctx, f.member, private.ID, "👍"); !errors.Is(err, ErrForbidden) {
		t.Fatal("reaction allowed", err)
	}
	post, err := send(f.member, f.groupID)
	check(err)
	if _, _, err = m.Forward(ctx, f.member, post.ID, ForwardInput{ChatID: dm, ClientMsgID: mustID(t)}); !errors.Is(err, ErrForbidden) {
		t.Fatal("forward allowed", err)
	}
	state, err := ids.Safety(ctx, f.member)
	check(err)
	if len(state.Blocked) != 1 || state.Accepted || state.AIAllowed {
		t.Fatal(state)
	}
	check(ids.Block(ctx, f.member, owner, false))
	_, err = send(f.member, dm)
	check(err)
	if err = ids.Consent(ctx, f.member, identity.ConsentInput{Version: identity.TermsVersion}); !identity.IsValidationError(err) {
		t.Fatal(err)
	}
	no := false
	check(ids.Consent(ctx, f.member, identity.ConsentInput{Version: identity.TermsVersion, AIAllowed: &no}))
	state, err = ids.Safety(ctx, f.member)
	check(err)
	if !state.Accepted || state.AIAllowed || len(state.Blocked) != 0 {
		t.Fatal(state)
	}
	if _, err = ids.DeleteAccount(ctx, f.owner, ownSession, pw); !errors.Is(err, identity.ErrTransferOwnership) {
		t.Fatal("owner deleted", err)
	}
	if _, err = ids.DeleteAccount(ctx, f.member, session, "incorrect"); !errors.Is(err, identity.ErrReauthentication) {
		t.Fatal("password not checked", err)
	}
	if _, err = ids.DeleteAccount(ctx, f.member, ownSession, pw); !errors.Is(err, identity.ErrReauthentication) {
		t.Fatal("session not checked", err)
	}
	revoked, err := ids.DeleteAccount(ctx, f.member, session, pw)
	check(err)
	if len(revoked) != 1 || revoked[0] != session {
		t.Fatal(revoked)
	}
	for _, table := range []string{"users", "sessions", "account_consents", "chat_members"} {
		assertCount(t, pool, `SELECT count(*) FROM `+table+` WHERE actor_id=$1`, 0, member)
	}
	assertCount(t, pool, `SELECT count(*) FROM messages WHERE id=$1 AND body='' AND deleted_at IS NOT NULL`, 1, post.ID)
	assertCount(t, pool, `SELECT count(*) FROM events WHERE subject_id=$1 AND type='message.deleted'`, 1, post.ID)
	assertCount(t, pool, `SELECT count(*) FROM messages WHERE id=$1 AND body='private text'`, 1, private.ID)
}
