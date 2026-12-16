// Package directory signals when clients should refresh workspace listings.
package directory

import (
	"context"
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
