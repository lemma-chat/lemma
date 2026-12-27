import type { MessengerAPI } from "./api";

const pending = new WeakMap<MessengerAPI, Map<string, Promise<boolean>>>();

/** Serialize taps across the reaction bar and menu, even before a refetch renders. */
export async function toggleOwnReaction(
  api: MessengerAPI,
  messageID: string,
  emoji: string,
  actorID: string,
  selected: boolean | undefined,
  refresh: () => Promise<void>,
) {
  let jobs = pending.get(api);
  if (!jobs) pending.set(api, (jobs = new Map()));
  const key = JSON.stringify([actorID, messageID, emoji]);
  const previous = jobs.get(key);
  const next = (async () => {
    // After a failed write the server may still have received it.
    const known = previous ? await previous.catch(() => undefined) : selected;
    const own =
      known ??
      (await api.reactions(messageID)).some(
        (r) => r.actor_id === actorID && r.emoji === emoji,
      );
    if (own) await api.unreact(messageID, emoji);
    else await api.react(messageID, emoji);
    await refresh();
    return !own;
  })();
  jobs.set(key, next);
  try {
    await next;
  } finally {
    if (jobs.get(key) === next) jobs.delete(key);
  }
}
