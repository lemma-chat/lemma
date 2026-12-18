package message

import (
	"context"
	"errors"

	"github.com/comamessenger/comamessenger/core/internal/identity"
	"github.com/jackc/pgx/v5"
)

type runLease struct{ run, token string }
type runLeaseKey struct{}

// WithAgentRunLease binds an immediate runtime write to its current attempt.
// It is checked inside the message transaction, after the organization lock,
// so cancellation or lease replacement cannot race authorization and writing.
func WithAgentRunLease(ctx context.Context, run, token string) context.Context {
	return context.WithValue(ctx, runLeaseKey{}, runLease{run, token})
}

func checkRunLease(ctx context.Context, tx pgx.Tx, user identity.User, chatID string) error {
	lease, ok := ctx.Value(runLeaseKey{}).(runLease)
	if !ok {
		return nil
	}
	var valid bool
	err := tx.QueryRow(ctx, `SELECT true FROM agent_runs r JOIN agents a ON a.org_id=r.org_id AND a.actor_id=r.agent_id
 WHERE r.org_id=$1 AND r.agent_id=$2 AND r.id=$3 AND r.lease_token=$4 AND r.chat_id=$5
 AND r.status='running' AND r.lease_expires_at>now() AND r.timeout_at>now() AND r.cancel_requested_at IS NULL
 AND a.enabled AND NOT r.dry_run AND agent_may_read(r.agent_id,r.requested_by)
 FOR UPDATE OF r`, user.OrgID, user.ActorID, lease.run, lease.token, chatID).Scan(&valid)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrForbidden
	}
	return err
}
