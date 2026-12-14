package identity

import (
	"context"
	"errors"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/comamessenger/comamessenger/core/internal/id"
	"github.com/comamessenger/comamessenger/core/internal/permission"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const TermsVersion = "2026-12-14"

type ConsentInput struct {
	Version   string `json:"terms_version"`
	AIAllowed *bool  `json:"ai_allowed"`
}
type BlockedActor struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}
type Safety struct {
	AIProviders []string       `json:"ai_providers"`
	Accepted    bool           `json:"accepted"`
	AIAllowed   bool           `json:"ai_allowed"`
	CanModerate bool           `json:"can_moderate"`
	Blocked     []BlockedActor `json:"blocked"`
}
type ReportInput struct {
	Target  string  `json:"target_id"`
	Message *string `json:"message_id,omitempty"`
	Reason  string  `json:"reason"`
}
type Report struct {
	ID      string    `json:"id"`
	Target  string    `json:"target_id"`
	Name    string    `json:"name"`
	Message *string   `json:"message_id,omitempty"`
	Excerpt string    `json:"excerpt"`
	Reason  string    `json:"reason"`
	Created time.Time `json:"created_at"`
}

func canModerate(u User) bool {
	return permission.Allows(u.OrgRole, u.Permissions, permission.ChatsModerate)
}

