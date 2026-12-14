-- +goose Up
CREATE TABLE account_consents (
    org_id uuid NOT NULL,
    actor_id uuid PRIMARY KEY REFERENCES users(actor_id) ON DELETE CASCADE,
    terms_version text NOT NULL,
    accepted_at timestamptz DEFAULT now(),
    CHECK ((terms_version = '') = (accepted_at IS NULL)),
    CHECK (NOT ai_allowed OR accepted_at IS NOT NULL),
    ai_allowed boolean NOT NULL DEFAULT false,
    ai_updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (org_id, actor_id) REFERENCES actors(org_id,id)
);

CREATE TABLE actor_blocks (
    org_id uuid NOT NULL,
    actor_id uuid NOT NULL REFERENCES users(actor_id) ON DELETE CASCADE,
    blocked_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (actor_id,blocked_id),
    CHECK (actor_id <> blocked_id),
    FOREIGN KEY (org_id,actor_id) REFERENCES actors(org_id,id),
    FOREIGN KEY (org_id,blocked_id) REFERENCES actors(org_id,id)
);
CREATE INDEX actor_blocks_target ON actor_blocks(blocked_id,actor_id);

CREATE TABLE safety_reports (
    id uuid PRIMARY KEY,
    org_id uuid NOT NULL,
    reporter_id uuid NOT NULL,
    target_id uuid NOT NULL,
    message_id uuid,
    reason text NOT NULL CHECK (reason IN ('spam','abuse','other')),
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by uuid,
    CHECK (reporter_id <> target_id),
    FOREIGN KEY (org_id, reporter_id) REFERENCES actors(org_id,id),
    FOREIGN KEY (org_id, target_id) REFERENCES actors(org_id,id),
    FOREIGN KEY (org_id, message_id) REFERENCES messages(org_id,id),
    FOREIGN KEY (org_id, resolved_by) REFERENCES actors(org_id,id)
);
CREATE UNIQUE INDEX safety_report_open ON safety_reports(reporter_id,target_id,message_id) NULLS NOT DISTINCT WHERE resolved_at IS NULL;
CREATE INDEX safety_report_queue ON safety_reports(org_id,created_at,id) WHERE resolved_at IS NULL;

-- Existing non-mobile installations have no mobile consent record. For a
-- participating account the choice applies across devices, including history.
CREATE FUNCTION account_allows_ai(author uuid) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS '
 SELECT NOT EXISTS(SELECT 1 FROM account_consents c WHERE c.actor_id=author AND NOT c.ai_allowed)
     AND NOT EXISTS(SELECT 1 FROM actors a WHERE a.id=author AND a.deleted_at IS NOT NULL)
';

CREATE FUNCTION agent_may_read(reader uuid, author uuid) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS '
 SELECT NOT EXISTS(SELECT 1 FROM agents a WHERE a.actor_id=reader) OR account_allows_ai(author)
';

-- +goose Down
DROP FUNCTION agent_may_read(uuid,uuid);
DROP FUNCTION account_allows_ai(uuid);
DROP TABLE safety_reports;
DROP TABLE actor_blocks;
DROP TABLE account_consents;
