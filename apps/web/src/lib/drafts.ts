import {
  draftChanges,
  mirrorDraft,
  type Draft,
  type MessengerAPI,
} from "@comamessenger/core";

// Drafts belong to the signed-in person: keys carry their id, so the next
// person on this browser never reads them. Set by claimDrafts on sign-in.
let draftOwner = "";
const changes = draftChanges();
const listeners = new Set<() => void>();
export function subscribeDrafts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const draftPrefix = "coma-draft:";
const dirtyPrefix = "coma-draft-dirty:";
const versionPrefix = "coma-draft-version:";

function draftKey(chatID: string, threadID: string | null) {
  return `${draftPrefix}${draftOwner}:${chatID}:${threadID ?? "main"}`;
}

/**
 * Makes `owner` the person whose drafts are read and written, and removes
 * everyone else's drafts (all of them on sign-out, owner null), including
 * drafts saved before keys carried an owner.
 */
export function claimDrafts(owner: string | null) {
  draftOwner = owner ?? "";
  const keep =
    owner === null
      ? null
      : [
          `${dirtyPrefix}${owner}:`,
          `${draftPrefix}${owner}:`,
          `${versionPrefix}${owner}:`,
        ];
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (
      key &&
      (key.startsWith(dirtyPrefix) ||
        key.startsWith(draftPrefix) ||
        key.startsWith(versionPrefix))
    )
      keys.push(key);
  }
  for (const key of keys)
    if (!keep || !keep.some((prefix) => key.startsWith(prefix)))
      localStorage.removeItem(key);
}

export function getLocalDraft(chatID: string, threadID: string | null) {
  return localStorage.getItem(draftKey(chatID, threadID)) ?? "";
}

export function setLocalDraft(
  chatID: string,
  threadID: string | null,
  body: string,
) {
  changes.touch(chatID, threadID);
  const key = draftKey(chatID, threadID);
  localStorage.setItem(key.replace(draftPrefix, dirtyPrefix), "1");
  if (body) localStorage.setItem(key, body);
  else localStorage.removeItem(key);
}

export async function refreshDrafts(api: MessengerAPI) {
  const owner = draftOwner;
  const unchanged = changes.snapshot();
  const drafts = await api.drafts();
  if (owner && owner === draftOwner && owner === api.tokenOwnerID())
    hydrateDrafts(drafts, unchanged);
}

export function hydrateDrafts(drafts: Draft[], unchanged = changes.snapshot()) {
  const remote = new Set(
    drafts.map((d) => draftKey(d.chat_id, d.thread_root_id ?? null)),
  );
  const prefix = versionPrefix + draftOwner + ":";
  for (const version of Object.keys(localStorage).filter((k) =>
    k.startsWith(prefix),
  )) {
    const key = version.replace(versionPrefix, draftPrefix);
    const [chat, scope] = version.slice(prefix.length).split(":");
    if (
      !chat ||
      !scope ||
      remote.has(key) ||
      !unchanged(chat, scope === "main" ? null : scope) ||
      localStorage.getItem(key.replace(draftPrefix, dirtyPrefix))
    )
      continue;
    localStorage.removeItem(key);
    localStorage.removeItem(version);
  }
  for (const draft of drafts) {
    if (!unchanged(draft.chat_id, draft.thread_root_id ?? null)) continue;
    const key = draftKey(draft.chat_id, draft.thread_root_id ?? null);
    const version = key.replace(draftPrefix, versionPrefix);
    if (
      localStorage.getItem(key.replace(draftPrefix, dirtyPrefix)) ||
      Number(localStorage.getItem(version)) > draft.version
    )
      continue;
    localStorage.setItem(key, draft.body);
    localStorage.setItem(version, String(draft.version));
  }
  for (const notify of listeners) notify();
}

export function syncDraft(
  api: MessengerAPI,
  chatID: string,
  threadID: string | null,
) {
  const key = draftKey(chatID, threadID);
  const version = key.replace(draftPrefix, versionPrefix);
  const dirty = key.replace(draftPrefix, dirtyPrefix);
  return mirrorDraft(
    api,
    chatID,
    threadID,
    async () => ({
      body: localStorage.getItem(key) ?? "",
      version: Number(localStorage.getItem(version)),
      dirty: Number(localStorage.getItem(dirty)) === 1 ? 1 : 0,
    }),
    async (sent, next, conflict) => {
      if (
        key !== draftKey(chatID, threadID) ||
        Number(localStorage.getItem(version)) !== sent.version
      )
        return;
      changes.touch(chatID, threadID);
      if (next) localStorage.setItem(version, String(next));
      else localStorage.removeItem(version);
      if ((localStorage.getItem(key) ?? "") === sent.body) {
        if (conflict) localStorage.setItem(dirty, "2");
        else localStorage.removeItem(dirty);
      }
    },
  );
}
