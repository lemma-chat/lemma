import type { Chat, DurableEvent, User, UserPreferences } from "./types";

export function shouldShowInAppNotification(
  event: DurableEvent,
  user: User,
  preferences: UserPreferences | null,
  chat?: Chat,
): boolean {
  if (!preferences?.in_app_enabled || event.actor_id === user.id) return false;
  const occurredAt = new Date(event.occurred_at);
  if (
    preferences.snoozed_until &&
    occurredAt < new Date(preferences.snoozed_until)
  )
    return false;
  if (!insideSchedule(occurredAt, user.timezone || "UTC", preferences.schedule))
    return false;
  if (event.type === "reaction.added")
    return Boolean(
      preferences.notify_reactions &&
        event.data.message_author_id === user.id &&
        chat &&
        chat.notify_level !== "none" &&
        chat.notify_level !== "mentions" &&
        (!chat.muted_until || occurredAt >= new Date(chat.muted_until)),
    );
  if (event.type === "member.joined" && event.data.admin_entry === true)
    return Boolean(
      chat &&
        preferences.notify_system &&
        chat.notify_level !== "none" &&
        (!chat.muted_until || occurredAt >= new Date(chat.muted_until)),
    );
  if (event.type === "member.joined") return preferences.notify_invites;
  if (event.type === "member.updated" || event.type === "member.removed")
    return preferences.notify_system;
  if (event.type !== "message.created" || !chat) return false;
  if (chat.muted_until && occurredAt < new Date(chat.muted_until)) return false;
  const mentioned = Array.isArray(event.data.mentioned_actor_ids)
    ? event.data.mentioned_actor_ids.includes(user.id)
    : false;
  if (chat.notify_level === "none") return false;
  if (chat.notify_level === "mentions") return mentioned;
  if (chat.notify_level === "all") return true;
  const messageAllowed =
    preferences.notify_messages === "all" ||
    (preferences.notify_messages === "direct_and_mentions" &&
      (chat.kind === "direct" || mentioned));
  if (!messageAllowed) return false;
  if (!event.data.thread_root_id) return true;
  return (
    preferences.notify_threads === "all" ||
    (preferences.notify_threads === "mentions" && mentioned)
  );
}

function insideSchedule(
  date: Date,
  timezone: string,
  schedule: UserPreferences["schedule"],
): boolean {
  if (!schedule || schedule.from === schedule.to) return true;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const weekdays: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const day = weekdays[parts.weekday];
  if (schedule.days === "weekdays" && (day === 0 || day === 6)) return false;
  if (Array.isArray(schedule.days) && !schedule.days.includes(day))
    return false;
  const current = `${parts.hour}:${parts.minute}`;
  return schedule.from < schedule.to
    ? current >= schedule.from && current < schedule.to
    : current >= schedule.from || current < schedule.to;
}
