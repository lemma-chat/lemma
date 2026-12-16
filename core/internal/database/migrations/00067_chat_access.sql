-- +goose Up
ALTER TABLE actor_permissions DROP CONSTRAINT actor_permissions_permission_check;
ALTER TABLE actor_permissions ADD CONSTRAINT actor_permissions_permission_check CHECK (permission IN (
    'members.manage','invitations.manage','workspace.settings','workspace.policies',
    'branding.manage','integrations.manage','agents.manage','agents.build',
    'agents.publish','agents.approve','agents.observe','audit.read','chats.moderate','chats.access',
    'knowledge.manage','org.manage','requests.address_groups'
));

-- +goose Down
DELETE FROM actor_permissions WHERE permission='chats.access';
ALTER TABLE actor_permissions DROP CONSTRAINT actor_permissions_permission_check;
ALTER TABLE actor_permissions ADD CONSTRAINT actor_permissions_permission_check CHECK (permission IN (
    'members.manage','invitations.manage','workspace.settings','workspace.policies',
    'branding.manage','integrations.manage','agents.manage','agents.build',
    'agents.publish','agents.approve','agents.observe','audit.read','chats.moderate',
    'knowledge.manage','org.manage','requests.address_groups'
));
