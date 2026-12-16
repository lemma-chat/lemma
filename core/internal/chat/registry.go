package chat

import (
	"context"
	"errors"

	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/comamessenger/comamessenger/core/internal/permission"
	"github.com/jackc/pgx/v5"
)

// RegistryEntry intentionally has no topic, message preview, files or member list.
type RegistryEntry struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Kind        string `json:"kind"`
	Visibility  string `json:"visibility"`
	Owner       string `json:"owner"`
	MemberCount int    `json:"member_count"`
	Joined      bool   `json:"joined"`
	Archived    bool   `json:"archived"`
}

func requireChatAccess(ctx context.Context, tx pgx.Tx, user identity.User) error {
	// Lock the actor before reading grants. An owner may be revoking this
	// permission concurrently under the same row lock.
	var role string
	err := tx.QueryRow(ctx, `
		SELECT org_role FROM actors
		WHERE org_id=$1 AND id=$2 AND type='user' AND status='active' AND deleted_at IS NULL
		FOR SHARE`, user.OrgID, user.ActorID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrForbidden
	}
	if err != nil || role == "owner" {
		return err
	}
	if role != "admin" {
		return ErrForbidden
	}
	var granted bool
	err = tx.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM actor_permissions
		WHERE org_id=$1 AND actor_id=$2 AND permission=$3)`, user.OrgID, user.ActorID, permission.ChatsAccess).Scan(&granted)
	if err == nil && !granted {
		return ErrForbidden
	}
	return err
}

func (s *Service) Registry(ctx context.Context, user identity.User) ([]RegistryEntry, error) {
	return s.registry(ctx, user, false)
}

func (s *Service) Archived(ctx context.Context, user identity.User) ([]RegistryEntry, error) {
	return s.registry(ctx, user, true)
}

func (s *Service) registry(ctx context.Context, user identity.User, ownArchive bool) ([]RegistryEntry, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if !ownArchive {
		if err := requireChatAccess(ctx, tx, user); err != nil {
			return nil, err
		}
	}
	rows, err := tx.Query(ctx, `
		SELECT c.id, c.name, c.kind, c.visibility, COALESCE(max(a.display_name), ''), count(cm.actor_id),
		       COALESCE(bool_or(cm.actor_id=$2), false), c.archived_at IS NOT NULL
		FROM chats c
		LEFT JOIN chat_members cm ON cm.org_id=c.org_id AND cm.chat_id=c.id
		LEFT JOIN actors a ON cm.role='owner' AND a.org_id=c.org_id AND a.id=cm.actor_id
		WHERE c.org_id=$1 AND c.kind IN ('group','channel')
		  AND (NOT $3::boolean OR (c.archived_at IS NOT NULL AND EXISTS (
			SELECT 1 FROM chat_members mine
			JOIN actors viewer ON viewer.org_id=mine.org_id AND viewer.id=mine.actor_id
			WHERE mine.org_id=c.org_id AND mine.chat_id=c.id AND mine.actor_id=$2
			  AND viewer.type='user' AND viewer.status='active' AND viewer.deleted_at IS NULL
		  )))
		 GROUP BY c.id ORDER BY c.archived_at IS NOT NULL, lower(c.name), c.id`, user.OrgID, user.ActorID, ownArchive)
	if err != nil {
		return nil, err
	}
	entries, err := pgx.CollectRows(rows, pgx.RowToStructByPos[RegistryEntry])
	if err != nil {
		return nil, err
	}
	return entries, tx.Commit(ctx)
}

// AdminJoin is intentionally separate from the ordinary public join route.
func (s *Service) AdminJoin(ctx context.Context, user identity.User, chatID string) (Chat, error) {
	return s.join(ctx, user, chatID, true)
}
