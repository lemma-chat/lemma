package chat

import (
	"context"
	"time"

	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/jackc/pgx/v5"
)

// DirectoryPerson is a contact, not a chat member. No private presence,
// contact details, or conversation history are part of this projection.
type DirectoryPerson struct {
	ActorID       string    `json:"actor_id"`
	DisplayName   string    `json:"display_name"`
	Handle        string    `json:"handle"`
	AvatarVersion int64     `json:"avatar_version"`
	JoinedAt      time.Time `json:"joined_at"`
}

func (s *Service) DiscoverPeople(ctx context.Context, user identity.User) ([]DirectoryPerson, error) {
	rows, err := s.pool.Query(ctx, `
 SELECT a.id, a.display_name, a.handle::text, a.avatar_version, a.created_at
 FROM actors a
 WHERE a.org_id=$1 AND a.type='user' AND a.status='active' AND a.deleted_at IS NULL AND a.id<>$2
   AND EXISTS (SELECT 1 FROM actors viewer WHERE viewer.org_id=$1 AND viewer.id=$2
     AND viewer.type='user' AND viewer.status='active' AND viewer.deleted_at IS NULL)
   AND NOT EXISTS (SELECT 1 FROM actor_blocks b WHERE b.org_id=$1 AND
     ((b.actor_id=$2 AND b.blocked_id=a.id) OR (b.actor_id=a.id AND b.blocked_id=$2)))
 ORDER BY a.created_at DESC,a.id`, user.OrgID, user.ActorID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[DirectoryPerson])
}
