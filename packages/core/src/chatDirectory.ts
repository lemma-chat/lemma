import type { MessengerAPI } from "./api";
import { directChatRequest } from "./chatCreation";
import type {
  Chat,
  DirectoryChat,
  DirectoryPerson,
  DurableEvent,
} from "./types";

export type ChatDirectory = {
  chats: DirectoryChat[];
  people?: DirectoryPerson[];
};

// Only list and search surfaces see these rows. They must never be treated
// as memberships by the composer, unread counts, notifications or folders.
export type DirectoryRow = {
  id: string;
  display_name: string;
  created_at: string;
  last_message_at?: never;
} & (
  | { directory: "person"; kind: "direct"; person: DirectoryPerson }
  | {
      directory: "public";
      kind: DirectoryChat["kind"];
      person?: never;
      empty?: boolean;
    }
);

export function directoryPreviewKey(row: DirectoryRow) {
  if (row.directory === "person") return "previewJoined";
  if (row.kind === "channel")
    return row.empty ? "previewChannelCreated" : "directoryChannel";
  return row.empty ? "previewCreated" : "directoryGroup";
}
export type ChatListEntry = Chat | DirectoryRow;

export function chatDirectoryQuery(api: MessengerAPI, userID: string) {
  return {
    queryKey: ["chat-directory", userID, api.apiURL],
    queryFn: () => api.chatDirectory(),
    staleTime: 30_000,
    retry: 1,
  };
}

export function refreshesDirectory(event: DurableEvent) {
  return (
    event.type === "directory.updated" ||
    event.type === "org.updated" ||
    event.type === "actor.avatar.updated" ||
    event.type === "member.removed" ||
    event.type === "member.joined"
  );
}

export function chatListEntries(
  chats: Chat[],
  directory: ChatDirectory | undefined,
  ownID: string,
): ChatListEntry[] {
  if (!directory?.chats) return chats;
  const joined = new Set(chats.map((chat) => chat.id));
  const peers = new Set(chats.map((chat) => chat.direct_peer?.actor_id));
  peers.add(ownID);
  const rows: ChatListEntry[] = [...chats];
  for (const chat of directory.chats) {
    if (joined.has(chat.id)) continue;
    joined.add(chat.id);
    rows.push({
      directory: "public",
      empty: chat.empty,
      id: chat.id,
      kind: chat.kind,
      display_name: chat.name,
      created_at: chat.created_at,
    });
  }
  for (const person of directory.people ?? []) {
    if (peers.has(person.actor_id)) continue;
    peers.add(person.actor_id);
    rows.push({
      directory: "person",
      id: "person:" + person.actor_id,
      kind: "direct",
      display_name: person.display_name,
      created_at: person.joined_at,
      person,
    });
  }
  return rows;
}

export function matchesChatQuery(
  row: ChatListEntry,
  query: string,
  includeBody = false,
) {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  const peer = "directory" in row ? row.person : row.direct_peer;
  return [
    row.display_name,
    peer && "@" + peer.handle,
    includeBody && !("directory" in row) && row.last_message?.body,
  ].some((value) => value && value.toLocaleLowerCase().includes(needle));
}

export function openDirectoryRow(api: MessengerAPI, row: DirectoryRow) {
  return row.person
    ? api.createChat(directChatRequest(row.person.actor_id))
    : api.joinChat(row.id);
}
