-- +goose Up
-- Enroll existing links once. Never reconcile on startup: people can leave.
-- +goose StatementBegin
DO $$
DECLARE
    workspace uuid;
    addition record;
    event_number bigint;
    revision bigint;
    changed boolean;
BEGIN
    FOR workspace IN SELECT id FROM organizations
        WHERE id IN (SELECT org_id FROM departments WHERE chat_id IS NOT NULL)
        ORDER BY id FOR UPDATE
    LOOP
        changed := false;
        FOR addition IN
            INSERT INTO chat_members(org_id,chat_id,actor_id,role)
            SELECT workspace,d.chat_id,a.id,'member'
            FROM departments d
            JOIN chats c ON c.org_id=d.org_id AND c.id=d.chat_id
            JOIN department_members dm ON dm.org_id=d.org_id AND dm.department_id=d.id
            JOIN actors a ON a.org_id=dm.org_id AND a.id=dm.actor_id
            WHERE d.org_id=workspace AND c.kind='group' AND c.archived_at IS NULL
              AND a.type='user' AND a.status='active' AND a.deleted_at IS NULL
            ON CONFLICT (chat_id,actor_id) DO NOTHING RETURNING chat_id,actor_id
        LOOP
            changed := true;
            INSERT INTO audit_log(id,org_id,action,target_type,target_id,metadata)
            VALUES(gen_random_uuid(),workspace,'chat.member.add','actor',addition.actor_id,
                   jsonb_build_object('chat_id',addition.chat_id,'source','department'));
            UPDATE message_polls SET version=version+1
                WHERE org_id=workspace AND chat_id=addition.chat_id AND status='open';
            UPDATE organizations SET event_seq=event_seq+1 WHERE id=workspace RETURNING event_seq INTO event_number;
            INSERT INTO events(org_id,seq,type,chat_id,subject_id,data)
            VALUES(workspace,event_number,'member.joined',addition.chat_id,addition.chat_id,
                   jsonb_build_object('actor_id',addition.actor_id,'role','member'));
        END LOOP;
        IF changed THEN
            UPDATE organizations SET event_seq=event_seq+1,org_version=org_version+1
                WHERE id=workspace RETURNING event_seq,org_version INTO event_number,revision;
            INSERT INTO events(org_id,seq,type,subject_id,data)
            VALUES(workspace,event_number,'org.updated',workspace,jsonb_build_object('version',revision,'reason','membership'));
        END IF;
    END LOOP;
END $$;
-- +goose StatementEnd

-- +goose Down
-- Reverting code must not remove people who may now manage a chat.
SELECT 1;
