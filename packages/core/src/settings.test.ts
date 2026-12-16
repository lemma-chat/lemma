import { describe, expect, it } from "vitest";
import type { Permission, User, OrganizationMember } from "./types";
import {
  availableAdminPermissions,
  adminPresets,
  permissionSources,
  workspacePermissions,
  canAccessSettings,
  canAccessSettingsPage,
  hasPermission,
  settingForPath,
  settingsRegistry,
  visibleChildSettings,
  visibleSettings,
} from "./settings";

function user(role: User["role"], permissions: Permission[] = []): User {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    org_id: "00000000-0000-4000-8000-000000000002",
    organization_name: "Lemma",
    role,
    email: "user@example.test",
    display_name: "User",
    handle: "user",
    title: "",
    about: "",
    timezone: "UTC",
    status: "active",
    permissions,
    must_change_password: false,
    can_create_invitations: role === "owner",
    status_emoji: "",
    status_text: "",
    status_expires_at: null,
    avatar_version: 0,
    created_at: "2026-08-21T00:00:00Z",
  };
}

describe("settings registry", () => {
  it("shows the personal archive only on compatible servers, independently of registry access", () => {
    const member = user("member");
    expect(canAccessSettingsPage(member, "archive", ["chat_registry"])).toBe(
      false,
    );
    expect(canAccessSettingsPage(member, "archive", ["chat_archive"])).toBe(
      true,
    );
    expect(
      canAccessSettingsPage(member, "workspace-chats", [
        "chat_registry",
        "chat_archive",
      ]),
    ).toBe(false);
    expect(settingForPath("/settings/archive")?.id).toBe("archive");
  });
  it("keeps private entry distinct from moderation and out of the usual presets", () => {
    const features = ["chat_registry"];
    expect(canAccessSettingsPage(user("owner"), "workspace-chats")).toBe(false);
    expect(availableAdminPermissions([])).not.toContain("chats.access");
    expect(
      canAccessSettingsPage(user("owner"), "workspace-chats", features),
    ).toBe(true);
    expect(
      canAccessSettingsPage(
        user("admin", ["chats.moderate"]),
        "workspace-chats",
        features,
      ),
    ).toBe(false);
    expect(
      visibleChildSettings(
        user("admin", ["chats.access"]),
        "workspace",
        features,
      ).map((item) => item.id),
    ).toEqual(["workspace-chats"]);
    expect(
      adminPresets
        .filter((item) =>
          item.permissions.some((code) => code === "chats.access"),
        )
        .map((item) => item.label),
    ).toEqual(["presetAll"]);
    expect(
      adminPresets.find((item) => item.label === "presetAll")?.permissions,
    ).toEqual(workspacePermissions);
  });

  it("copies only active peer administrators' grants without sharing references", () => {
    const member = {
      actor_id: "one",
      role: "admin",
      status: "active",
      permissions: ["chats.access", "audit.read"],
      handle: "a",
      display_name: "A",
    } as OrganizationMember;
    const sources = permissionSources(
      [
        member,
        { ...member, actor_id: "self" },
        { ...member, role: "owner" },
        { ...member, status: "deactivated" },
        { ...member, role: "member" },
      ],
      "self",
    );
    expect(sources).toHaveLength(1);
    expect(sources[0]?.permissions).toEqual(["audit.read", "chats.access"]);
    expect(sources[0]?.permissions).not.toBe(member.permissions);
  });

  it("registers notifications as a first-class route", () => {
    expect(settingForPath("/settings/notifications")?.id).toBe("notifications");
  });

  it("shows workspace settings only when permissions allow them", () => {
    expect(visibleSettings(user("admin")).map((entry) => entry.id)).toEqual([
      "profile",
      "notifications",
      "security",
    ]);
    expect(visibleSettings(user("member")).map((entry) => entry.id)).toEqual([
      "profile",
      "notifications",
      "security",
    ]);
  });

  it("uses explicit permissions when the contract supplies them", () => {
    const audit = settingsRegistry.find((entry) => entry.id === "audit")!;
    const infrastructure = settingsRegistry.find(
      (entry) => entry.id === "infrastructure",
    )!;
    const admin = user("admin", ["audit.read"]);
    expect(canAccessSettings(admin, audit)).toBe(true);
    expect(canAccessSettings(admin, infrastructure)).toBe(false);
    expect(canAccessSettingsPage(admin, "audit")).toBe(true);
    expect(canAccessSettingsPage(admin, "infrastructure")).toBe(false);
    expect(hasPermission(admin, "audit.read")).toBe(true);
    expect(hasPermission(admin, "members.manage")).toBe(false);
  });

  it("expands legacy agent management without merging granular roles", () => {
    const legacy = user("admin", ["agents.manage"]);
    expect(hasPermission(legacy, "agents.build")).toBe(true);
    expect(hasPermission(legacy, "agents.publish")).toBe(true);
    const builder = user("admin", ["agents.build"]);
    expect(hasPermission(builder, "agents.build")).toBe(true);
    expect(hasPermission(builder, "agents.publish")).toBe(false);
  });

  it("opens workspace navigation for any workspace permission", () => {
    expect(
      canAccessSettingsPage(user("admin", ["members.manage"]), "workspace"),
    ).toBe(true);
    expect(
      canAccessSettingsPage(user("admin", ["invitations.manage"]), "workspace"),
    ).toBe(true);
  });

  it("exposes only invitation creation when member self-service is enabled", () => {
    const member = user("member");
    member.can_create_invitations = true;
    expect(canAccessSettingsPage(member, "workspace")).toBe(true);
    expect(
      visibleChildSettings(member, "workspace").map((entry) => entry.id),
    ).toEqual(["workspace-invitations"]);
    expect(canAccessSettingsPage(member, "workspace-members")).toBe(false);
  });

  it("exposes only permitted workspace subpages", () => {
    const admin = user("admin", ["members.manage", "workspace.policies"]);
    expect(
      visibleChildSettings(admin, "workspace").map((entry) => entry.id),
    ).toEqual(["workspace-members", "workspace-policies"]);
    expect(canAccessSettingsPage(admin, "workspace-members")).toBe(true);
    expect(canAccessSettingsPage(admin, "workspace-general")).toBe(false);
  });

  it("registers workspace subpages as direct routes", () => {
    expect(settingForPath("/settings/workspace/general")?.id).toBe(
      "workspace-general",
    );
    expect(settingForPath("/settings/workspace/invitations")?.id).toBe(
      "workspace-invitations",
    );
  });
});
