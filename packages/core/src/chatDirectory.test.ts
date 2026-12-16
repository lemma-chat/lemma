import { describe, expect, it, vi } from "vitest";
import {
  directoryPreviewKey,
  chatListEntries,
  matchesChatQuery,
  openDirectoryRow,
  refreshesDirectory,
  type DirectoryRow,
} from "./chatDirectory";
import { sortChats } from "./folders";
import { chatPreview } from "./chats";
import type { Chat, DurableEvent } from "./types";
import type { MessengerAPI } from "./api";

const person = {
  actor_id: "p",
  display_name: "Елена Миронова",
  handle: "elena",
  avatar_version: 0,
  joined_at: "2026-01-02",
};
const group = {
  id: "g",
  kind: "group" as const,
  name: "Общий",
  empty: true,
  topic: "",
  created_at: "2026-01-01",
};
const chat = {
  id: "dm",
  kind: "direct",
  display_name: person.display_name,
  direct_peer: { ...person, type: "user" },
  created_at: "2026-01-03",
} as Chat;
const directory = {
  people: [person, person, { ...person, actor_id: "self" }],
  chats: [group, group],
};
describe("workspace chat rows", () => {
  it("merges by actor and chat id, preserving joined rows even with stale discovery data", () => {
    const rows = chatListEntries([chat], directory, "self");
    expect(rows.map((r) => r.id)).toEqual(["dm", "g"]);
    expect(matchesChatQuery(rows[0]!, "@ELENA")).toBe(true);
    expect(
      chatListEntries([chat, group as Chat], directory, "self"),
    ).toHaveLength(2);
    expect(chatListEntries([chat], undefined, "self")).toEqual([chat]);
  });
  it("sorts by join time, honors pins and only subscribes when tapped", async () => {
    const api = { joinChat: vi.fn(), createChat: vi.fn() };
    const rows = chatListEntries([], directory, "self") as DirectoryRow[];
    expect(directoryPreviewKey(rows[0]!)).toBe("previewCreated");
    expect(directoryPreviewKey(rows[1]!)).toBe("previewJoined");
    expect(sortChats(rows, []).map((r) => r.id)).toEqual(["person:p", "g"]);
    expect(sortChats(rows, ["g"])[0]?.id).toBe("g");
    expect(matchesChatQuery(rows[1]!, " миронова ")).toBe(true);
    expect(matchesChatQuery(rows[1]!, "@elena")).toBe(true);
    expect(api.joinChat).not.toHaveBeenCalled();
    await openDirectoryRow(api as unknown as MessengerAPI, rows[0]!);
    expect(api.joinChat).toHaveBeenCalledWith("g");
    expect(api.createChat).not.toHaveBeenCalled();
    await openDirectoryRow(api as unknown as MessengerAPI, rows[1]!);
    expect(api.createChat).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "direct",
        visibility: "private",
        member_ids: ["p"],
      }),
    );
  });
  it("replaces empty subtitles once a message arrives", () => {
    const labels = {
      you: "You",
      attachment: "File",
      deleted: "Deleted",
      created: "Chat created",
      channelCreated: "Channel created",
      joined: "Joined",
    };
    expect(chatPreview(chat, "self", labels).text).toBe("Joined");
    expect(chatPreview({ ...chat, kind: "group" }, "self", labels).text).toBe(
      "Chat created",
    );
    expect(chatPreview({ ...chat, kind: "channel" }, "self", labels).text).toBe(
      "Channel created",
    );
    expect(
      chatPreview(
        { ...chat, last_message: { body: "Hello" } } as Chat,
        "self",
        labels,
      ).text,
    ).toBe("Hello");
  });
  it("refreshes when the directory changes, not per message", () => {
    expect(
      refreshesDirectory({ type: "directory.updated" } as DurableEvent),
    ).toBe(true);
    expect(
      refreshesDirectory({ type: "message.created" } as DurableEvent),
    ).toBe(false);
  });
});
