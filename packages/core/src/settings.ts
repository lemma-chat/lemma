import { normalizeSearch } from "./people";
import type { RegistryChat } from "./types";
import type { OrganizationMember, Permission, User } from "./types";

/**
 * Settings sections of the web and the phone: which ones exist, how they nest
 * and who may open them. The server enforces the same rules; these only hide
 * what would be refused.
 */
export const workspacePermissions = [
  "members.manage",
  "invitations.manage",
  "workspace.settings",
  "workspace.policies",
  "branding.manage",
  "integrations.manage",
  "agents.manage",
  "agents.build",
  "agents.publish",
  "agents.approve",
  "agents.observe",
  "audit.read",
  "chats.access",
  "chats.moderate",
  "knowledge.manage",
  "org.manage",
  "requests.address_groups",
] as const satisfies readonly Permission[];

// Templates replace only the pending permission list. Roles and ownership
// are never copied. Access to private chats is opt-in outside "all".
export const adminPresets = [
  {
    label: "presetHR",
    permissions: [
      "members.manage",
      "invitations.manage",
      "org.manage",
      "requests.address_groups",
    ],
  },
  { label: "presetModerator", permissions: ["chats.moderate", "audit.read"] },
  {
    label: "presetIT",
    permissions: [
      "workspace.settings",
      "workspace.policies",
      "branding.manage",
      "integrations.manage",
    ],
  },
  { label: "presetAll", permissions: workspacePermissions },
] as const satisfies readonly {
  label: string;
  permissions: readonly Permission[];
}[];

// Older self-hosted servers reject unknown grants, including in "all".
export function availableAdminPermissions(features: Iterable<string>) {
  const registry = hasFeature(features, "chat_registry");
  return workspacePermissions.filter(
    (code) => registry || code !== "chats.access",
  );
}

export function permissionSources(
  members: readonly OrganizationMember[],
  target: string,
) {
  return members
    .filter(
      (member) =>
        member.role === "admin" &&
        member.status === "active" &&
        member.actor_id !== target,
    )
    .map((member) => ({
      id: member.actor_id,
      label: member.display_name + " · @" + member.handle,
      permissions: workspacePermissions.filter((code) =>
        member.permissions.includes(code),
      ),
    }));
}

export const permissionLabelKeys: Record<Permission, string> = {
  "members.manage": "permissionMembersManage",
  "invitations.manage": "permissionInvitationsManage",
  "workspace.settings": "permissionWorkspaceSettings",
  "workspace.policies": "permissionWorkspacePolicies",
  "branding.manage": "permissionBrandingManage",
  "integrations.manage": "permissionIntegrationsManage",
  "agents.manage": "permissionAgentsManage",
  "agents.build": "permissionAgentsBuild",
  "agents.publish": "permissionAgentsPublish",
  "agents.approve": "permissionAgentsApprove",
  "agents.observe": "permissionAgentsObserve",
  "audit.read": "permissionAuditRead",
  "chats.access": "permissionChatsAccess",
  "chats.moderate": "permissionChatsModerate",
  "knowledge.manage": "permissionKnowledgeManage",
  "org.manage": "permissionOrgManage",
  "requests.address_groups": "permissionRequestsAddressGroups",
};

export function matchingRegistryChats(
  chats: readonly RegistryChat[],
  search: string,
) {
  const needle = normalizeSearch(search);
  return chats.filter((chat) =>
    normalizeSearch(chat.name + " " + chat.owner).includes(needle),
  );
}

export function registryDetails(
  chat: RegistryChat,
  t: (key: string, values?: Record<string, string | number>) => string,
) {
  return [
    t(chat.kind),
    t(chat.visibility === "public" ? "registryPublic" : "registryPrivate"),
    chat.owner && t("registryOwner", { name: chat.owner }),
    t("registryMembers", { count: chat.member_count }),
    chat.archived && t("registryArchive"),
  ]
    .filter(Boolean)
    .join(" · ");
}

export type SettingsPageID =
  | "profile"
  | "notifications"
  | "security"
  | "workspace"
  | "workspace-general"
  | "archive"
  | "workspace-chats"
  | "workspace-members"
  | "workspace-invitations"
  | "workspace-policies"
  | "workspace-org"
  | "customization"
  | "infrastructure"
  | "audit";

export type SettingsEntry = {
  id: SettingsPageID;
  path: `/settings/${string}`;
  group: "personal" | "workspace";
  labelKey: string;
  parent?: SettingsPageID;
  access?: {
    permission?: Permission;
    anyOf?: readonly Permission[];
    ownerOnly?: boolean;
  };
  /**
   * Shown only when the server announced this HelloFrame feature; callers
   * that pass no features never see the entry.
   */
  feature?: string;
};

