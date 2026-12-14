import { canManageChat } from "./chats";
import type { Chat, ChatMember } from "./types";

/**
 * What the reader may do with a chat and its members, as the server decides
 * it (core/internal/chat/chat.go). Used to show or hide actions; the server
 * re-checks every request.
 */
export type ChatViewer = {
  actorID: string;
  /** Role in the workspace: owner, admin or member. */
  orgRole: string;
  /** Workspace permissions; `chats.moderate` manages any group or channel. */
  permissions: readonly string[];
};

export type ChatRole = "owner" | "admin" | "member";

export type ChatRights = {
  /** Name, description, visibility and photo use the same management right. */
  edit: boolean;
  /** Add people: chat and workspace administrators. */
  addMembers: boolean;
  /** Pin and unpin messages: the server's `chat.manage`. */
  pin: boolean;
  /** Leave the chat; a direct chat cannot be left. */
  leave: boolean;
  /**
   * The reader is the only owner: the server refuses to let them leave until
   * someone else becomes an owner.
   */
  lastOwner: boolean;
  /** Archive for everyone: chat and workspace administrators. */
  archive: boolean;
};

export type MemberRights = {
  /** Roles the member can be given now, without their current one. */
  roles: ChatRole[];
  remove: boolean;
};

const chatRoles: ChatRole[] = ["owner", "admin", "member"];

/** Owners among the members; the last one may not step down or leave. */
export function ownerCount(members: readonly ChatMember[]) {
  return members.filter((member) => member.role === "owner").length;
}

export function chatRights(
  chat: Chat,
  viewer: ChatViewer,
  members: readonly ChatMember[] = [],
): ChatRights {
  const shared = chat.kind !== "direct";
  const manager = canManageChat(chat, viewer.orgRole);
  const lastOwner =
    shared && chat.role === "owner" && members.length > 0
      ? ownerCount(members) <= 1
      : false;
  return {
    edit: manager,
    addMembers: manager,
    pin: manager,
    leave: shared,
    lastOwner,
    archive: manager,
  };
}

/**
 * Role changes and removal of one member. The reader acts on others only —
 * leaving is a separate action. Ownership is given and taken by owners; the
 * last owner keeps the role. Agents keep the member role: the web shows them
 * with an agent tag instead.
 */
export function memberRights(
  chat: Chat,
  viewer: ChatViewer,
  target: ChatMember,
  members: readonly ChatMember[],
): MemberRights {
  const none: MemberRights = { roles: [], remove: false };
  if (chat.kind === "direct" || target.actor_id === viewer.actorID) return none;
  if (!canManageChat(chat, viewer.orgRole)) return none;
  const owner = chat.role === "owner";
  const targetOwner = target.role === "owner";
  if (targetOwner && !owner) return none;
  const soleOwner = targetOwner && ownerCount(members) <= 1;
  const roles =
    target.type === "agent"
      ? []
      : chatRoles.filter(
          (role) =>
            role !== target.role &&
            (role !== "owner" || owner) &&
            !(soleOwner && role !== "owner"),
        );
  return { roles, remove: !soleOwner };
}
