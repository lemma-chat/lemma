package chat

import (
	"errors"
	"testing"

	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/testdb"
)

func TestDiscoveryDoesNotJoinOrCreateChats(t *testing.T) {
	ctx := t.Context()
	pool := testdb.New(t)
	service := NewService(pool)
	org := chatTestID(t)
	owner := identity.User{OrgID: org, ActorID: chatTestID(t), OrgRole: "owner", Status: "active"}
	viewer := identity.User{OrgID: org, ActorID: chatTestID(t), OrgRole: "member", Status: "active"}
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec("INSERT INTO organizations(id,name,slug) VALUES($1,'Directory','directory')", org)
	blocked, blocker := chatTestID(t), chatTestID(t)
	exec(`INSERT INTO actors(id,org_id,type,org_role,display_name,handle,status) VALUES
 ($2,$1,'user','owner','Elena','elena','active'),
 ($3,$1,'user','member','Me','me','active'),
 ($4,$1,'user','member','Hidden','hidden','deactivated'),
 ($5,$1,'agent','member','Bot','bot','active'),
 ($6,$1,'user','member','Blocked','blocked','active'),
 ($7,$1,'user','member','Blocker','blocker','active')`, org, owner.ActorID, viewer.ActorID, chatTestID(t), chatTestID(t), blocked, blocker)
	exec("INSERT INTO users(actor_id,org_id,email,password_hash) SELECT id,org_id,handle || '@example.test','unused' FROM actors WHERE org_id=$1 AND type='user'", org)
	exec("INSERT INTO actor_blocks(org_id,actor_id,blocked_id) VALUES ($1,$2,$3),($1,$4,$2)", org, viewer.ActorID, blocked, blocker)
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	people, err := service.DiscoverPeople(ctx, viewer)
	if err != nil || len(people) != 1 || people[0].ActorID != owner.ActorID || people[0].JoinedAt.IsZero() || people[0].Handle != "elena" {
		t.Fatalf("unexpected people: %+v %v", people, err)
	}
	create := func(kind, visibility string) Chat {
		t.Helper()
		c, err := service.Create(ctx, owner, CreateInput{Kind: kind, Visibility: visibility, Name: kind + " " + visibility})
		if err != nil {
			t.Fatal(err)
		}
		return c
	}
	group := create("group", "public")
	channel := create("channel", "public")
	private := create("group", "private")
	check := func(want int) {
		t.Helper()
		rows, err := service.Discover(ctx, viewer)
		if err != nil || len(rows) != want {
			t.Fatalf("want %d discoverable chats, got %+v %v", want, rows, err)
		}
		for _, row := range rows {
			if !row.Empty {
				t.Fatal("new chat should be empty")
			}
			if row.ID != group.ID && row.ID != channel.ID {
				t.Fatalf("unexpected chat: %s", row.ID)
			}
		}
	}
	check(2)
	if chats, err := service.List(ctx, viewer); err != nil || len(chats) != 0 {
		t.Fatalf("unexpected memberships: %+v %v", chats, err)
	}
	if _, err := service.Join(ctx, viewer, private.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("private join: %v", err)
	}
	if _, err := service.Join(ctx, viewer, group.ID); err != nil {
		t.Fatal(err)
	}
	check(1)
	if err := service.Archive(ctx, owner, channel.ID); err != nil {
		t.Fatal(err)
	}
	check(0)
	var signals int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM events WHERE type='directory.updated' AND org_id=$1 AND chat_id IS NULL AND actor_id IS NULL AND data='{}'::jsonb`, org).Scan(&signals); err != nil || signals != 3 {
		t.Fatalf("expected only anonymous signals for public create and archive, got %d %v", signals, err)
	}
}
