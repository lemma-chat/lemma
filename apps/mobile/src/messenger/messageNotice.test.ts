import { describe, expect, it } from "vitest";
import type {
  Chat,
  DurableEvent,
  User,
  UserPreferences,
} from "@comamessenger/core";
import { messageNotice } from "./messageNotice";

const event: DurableEvent = {
  op: "event",
  type: "message.created",
  seq: 4,
  actor_id: "sender",
  chat_id: "work",
  subject_id: "msg",
  occurred_at: "2026-12-26T12:00:00Z",
  data: { actor_display_name: "Anna", body: "Hi\nthere" },
};
const chat = {
  id: "work",
  display_name: "Team",
  kind: "group",
  notify_level: "default",
} as Chat;
const prefs = {
  in_app_enabled: true,
  push_preview: true,
  notify_messages: "all",
  notify_threads: "all",
} as UserPreferences;
const user = { id: "me", timezone: "UTC" } as User;
const t = (key: string, params?: { chat: string }) =>
  params ? `${key} · ${params.chat}` : key;
function show(
  incoming = event,
  room = chat,
  settings = prefs,
  active = "other",
) {
  return messageNotice(incoming, room, user, settings, active, undefined, t);
}

describe("foreground messages", () => {
  it("names the chat then the sender without loading members and links to the message", () => {
    expect(show()).toEqual({
      chat: "noticeGroup · Team",
      body: "Anna: Hi there",
      url: "/chat/work?message=msg",
    });
    expect(
      show(event, { ...chat, kind: "direct", display_name: "Anna" }),
    ).toMatchObject({ chat: "noticeDirect · Anna", body: "Hi there" });
  });
  it("honours privacy even on thread replies", () => {
    expect(
      show(
        { ...event, data: { ...event.data, thread_root_id: "root" } },
        chat,
        { ...prefs, push_preview: false },
      ),
    ).toEqual({
      chat: "noticeThread · Team",
      body: "Anna: newMessage",
      url: "/chat/work/thread/root",
    });
  });
  it("skips the current chat, own messages, muted chats and disabled notifications", () => {
    expect(show(event, chat, prefs, chat.id)).toBeNull();
    expect(show({ ...event, actor_id: user.id })).toBeNull();
    expect(
      show(event, { ...chat, muted_until: "2027-01-01T12:00:00Z" }),
    ).toBeNull();
    expect(show(event, { ...chat, notify_level: "mentions" })).toBeNull();
    expect(show(event, chat, { ...prefs, in_app_enabled: false })).toBeNull();
    expect(
      show({
        ...event,
        data: { ...event.data, deleted_at: event.occurred_at },
      }),
    ).toBeNull();
  });
});
