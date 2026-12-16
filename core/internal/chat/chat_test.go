package chat

import (
	"context"
	"errors"
	"testing"

	"github.com/comamessenger/comamessenger/core/internal/id"
	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/permission"
	"github.com/comamessenger/comamessenger/core/internal/testdb"
)

func TestWorkspaceChatModeratorManagesNonOwnedChats(t *testing.T) {
	pool := testdb.New(t)
	ctx := context.Background()
	orgID := chatTestID(t)
	workspaceOwnerID := chatTestID(t)
	chatOwnerID := chatTestID(t)
	moderatorID := chatTestID(t)
	adminID := chatTestID(t)
	targetID := chatTestID(t)
	groupID := chatTestID(t)
	directID := chatTestID(t)

	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `INSERT INTO organizations(id,name,slug) VALUES($1,'Moderation','moderation')`, orgID); err != nil {
		t.Fatal(err)
	}
	actors := []struct {
		id, role, handle string
	}{
		{workspaceOwnerID, "owner", "workspace-owner"},
		{chatOwnerID, "member", "chat-owner"},
		{moderatorID, "admin", "moderator"},
		{adminID, "admin", "plain-admin"},
		{targetID, "member", "target-member"},
	}
	for _, actor := range actors {
		if _, err := tx.Exec(ctx, `
			INSERT INTO actors(id,org_id,type,org_role,display_name,handle)
			VALUES($1,$2,'user',$3,$4,$5)`, actor.id, orgID, actor.role, actor.handle, actor.handle); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO actor_permissions(org_id,actor_id,permission,granted_by)
		VALUES($1,$2,'chats.moderate',$3)`, orgID, moderatorID, workspaceOwnerID); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO chats(id,org_id,kind,visibility,name,direct_pair_key,created_by)
		VALUES($1,$2,'group','private','Private group',NULL,$3),
		      ($4,$2,'direct','private',NULL,$5,$3)`,
		groupID, orgID, chatOwnerID, directID, chatOwnerID+":"+targetID); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO chat_members(chat_id,actor_id,org_id,role)
		VALUES($1,$2,$3,'owner'),($4,$2,$3,'member'),($4,$5,$3,'member')`,
		groupID, chatOwnerID, orgID, directID, targetID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}

	service := NewService(pool)
	moderator := identity.User{
		ActorID: moderatorID, OrgID: orgID, OrgRole: "admin", Status: "active",
		Permissions: []permission.Code{permission.ChatsModerate},
	}
	plainAdmin := identity.User{ActorID: adminID, OrgID: orgID, OrgRole: "admin", Status: "active", Permissions: []permission.Code{}}

	if _, err := service.ListMembers(ctx, plainAdmin, groupID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("plain admin ListMembers() error = %v, want ErrNotFound", err)
	}
	if err := service.Archive(ctx, plainAdmin, groupID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("plain admin Archive() error = %v, want ErrNotFound", err)
	}
	// Administrators inherit management only in chats they actually joined.
	title, topic, visibility := "Renamed", "Description", "public"
	patch := UpdateInput{Name: &title, Topic: &topic, Visibility: &visibility}
	if _, err := service.Update(ctx, plainAdmin, groupID, patch); !errors.Is(err, ErrNotFound) {
		t.Fatalf("admin outside private group: %v", err)
	}
	t.Run("registry and explicit entry", func(t *testing.T) {
		owner := identity.User{OrgID: orgID, ActorID: workspaceOwnerID, OrgRole: "owner"}
		if _, err := service.AddMember(ctx, moderator, groupID, MemberInput{ActorID: moderatorID}); !errors.Is(err, ErrForbidden) {
			t.Fatalf("moderator self-add: %v", err)
		}
		for _, u := range []identity.User{moderator, plainAdmin} {
			if _, err := service.Registry(ctx, u); !errors.Is(err, ErrForbidden) {
				t.Fatalf("access without grant: %v", err)
			}
			if _, err := service.AdminJoin(ctx, u, groupID); !errors.Is(err, ErrForbidden) {
				t.Fatalf("join without grant: %v", err)
			}
		}
		if _, err := pool.Exec(ctx, "INSERT INTO actor_permissions(org_id,actor_id,permission,granted_by) VALUES($1,$2,'chats.access',$3)", orgID, adminID, workspaceOwnerID); err != nil {
			t.Fatal(err)
		}
		for _, u := range []identity.User{owner, plainAdmin} {
			list, err := service.Registry(ctx, u)
			if err != nil || len(list) != 1 || list[0].ID != groupID || list[0].Owner != "chat-owner" || list[0].Joined || list[0].MemberCount != 1 {
				t.Fatalf("registry: %+v %v", list, err)
			}
			if _, err := service.Get(ctx, u, groupID); !errors.Is(err, ErrNotFound) {
				t.Fatalf("read before join: %v", err)
			}
			if _, err := service.Join(ctx, u, groupID); !errors.Is(err, ErrNotFound) {
				t.Fatalf("normal private join: %v", err)
			}
			if _, err := service.AdminJoin(ctx, u, directID); !errors.Is(err, ErrNotFound) {
				t.Fatalf("direct: %v", err)
			}
		}
		for range 2 {
			got, err := service.AdminJoin(ctx, plainAdmin, groupID)
			if err != nil || got.Role != "member" {
				t.Fatalf("explicit join: %+v %v", got, err)
			}
		}
		var audits, jobs int
		err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM audit_log WHERE org_id=$1 AND target_id=$2 AND actor_id=$3 AND action='chat.admin_join'),
		(SELECT count(*) FROM events e JOIN notification_jobs j ON j.org_id=e.org_id AND j.event_seq=e.seq
		WHERE e.org_id=$1 AND e.chat_id=$2 AND e.actor_id=$3 AND e.type='member.joined' AND e.data->>'admin_entry'='true')`, orgID, groupID, adminID).Scan(&audits, &jobs)
		if err != nil || audits != 1 || jobs != 1 {
			t.Fatalf("audits=%d jobs=%d err=%v", audits, jobs, err)
		}
		if _, err := pool.Exec(ctx, "DELETE FROM actor_permissions WHERE actor_id=$1", adminID); err != nil {
			t.Fatal(err)
		}
		plainAdmin.Permissions = []permission.Code{permission.ChatsAccess}
		if _, err := service.AdminJoin(ctx, plainAdmin, groupID); !errors.Is(err, ErrForbidden) {
			t.Fatalf("stale grant: %v", err)
		}
		plainAdmin.Permissions = nil
	})
	if _, err := pool.Exec(ctx, `INSERT INTO chat_members(chat_id,actor_id,org_id,role)
		VALUES ($1,$2,$3,'member')`, groupID, workspaceOwnerID, orgID); err != nil {
		t.Fatal(err)
	}
	workspaceOwner := identity.User{ActorID: workspaceOwnerID, OrgID: orgID, OrgRole: "owner", Status: "active"}
	for _, user := range []identity.User{plainAdmin, workspaceOwner} {
		got, err := service.Update(ctx, user, groupID, patch)
		if err != nil || got.Role != "member" || got.DisplayName != title || got.Topic != topic || got.Visibility != visibility {
			t.Fatalf("%s edit = %+v, %v", user.OrgRole, got, err)
		}
		if err := service.RemoveMember(ctx, user, groupID, chatOwnerID); !errors.Is(err, ErrForbidden) {
			t.Fatalf("remove chat owner: %v", err)
		}
		if _, err := service.UpdateMember(ctx, user, groupID, user.ActorID, UpdateMemberInput{Role: "owner"}); !errors.Is(err, ErrForbidden) {
			t.Fatalf("claim ownership: %v", err)
		}
	}
	if _, err := service.AddMember(ctx, plainAdmin, groupID, MemberInput{ActorID: targetID}); err != nil {
		t.Fatal(err)
	}
	member := identity.User{ActorID: targetID, OrgID: orgID, OrgRole: "member", Status: "active"}
	if _, err := service.Update(ctx, member, groupID, patch); !errors.Is(err, ErrForbidden) {
		t.Fatalf("regular member edit: %v", err)
	}
	if _, err := service.UpdateMember(ctx, plainAdmin, groupID, targetID, UpdateMemberInput{Role: "admin"}); err != nil {
		t.Fatal(err)
	}
	if err := service.RemoveMember(ctx, plainAdmin, groupID, targetID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE actors SET org_role = 'member' WHERE id = $1`, adminID); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Update(ctx, plainAdmin, groupID, patch); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale workspace role: %v", err)
	}
	members, err := service.ListMembers(ctx, moderator, groupID)
	if err != nil || len(members) != 3 {
		t.Fatalf("moderator ListMembers() = %+v, %v", members, err)
	}
	if _, err := service.AddMember(ctx, moderator, groupID, MemberInput{ActorID: targetID, Role: "owner"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator AddMember(owner) error = %v, want ErrForbidden", err)
	}
	added, err := service.AddMember(ctx, moderator, groupID, MemberInput{ActorID: targetID, Role: "member"})
	if err != nil || added.Role != "member" {
		t.Fatalf("moderator AddMember() = %+v, %v", added, err)
	}
	updated, err := service.UpdateMember(ctx, moderator, groupID, targetID, UpdateMemberInput{Role: "admin"})
	if err != nil || updated.Role != "admin" {
		t.Fatalf("moderator UpdateMember() = %+v, %v", updated, err)
	}
	if _, err := service.UpdateMember(ctx, moderator, groupID, chatOwnerID, UpdateMemberInput{Role: "member"}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator UpdateMember(chat owner) error = %v, want ErrForbidden", err)
	}
	if err := service.RemoveMember(ctx, moderator, groupID, chatOwnerID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("moderator RemoveMember(chat owner) error = %v, want ErrForbidden", err)
	}
	if err := service.RemoveMember(ctx, moderator, groupID, targetID); err != nil {
		t.Fatalf("moderator RemoveMember() error = %v", err)
	}
	if err := service.Archive(ctx, moderator, directID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("moderator Archive(direct) error = %v, want ErrNotFound", err)
	}
	if err := service.Archive(ctx, moderator, groupID); err != nil {
		t.Fatalf("moderator Archive(group) error = %v", err)
	}
	t.Run("archive respects membership and separate restoration permission", func(t *testing.T) {
		member := identity.User{OrgID: orgID, ActorID: chatOwnerID, OrgRole: "member"}
		list, err := service.Archived(ctx, member)
		if err != nil || len(list) != 1 || !list[0].Archived || !list[0].Joined || list[0].ID != groupID {
			t.Fatalf("archive for member: %+v %v", list, err)
		}
		if list, err := service.Archived(ctx, identity.User{ActorID: targetID, OrgID: orgID}); err != nil || len(list) != 0 {
			t.Fatalf("removed before archive: %+v %v", list, err)
		}
		if list, err := service.Archived(ctx, moderator); err != nil || len(list) != 0 {
			t.Fatalf("outsider: %+v %v", list, err)
		}
		for _, u := range []identity.User{member, moderator, plainAdmin} {
			if err := service.Restore(ctx, u, groupID); !errors.Is(err, ErrForbidden) {
				t.Fatalf("restore without grant: %v", err)
			}
		}
		if err := service.Restore(ctx, workspaceOwner, groupID); err != nil {
			t.Fatal(err)
		}
		if err := service.Restore(ctx, workspaceOwner, groupID); !errors.Is(err, ErrConflict) {
			t.Fatalf("double restore: %v", err)
		}
		if err := service.Restore(ctx, workspaceOwner, directID); !errors.Is(err, ErrConflict) {
			t.Fatalf("direct: %v", err)
		}
		if list, err := service.Archived(ctx, member); err != nil || len(list) != 0 {
			t.Fatalf("restored in archive: %+v %v", list, err)
		}
		if err := service.Archive(ctx, workspaceOwner, groupID); err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, "INSERT INTO actor_permissions(org_id,actor_id,permission,granted_by) VALUES($1,$2,'chats.access',$3)", orgID, moderatorID, workspaceOwnerID); err != nil {
			t.Fatal(err)
		}
		if err := service.Restore(ctx, moderator, groupID); err != nil {
			t.Fatal(err)
		}
		if _, err := service.Get(ctx, moderator, groupID); !errors.Is(err, ErrNotFound) {
			t.Fatalf("restore gave membership: %v", err)
		}
		var n int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_log WHERE target_id=$1 AND action='chat.restore'", groupID).Scan(&n); err != nil || n != 2 {
			t.Fatalf("restore audit: %d %v", n, err)
		}
	})
	var auditCount int
	if err := pool.QueryRow(ctx, `
		SELECT count(*) FROM audit_log
		WHERE org_id=$1 AND actor_id=$2
		  AND action IN ('chat.member.add','chat.member.update','chat.member.remove','chat.archive')`,
		orgID, moderatorID).Scan(&auditCount); err != nil {
		t.Fatal(err)
	}
	if auditCount != 4 {
		t.Fatalf("moderation audit event count = %d, want 4", auditCount)
	}
}

func chatTestID(t *testing.T) string {
	t.Helper()
	value, err := id.New()
	if err != nil {
		t.Fatal(err)
	}
	return value
}