export const settingsRegistry: readonly SettingsEntry[] = [
  {
    id: "profile",
    path: "/settings/profile",
    group: "personal",
    labelKey: "profile",
  },
  {
    id: "notifications",
    path: "/settings/notifications",
    group: "personal",
    labelKey: "notifications",
  },
  {
    id: "archive",
    path: "/settings/archive",
    group: "personal",
    labelKey: "personalArchiveTitle",
    feature: "chat_archive",
  },
  {
    id: "security",
    path: "/settings/security",
    group: "personal",
    labelKey: "security",
  },
  {
    id: "workspace",
    path: "/settings/workspace",
    group: "workspace",
    labelKey: "workspace",
    access: {
      anyOf: [
        "chats.access",
        "members.manage",
        "invitations.manage",
        "workspace.settings",
        "workspace.policies",
        "org.manage",
      ],
    },
  },
  {
    id: "workspace-general",
    path: "/settings/workspace/general",
    group: "workspace",
    parent: "workspace",
    labelKey: "workspaceGeneral",
    access: { permission: "workspace.settings" },
  },
  {
    id: "workspace-chats",
    path: "/settings/workspace/chats",
    group: "workspace",
    parent: "workspace",
    labelKey: "chatRegistry",
    access: { permission: "chats.access" },
    feature: "chat_registry",
  },
  {
    id: "workspace-members",
    path: "/settings/workspace/members",
    group: "workspace",
    parent: "workspace",
    labelKey: "membersAndAccess",
    access: { permission: "members.manage" },
  },
  {
    id: "workspace-invitations",
    path: "/settings/workspace/invitations",
    group: "workspace",
    parent: "workspace",
    labelKey: "invitationPolicy",
    access: { permission: "invitations.manage" },
  },
  {
    id: "workspace-policies",
    path: "/settings/workspace/policies",
    group: "workspace",
    parent: "workspace",
    labelKey: "creationPolicy",
    access: { permission: "workspace.policies" },
  },
  {
    id: "workspace-org",
    path: "/settings/workspace/org",
    group: "workspace",
    parent: "workspace",
    labelKey: "orgStructure",
    access: { anyOf: ["org.manage", "members.manage"] },
    feature: "org_structure",
  },
  {
    id: "customization",
    path: "/settings/customization",
    group: "workspace",
    labelKey: "customization",
    access: { permission: "branding.manage" },
  },
  {
    id: "infrastructure",
    path: "/settings/infrastructure",
    group: "workspace",
    labelKey: "connections",
    access: { permission: "integrations.manage" },
  },
  {
    id: "audit",
    path: "/settings/audit",
    group: "workspace",
    labelKey: "audit",
    access: { permission: "audit.read" },
  },
] as const;

export function permissionsOf(user: User): ReadonlySet<Permission> {
  return new Set(user.permissions);
}

export function canAccessSettings(
  user: User,
  entry: SettingsEntry,
  features?: Iterable<string> | null,
): boolean {
  if (entry.feature && !hasFeature(features, entry.feature)) return false;
  if (user.role === "owner") return true;
  if (
    (entry.id === "workspace" || entry.id === "workspace-invitations") &&
    user.can_create_invitations
  )
    return true;
  if (entry.access?.ownerOnly) return false;
  const granted = permissionsOf(user);
  if (entry.access?.permission) return granted.has(entry.access.permission);
  if (entry.access?.anyOf)
    return entry.access.anyOf.some((permission) => granted.has(permission));
  return true;
}

export function hasPermission(user: User, required: Permission): boolean {
  if (user.role === "owner") return true;
  const granted = permissionsOf(user);
  if (granted.has(required)) return true;
  return (
    granted.has("agents.manage") &&
    [
      "agents.build",
      "agents.publish",
      "agents.approve",
      "agents.observe",
    ].includes(required)
  );
}

function hasFeature(
  features: Iterable<string> | null | undefined,
  name: string,
): boolean {
  if (!features) return false;
  for (const feature of features) if (feature === name) return true;
  return false;
}

export function canAccessSettingsPage(
  user: User,
  pageID: SettingsPageID,
  features?: Iterable<string> | null,
): boolean {
  const entry = settingsRegistry.find((item) => item.id === pageID);
  return entry ? canAccessSettings(user, entry, features) : false;
}

export function visibleSettings(
  user: User,
  features?: Iterable<string> | null,
): readonly SettingsEntry[] {
  return settingsRegistry.filter(
    (entry) => !entry.parent && canAccessSettings(user, entry, features),
  );
}

export function visibleChildSettings(
  user: User,
  parent: SettingsPageID,
  features?: Iterable<string> | null,
): readonly SettingsEntry[] {
  return settingsRegistry.filter(
    (entry) =>
      entry.parent === parent && canAccessSettings(user, entry, features),
  );
}

export function parentSettingsPage(pageID: SettingsPageID): SettingsPageID {
  return (
    settingsRegistry.find((entry) => entry.id === pageID)?.parent ?? pageID
  );
}

export function settingForPath(path: string): SettingsEntry | undefined {
  return settingsRegistry.find((entry) => entry.path === path);
}
