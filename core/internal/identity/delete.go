package identity

import (
	"context"
	"errors"
	"fmt"

	"github.com/comamessenger/comamessenger/core/internal/directory"
	"github.com/comamessenger/comamessenger/core/internal/id"
	"github.com/jackc/pgx/v5"
)

var ErrTransferOwnership = errors.New("transfer workspace ownership before deleting the account")

// DeleteAccount removes login credentials and authored content together.
// Tombstones keep references from other people's threads and audit records valid.
func (s *Service) DeleteAccount(ctx context.Context, u User, sessionID, password string) ([]string, error) {
	if password == "" || len(password) > 1024 || sessionID == "" {
		return nil, ErrReauthentication
	}
	hash, err := s.repository.PasswordHash(ctx, u.OrgID, u.ActorID)
	if err != nil {
		return nil, err
	}
	ok, err := s.hasher.Verify(hash, password)
	if err != nil || !ok {
		return nil, ErrReauthentication
	}
	auditID, err := id.New()
	if err != nil {
		return nil, err
	}
	tx, err := s.repository.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if err = lockOrganizationTx(ctx, tx, u.OrgID); err != nil {
		return nil, err
	}
	// Verify the session, password snapshot and role again after taking the locks.
	var role string
	err = tx.QueryRow(ctx, `SELECT a.org_role FROM actors a JOIN users u ON u.actor_id=a.id AND u.org_id=a.org_id
 JOIN sessions s ON s.org_id=u.org_id AND s.actor_id=u.actor_id
 WHERE a.org_id=$1 AND a.id=$2 AND a.status='active' AND a.deleted_at IS NULL AND u.password_hash=$3
 AND s.id=$4 AND s.revoked_at IS NULL AND s.expires_at>now() FOR UPDATE OF a,u,s`, u.OrgID, u.ActorID, hash, sessionID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrReauthentication
	}
	if err != nil {
		return nil, err
	}
	if role == "owner" {
		return nil, ErrTransferOwnership
	}
	rows, err := tx.Query(ctx, `SELECT id FROM sessions WHERE org_id=$1 AND actor_id=$2`, u.OrgID, u.ActorID)
	if err != nil {
		return nil, err
	}
	sessions, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, err
	}
	if _, err = tx.Exec(ctx, `UPDATE messages SET forwarded_from=NULL,mentioned_actor_ids='{}',mentioned_department_ids='{}',mentioned_departments='[]',type='text'
 WHERE org_id=$1 AND actor_id=$2 AND deleted_at IS NOT NULL`, u.OrgID, u.ActorID); err != nil {
		return nil, err
	}
	var seq int64
	err = tx.QueryRow(ctx, `WITH erased AS (
 UPDATE messages SET body='',blocks=NULL,forwarded_from=NULL,mentioned_actor_ids='{}',mentioned_department_ids='{}',
 mentioned_departments='[]',version=version+1,deleted_at=now(),type='text'
 WHERE org_id=$1 AND actor_id=$2 AND deleted_at IS NULL RETURNING id,chat_id,created_seq
 ), advance AS (
 UPDATE organizations SET event_seq=event_seq+(SELECT count(*) FROM erased) WHERE id=$1 RETURNING event_seq
 ), emitted AS (
 INSERT INTO events(org_id,seq,type,actor_id,chat_id,subject_id)
 SELECT $1,event_seq-row_number() OVER (ORDER BY created_seq DESC)+1,'message.deleted',$2,chat_id,erased.id FROM erased CROSS JOIN advance
 ) SELECT event_seq FROM advance`, u.OrgID, u.ActorID).Scan(&seq)
	if err != nil {
		return nil, fmt.Errorf("erase message bodies: %w", err)
	}
	// Erase auxiliary data even for messages the author previously soft-deleted.
	// The normal file worker reclaims unreferenced objects after its grace period.
	for _, table := range []string{"chat_attachments", "message_links", "message_revisions", "message_embeddings", "message_files", "message_pins", "message_reminders", "saved_messages", "reactions", "message_action_responses", "message_requests", "message_tasks", "message_polls"} {
		if _, err = tx.Exec(ctx, `DELETE FROM `+table+` d USING messages m WHERE m.org_id=$1 AND m.actor_id=$2 AND d.message_id=m.id`, u.OrgID, u.ActorID); err != nil {
			return nil, fmt.Errorf("erase %s: %w", table, err)
		}
	}
	for _, stmt := range []string{
		`UPDATE agent_runs SET input='{}',result_summary='{}',cancel_requested_at=COALESCE(cancel_requested_at,now())
 WHERE org_id=$1 AND requested_by=$2`,
		`UPDATE chats c SET last_message_at=(SELECT max(created_at) FROM messages m WHERE m.chat_id=c.id AND m.deleted_at IS NULL) WHERE org_id=$1 AND EXISTS(SELECT 1 FROM messages m WHERE m.chat_id=c.id AND m.actor_id=$2)`,
		`UPDATE message_request_recipients SET comment='' WHERE org_id=$1 AND actor_id=$2`,
		`DELETE FROM scheduled_messages WHERE org_id=$1 AND author_id=$2`,
		`DELETE FROM agent_architect_sessions WHERE org_id=$1 AND user_id=$2`,
		`DELETE FROM actor_blocks WHERE org_id=$1 AND blocked_id=$2`,
		`DELETE FROM safety_reports WHERE org_id=$1 AND (reporter_id=$2 OR target_id=$2)`,
		`UPDATE departments SET lead_actor_id=NULL WHERE org_id=$1 AND lead_actor_id=$2`,
		`UPDATE actor_away SET substitute_id=NULL WHERE org_id=$1 AND substitute_id=$2`,
		`DELETE FROM invitations WHERE org_id=$1 AND (accepted_by=$2 OR email=(SELECT email FROM users WHERE actor_id=$2))`,
		`UPDATE invitations SET revoked_at=now() WHERE org_id=$1 AND created_by=$2 AND accepted_at IS NULL AND revoked_at IS NULL`,
		`UPDATE chat_members SET role='owner' WHERE org_id=$1 AND (chat_id,actor_id) IN (
 SELECT DISTINCT ON (cm.chat_id) cm.chat_id,cm.actor_id FROM chat_members cm JOIN chat_members leaving ON leaving.chat_id=cm.chat_id
 JOIN actors a ON a.id=cm.actor_id JOIN chats c ON c.id=cm.chat_id
 WHERE leaving.org_id=$1 AND leaving.actor_id=$2 AND leaving.role='owner' AND c.kind<>'direct' AND cm.actor_id<>$2 AND a.type='user' AND a.status='active' AND a.deleted_at IS NULL
 ORDER BY cm.chat_id, (cm.role='owner') DESC,(cm.role='admin') DESC,cm.joined_at,cm.actor_id)`,
		`UPDATE chats SET archived_at=now() WHERE org_id=$1 AND kind='direct' AND id IN (SELECT chat_id FROM chat_members WHERE actor_id=$2)`,
	} {
		if _, err = tx.Exec(ctx, stmt, u.OrgID, u.ActorID); err != nil {
			return nil, fmt.Errorf("purge account dependencies: %w", err)
		}
	}
	// Session, web push, email change, digest and consent rows cascade from users.
	for _, table := range []string{"mobile_push_devices", "password_reset_tokens", "actor_permissions", "department_members", "actor_away", "drafts", "message_reminders", "saved_messages", "thread_followers", "thread_reads", "chat_reads", "reactions", "chat_members", "users"} {
		if _, err = tx.Exec(ctx, `DELETE FROM `+table+` WHERE org_id=$1 AND actor_id=$2`, u.OrgID, u.ActorID); err != nil {
			return nil, fmt.Errorf("erase %s: %w", table, err)
		}
	}
	if _, err = tx.Exec(ctx, `UPDATE actors SET status='deactivated',deleted_at=now(),display_name='Deleted account',
 handle='deleted_'||left(replace(gen_random_uuid()::text,'-',''),24),org_role='member',title='',about='',timezone='UTC',
 avatar_file_id=NULL,avatar_version=0,position_id=NULL,status_emoji='',status_text='',status_expires_at=NULL WHERE org_id=$1 AND id=$2`, u.OrgID, u.ActorID); err != nil {
		return nil, err
	}
	if _, err = tx.Exec(ctx, `INSERT INTO audit_log(id,org_id,actor_id,action,target_type,target_id) VALUES($1,$2,$3,'account.delete','actor',$3)`, auditID, u.OrgID, u.ActorID); err != nil {
		return nil, err
	}
	seq, err = directory.Changed(ctx, tx, u.OrgID)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	if s.afterCommit != nil && seq > 0 {
		s.afterCommit(u.OrgID, seq)
	}
	return sessions, nil
}
