package agentrun

import (
	"context"
	"time"

	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/google/uuid"
)

// MessageProgress deliberately excludes run IDs, inputs, errors and tool data.
type MessageProgress struct {
	MessageID   string     `json:"message_id"`
	ActorID     string     `json:"actor_id"`
	FromActorID *string    `json:"from_actor_id,omitempty"`
	Depth       int        `json:"depth"`
	ReadAt      *time.Time `json:"read_at,omitempty"`
	ExpiresAt   time.Time  `json:"expires_at"`
	State       string     `json:"state"`
}

func (s *Service) MessageProgress(ctx context.Context, user identity.User, chatID string, ids []string) ([]MessageProgress, error) {
	if uuid.Validate(chatID) != nil || len(ids) == 0 || len(ids) > 50 {
		return nil, ErrInvalid
	}
	for _, id := range ids {
		if uuid.Validate(id) != nil {
			return nil, ErrInvalid
		}
	}
	// Follow only actual publication edges. Two parallel replies to a root
	// are siblings, even if one happens to have been published first.
	rows, err := s.pool.Query(ctx, `WITH RECURSIVE chain(origin,id,reply,depth,sender,agent) AS (
 SELECT m.id,r.id,r.published_message_id,0,NULL::uuid,r.agent_id
 FROM messages m JOIN agent_runs r ON r.org_id=m.org_id AND r.chat_id=m.chat_id AND r.source_message_id=m.id
 JOIN chat_members viewer ON viewer.org_id=m.org_id AND viewer.chat_id=m.chat_id AND viewer.actor_id=$3
 WHERE m.org_id=$1 AND m.chat_id=$2 AND m.actor_id=$3 AND m.id=ANY($4::uuid[]) AND m.deleted_at IS NULL
 AND r.requested_by=$3 AND NOT r.dry_run AND r.chain_depth=0
 UNION ALL
 SELECT c.origin,r.id,r.published_message_id,c.depth+1,c.agent,r.agent_id
 FROM chain c JOIN agent_runs r ON r.source_message_id=c.reply AND r.org_id=$1 AND r.chat_id=$2
 JOIN messages m ON m.org_id=$1 AND m.chat_id=$2 AND m.id=c.reply AND m.actor_id=c.agent AND m.deleted_at IS NULL
 WHERE c.depth<2 AND r.requested_by=c.agent AND r.chain_depth=c.depth+1 AND NOT r.dry_run
 AND r.agent_id=ANY(m.mentioned_actor_ids)
 )
 SELECT c.origin,c.agent,c.sender,c.depth,r.source_read_at,
 CASE WHEN r.status='running' THEN least(r.lease_expires_at,r.timeout_at) ELSE r.timeout_at END,
 CASE
 WHEN r.status='completed' AND r.published_message_id IS NOT NULL THEN 'replied'
 WHEN r.status='completed' AND r.result_summary->>'agent_result'='false' THEN 'failed'
 WHEN r.status='completed' AND r.result_summary->>'action'='react' THEN 'reacted'
 WHEN r.status='completed' THEN 'completed'
 WHEN NOT a.enabled OR r.cancel_requested_at IS NOT NULL OR r.timeout_at<=now() THEN 'failed'
 WHEN r.status='queued' THEN 'queued'
 WHEN r.status<>'running' OR r.lease_expires_at<=now() THEN 'failed'
 WHEN r.work_attempt=r.attempt THEN r.work_phase
 ELSE 'queued' END
 FROM chain c JOIN agent_runs r ON r.id=c.id AND r.org_id=$1 AND r.chat_id=$2
 JOIN agents a ON a.actor_id=c.agent AND a.org_id=$1 AND a.deleted_at IS NULL
 JOIN chat_members cm ON cm.actor_id=c.agent AND cm.chat_id=$2 AND cm.org_id=$1
 WHERE agent_may_read(c.agent,$3) AND NOT EXISTS (
 SELECT 1 FROM actor_blocks b WHERE b.org_id=$1 AND
 ((b.actor_id=$3 AND b.blocked_id=c.agent) OR (b.blocked_id=$3 AND b.actor_id=c.agent)))
 ORDER BY c.depth,r.created_at,c.agent`, user.OrgID, chatID, user.ActorID, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []MessageProgress{}
	for rows.Next() {
		var item MessageProgress
		if err := rows.Scan(&item.MessageID, &item.ActorID, &item.FromActorID, &item.Depth, &item.ReadAt, &item.ExpiresAt, &item.State); err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}
