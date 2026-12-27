import {
  mirrorDraft,
  draftChanges,
  type MessengerAPI,
} from "@comamessenger/core";
import { draftStorage } from "./database";

const listeners = new Set<() => void>();

/** Called after any local draft changes; returns the unsubscribe function. */
export function subscribeDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function draftsChanged() {
  for (const listener of listeners) listener();
}

const changes = draftChanges();
export async function refreshDrafts(api: MessengerAPI) {
  const owner = api.tokenOwnerID();
  const unchanged = changes.snapshot();
  const [drafts, local] = await Promise.all([
    api.drafts(),
    draftStorage.synced(),
  ]);
  const remote = new Set(
    drafts.map((d) => d.chat_id + ":" + (d.thread_root_id ?? "")),
  );
  for (const row of local) {
    if (!owner || api.tokenOwnerID() !== owner) return;
    if (
      !remote.has(row.chat_id + ":" + row.thread_root_id) &&
      unchanged(row.chat_id, row.thread_root_id || null)
    )
      await draftStorage.removeSynced(
        row.chat_id,
        row.thread_root_id,
        row.version,
      );
  }
  for (const draft of drafts) {
    if (!owner || api.tokenOwnerID() !== owner) return;
    if (unchanged(draft.chat_id, draft.thread_root_id ?? null))
      await draftStorage.hydrate(
        draft.chat_id,
        draft.thread_root_id ?? null,
        draft.body,
        draft.version,
        draft.reply,
      );
  }
  draftsChanged();
}

export async function saveDraft(
  chat: string,
  thread: string | null,
  body: string,
  reply?: import("@comamessenger/core").DraftReply,
) {
  changes.touch(chat, thread);
  await draftStorage.edit(chat, thread, body, reply);
  draftsChanged();
}

export function syncDraft(
  api: MessengerAPI,
  chat: string,
  thread: string | null,
) {
  return mirrorDraft(
    api,
    chat,
    thread,
    async () => {
      const local = await draftStorage.get(chat, thread);
      return { ...local, dirty: local.dirty === 1 ? 1 : 0 };
    },
    (sent, version, conflict) => {
      changes.touch(chat, thread);
      return draftStorage.acknowledge(chat, thread, sent, version, conflict);
    },
  );
}
