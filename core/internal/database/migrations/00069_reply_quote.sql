-- +goose Up
-- Store only offsets and a source revision, never a copy of deleted content.
ALTER TABLE messages ADD COLUMN reply_quote jsonb;
ALTER TABLE scheduled_messages ADD COLUMN reply_quote jsonb;

ALTER TABLE drafts ADD COLUMN reply jsonb;

-- +goose Down
ALTER TABLE drafts DROP COLUMN reply;
ALTER TABLE scheduled_messages DROP COLUMN reply_quote;
ALTER TABLE messages DROP COLUMN reply_quote;
