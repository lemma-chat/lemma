-- +goose Up
-- Only message-created triggers populate this reference. No backfill from
-- untrusted run inputs and no advancement of an agent's chat-wide cursor.
ALTER TABLE agent_runs
    ADD COLUMN source_message_id uuid,
    ADD COLUMN source_read_at timestamptz,
    ADD COLUMN work_phase text CHECK (work_phase IN ('thinking','tool')),
    ADD COLUMN work_attempt integer;
CREATE INDEX agent_runs_source_message_idx ON agent_runs(org_id, chat_id, source_message_id)
    WHERE source_message_id IS NOT NULL;

-- +goose Down
DROP INDEX agent_runs_source_message_idx;
ALTER TABLE agent_runs DROP COLUMN source_message_id, DROP COLUMN source_read_at,
    DROP COLUMN work_phase, DROP COLUMN work_attempt;
