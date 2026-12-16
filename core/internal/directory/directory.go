// Package directory signals when clients should refresh workspace listings.
package directory

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// Changed publishes no names, chat IDs, membership, or message data. A viewer
// must read their own directory again, with current access checks.
func Changed(ctx context.Context, tx pgx.Tx, orgID string) (int64, error) {
	var seq int64
	err := tx.QueryRow(ctx, `WITH next AS (
 UPDATE organizations SET event_seq=event_seq+1 WHERE id=$1 RETURNING event_seq)
 INSERT INTO events(org_id,seq,type,subject_id,data)
 SELECT $1,event_seq,'directory.updated',$1,'{}'::jsonb FROM next RETURNING seq`, orgID).Scan(&seq)
	if err != nil {
		return 0, fmt.Errorf("signal directory update: %w", err)
	}
	return seq, nil
}

// BumpVersion raises org_version by one and appends org.updated for the
// whole workspace in tx. The organization row must be locked by tx (or be
// lockable without waiting on rows tx holds).
// actorID is who made the change and may be empty.
func BumpVersion(ctx context.Context, tx pgx.Tx, orgID, actorID, reason string) (int64, int64, error) {
	var version, seq int64
	if err := tx.QueryRow(ctx, `
		UPDATE organizations SET org_version = org_version + 1, event_seq = event_seq + 1
		WHERE id = $1 RETURNING org_version, event_seq`, orgID).Scan(&version, &seq); err != nil {
		return 0, 0, fmt.Errorf("advance org version: %w", err)
	}
	data, err := json.Marshal(map[string]any{"version": version, "reason": reason})
	if err != nil {
		return 0, 0, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO events(org_id, seq, type, actor_id, subject_id, data)
		VALUES ($1, $2, 'org.updated', NULLIF($3, '')::uuid, $1, $4::jsonb)`, orgID, seq, actorID, string(data)); err != nil {
		return 0, 0, fmt.Errorf("append org.updated: %w", err)
	}
	return version, seq, nil
}
