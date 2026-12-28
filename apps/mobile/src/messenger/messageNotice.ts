import {
  quotePreview,
  shouldShowInAppNotification,
  type Chat,
  type DurableEvent,
  type Message,
  type User,
  type UserPreferences,
} from "@comamessenger/core";

export type NoticeEntry = { chat: string; body: string; url?: string };

export function messageNotice(
  event: DurableEvent,
  chat: Chat,
  user: User,
  prefs: UserPreferences | undefined,
  activeChatID: string | null,
  cachedName: string | undefined,
  t: (key: string, params?: { chat: string }) => string,
): NoticeEntry | null {
  if (
    event.type !== "message.created" ||
    chat.id === activeChatID ||
    event.data.deleted_at ||
    !prefs ||
    !shouldShowInAppNotification(event, user, prefs, chat)
  )
    return null;
  const root =
    typeof event.data.thread_root_id === "string"
      ? event.data.thread_root_id
      : null;
  const direct = chat.kind === "direct";
  const title = root
    ? "noticeThread"
    : direct
      ? "noticeDirect"
      : chat.kind === "channel"
        ? "noticeChannel"
        : "noticeGroup";
  const author =
    typeof event.data.actor_display_name === "string"
      ? event.data.actor_display_name
      : cachedName;
  const preview =
    prefs.push_preview && !event.data.truncated
      ? quotePreview(
          {
            body: typeof event.data.body === "string" ? event.data.body : "",
            files: Array.isArray(event.data.files)
              ? (event.data.files as Message["files"])
              : [],
          },
          {
            deleted: t("previewDeleted"),
            attachment: t("previewAttachment"),
            voice: t("voiceMessage"),
          },
        )
      : t("newMessage");
  const body = preview.replace(/\s+/g, " ").trim();
  return {
    chat: t(title, { chat: chat.display_name }),
    body: !direct && author ? `${author}: ${body}` : body,
    url: root
      ? `/chat/${chat.id}/thread/${root}`
      : `/chat/${chat.id}?message=${event.subject_id}`,
  };
}
