import { APIError, type MessengerAPI } from "./api";

export type DraftReply = NonNullable<import("./types").Draft["reply"]>;
export type DraftCopy = {
  reply?: DraftReply;
  body: string;
  version: number;
  dirty: number;
};

// Keep requests in order per account and composer. Local writes never wait for the network.
const pending = new WeakMap<MessengerAPI, Map<string, Promise<void>>>();
export function mirrorDraft(
  api: MessengerAPI,
  chat: string,
  thread: string | null,
  read: () => Promise<DraftCopy>,
  acknowledge: (
    sent: DraftCopy,
    version: number,
    conflict: boolean,
  ) => Promise<void>,
) {
  const owner = api.tokenOwnerID();
  const key = JSON.stringify([owner, chat, thread]);
  let lanes = pending.get(api);
  if (!lanes) pending.set(api, (lanes = new Map()));
  const job = (lanes.get(key) ?? Promise.resolve())
    .then(async () => {
      const sent = await read();
      const active = () => owner && owner === api.tokenOwnerID();
      if (!sent.dirty || !active()) return;
      try {
        if (!sent.body) {
          await api.deleteDraft(chat, thread ?? undefined, sent.version);
          if (active()) await acknowledge(sent, 0, false);
        } else {
          const result = await api.putDraft(
            chat,
            sent.body,
            sent.version,
            thread ?? undefined,
            ...(sent.reply ? ([sent.reply] as const) : []),
          );
          if (active()) await acknowledge(sent, result.version, false);
        }
      } catch (error) {
        if (!(error instanceof APIError) || error.status !== 409 || !active())
          return;
        // Preserve both versions on conflict. Only a subsequent edit can replace the other device's draft.
        const remote = (await api.drafts()).find(
          (d) => d.chat_id === chat && (d.thread_root_id ?? null) === thread,
        );
        if (active()) await acknowledge(sent, remote?.version ?? 0, true);
      }
    })
    .catch(() => {
      /* Dirty copies survive offline and are retried on the next sync. */
    })
    .finally(() => {
      if (lanes.get(key) === job) lanes.delete(key);
    });
  lanes.set(key, job);
  return job;
}

/** Ignore snapshot rows for composers changed after a list request started,
 * including clears which may already be acknowledged by the time it returns. */
export function draftChanges() {
  let revision = 0;
  const changed = new Map<string, number>();
  const key = (chat: string, thread: string | null) =>
    JSON.stringify([chat, thread]);
  return {
    touch(chat: string, thread: string | null) {
      changed.set(key(chat, thread), ++revision);
    },
    snapshot() {
      const start = revision;
      return (chat: string, thread: string | null) =>
        (changed.get(key(chat, thread)) ?? 0) <= start;
    },
  };
}