// Native login starts with AI disabled. Refresh never resets a choice made
// on another device. A missing accepted_at is not an acceptance.
func (s *Service) BeginMobile(ctx context.Context, u User) error {
	_, err := s.repository.pool.Exec(ctx, `INSERT INTO account_consents(org_id,actor_id,terms_version,accepted_at)
 VALUES($1,$2,'',NULL) ON CONFLICT(actor_id) DO NOTHING`, u.OrgID, u.ActorID)
	return err
}
func (s *Service) MobileTermsAccepted(ctx context.Context, u User) (bool, error) {
	var accepted bool
	err := s.repository.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM account_consents WHERE org_id=$1 AND actor_id=$2 AND terms_version=$3 AND accepted_at IS NOT NULL)`, u.OrgID, u.ActorID, TermsVersion).Scan(&accepted)
	return accepted, err
}
func (s *Service) Safety(ctx context.Context, u User) (Safety, error) {
	state := Safety{CanModerate: canModerate(u)}
	err := s.repository.pool.QueryRow(ctx, `SELECT terms_version=$3,ai_allowed AND terms_version=$3 FROM account_consents WHERE org_id=$1 AND actor_id=$2`, u.OrgID, u.ActorID, TermsVersion).Scan(&state.Accepted, &state.AIAllowed)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return Safety{}, err
	}
	rows, err := s.repository.pool.Query(ctx, `SELECT a.id,a.display_name FROM actor_blocks b JOIN actors a ON a.org_id=b.org_id AND a.id=b.blocked_id WHERE b.org_id=$1 AND b.actor_id=$2 ORDER BY a.display_name,a.id`, u.OrgID, u.ActorID)
	if err != nil {
		return Safety{}, err
	}
	state.Blocked, err = pgx.CollectRows(rows, pgx.RowToStructByPos[BlockedActor])
	if err != nil {
		return Safety{}, err
	}
	state.AIProviders, err = s.aiProviders(ctx, u.OrgID)
	return state, err
}

// Expose only the provider or host, never credentials, connection labels,
// query strings or potentially sensitive paths of compatible providers.
func providerLabel(provider, endpoint string) string {
	switch strings.ToLower(provider) {
	case "openai":
		return "OpenAI"
	case "anthropic":
		return "Anthropic"
	case "openai-compatible", "openai_compatible", "ollama", "vllm":
		parsed, err := url.Parse(endpoint)
		if err == nil && (parsed.Scheme == "https" || parsed.Scheme == "http") && parsed.Hostname() != "" {
			return parsed.Hostname()
		}
	}
	return ""
}
func (s *Service) aiProviders(ctx context.Context, org string) ([]string, error) {
	rows, err := s.repository.pool.Query(ctx, `SELECT provider,coalesce(endpoint_url,'') FROM agent_llm_connections WHERE org_id=$1 AND enabled
 UNION SELECT provider,coalesce(endpoint_url,'') FROM agents WHERE org_id=$1 AND enabled AND deleted_at IS NULL AND llm_connection_id IS NULL`, org)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	seen := map[string]bool{}
	labels := []string{}
	for rows.Next() {
		var provider, endpoint string
		if err := rows.Scan(&provider, &endpoint); err != nil {
			return nil, err
		}
		if label := providerLabel(provider, endpoint); label != "" && !seen[label] {
			seen[label] = true
			labels = append(labels, label)
		}
	}
	sort.Strings(labels)
	return labels, rows.Err()
}

func (s *Service) Consent(ctx context.Context, u User, in ConsentInput) error {
	if in.Version != TermsVersion || in.AIAllowed == nil {
		return validationErrorf("Current terms and an explicit AI choice are required.")
	}
	_, err := s.repository.pool.Exec(ctx, `INSERT INTO account_consents(org_id,actor_id,terms_version,ai_allowed) VALUES($1,$2,$3,$4)
 ON CONFLICT(actor_id) DO UPDATE SET terms_version=excluded.terms_version,ai_allowed=excluded.ai_allowed,
 accepted_at=CASE WHEN account_consents.terms_version=excluded.terms_version THEN account_consents.accepted_at ELSE now() END,ai_updated_at=now()`, u.OrgID, u.ActorID, in.Version, *in.AIAllowed)
	return err
}

func (s *Service) Block(ctx context.Context, u User, target string, block bool) error {
	if uuid.Validate(target) != nil {
		return ErrNotFound
	}
	tx, err := s.repository.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Use the same lock as message creation, including scheduled sends.
	if err = lockOrganizationTx(ctx, tx, u.OrgID); err != nil {
		return err
	}
	if block {
		var exists bool
		err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM actors WHERE org_id=$1 AND id=$3 AND id<>$2 AND deleted_at IS NULL)`, u.OrgID, u.ActorID, target).Scan(&exists)
		if err != nil {
			return err
		}
		if !exists {
			return ErrNotFound
		}
		_, err = tx.Exec(ctx, `INSERT INTO actor_blocks(org_id,actor_id,blocked_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, u.OrgID, u.ActorID, target)
	} else {
		_, err = tx.Exec(ctx, `DELETE FROM actor_blocks WHERE org_id=$1 AND actor_id=$2 AND blocked_id=$3`, u.OrgID, u.ActorID, target)
	}
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Service) ReportAbuse(ctx context.Context, u User, in ReportInput) error {
	if uuid.Validate(in.Target) != nil || in.Message != nil && uuid.Validate(*in.Message) != nil {
		return ErrNotFound
	}
	switch in.Reason {
	case "spam", "abuse", "other":
	default:
		return validationErrorf("Invalid reason.")
	}
	reportID, err := id.New()
	if err != nil {
		return err
	}
	// Only an actual member can disclose a message, and only about its author.
	var visible bool
	err = s.repository.pool.QueryRow(ctx, `WITH target AS (
 SELECT id FROM actors WHERE org_id=$1 AND id=$3 AND id<>$2 AND deleted_at IS NULL
 AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM messages m JOIN chat_members cm ON cm.org_id=m.org_id AND cm.chat_id=m.chat_id
 JOIN chats c ON c.id=m.chat_id AND c.org_id=m.org_id
 WHERE m.org_id=$1 AND m.id=$4 AND m.actor_id=$3 AND cm.actor_id=$2 AND m.deleted_at IS NULL AND c.archived_at IS NULL))
 ), added AS (INSERT INTO safety_reports(id,org_id,reporter_id,target_id,message_id,reason)
 SELECT $5,$1,$2,id,$4,$6 FROM target ON CONFLICT DO NOTHING)
 SELECT EXISTS(SELECT 1 FROM target)`, u.OrgID, u.ActorID, in.Target, in.Message, reportID, in.Reason).Scan(&visible)
	if err != nil {
		return err
	}
	if !visible {
		return ErrNotFound
	}
	return nil
}

// Resolve and read are deliberately limited to workspace-wide moderators.
// A reported message grants access to its excerpt, never to the rest of the chat.
func (s *Service) Reports(ctx context.Context, u User) ([]Report, error) {
	if !canModerate(u) {
		return nil, ErrForbidden
	}
	rows, err := s.repository.pool.Query(ctx, `SELECT r.id,r.target_id,a.display_name,r.message_id,left(coalesce(m.body,''),500),r.reason,r.created_at
 FROM safety_reports r JOIN actors a ON a.org_id=r.org_id AND a.id=r.target_id
 LEFT JOIN messages m ON m.org_id=r.org_id AND m.id=r.message_id AND m.deleted_at IS NULL
 WHERE r.org_id=$1 AND r.resolved_at IS NULL AND r.target_id<>$2 ORDER BY r.created_at,r.id LIMIT 50`, u.OrgID, u.ActorID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Report])
}
func (s *Service) ResolveReport(ctx context.Context, u User, reportID string) error {
	if !canModerate(u) {
		return ErrForbidden
	}
	if uuid.Validate(reportID) != nil {
		return ErrNotFound
	}
	tag, err := s.repository.pool.Exec(ctx, `UPDATE safety_reports SET resolved_by=$2,resolved_at=now() WHERE org_id=$1 AND id=$3 AND target_id<>$2 AND resolved_at IS NULL`, u.OrgID, u.ActorID, reportID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
