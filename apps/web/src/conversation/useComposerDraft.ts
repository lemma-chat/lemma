import type { DraftReply, ReplyTarget } from "@comamessenger/core";
import { useStore } from "zustand";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  getDraftReply,
  getLocalDraft,
  setLocalDraft,
  syncDraft,
  subscribeDrafts,
} from "../lib/drafts";
import { useMessenger } from "../shell/MessengerContext";

/** One instance per chat or thread. Local edits never wait for a server response. */
export function useComposerDraft(chatID: string, threadID: string | null) {
  const { api, user, coordinator, store } = useMessenger();
  const [body, setBody] = useState(() => getLocalDraft(chatID, threadID));
  const [target, setTarget] = useState<DraftReply | ReplyTarget | undefined>(
    () => getDraftReply(chatID, threadID),
  );
  const current = useStore(store, (state) =>
    target
      ? state.messages[chatID]?.find((item) => item.id === target.id)
      : undefined,
  );
  const source = useQuery({
    queryKey: ["message-context", target?.id],
    queryFn: () => api.messageContext(target!.id, 3),
    enabled: Boolean(!current && target && !("body" in target)),
  });
  const original =
    current ??
    source.data?.messages.find(
      (m) => m.id === target?.id && m.chat_id === chatID,
    );
  const reply =
    target && original ? { ...original, selection: target.selection } : target;
  const [sendError, setSendError] = useState(false);
  const saving = useRef(false);
  const revision = useRef(0);
  useEffect(
    () =>
      subscribeDrafts(() => {
        if (!revision.current) {
          setBody(getLocalDraft(chatID, threadID));
          setTarget(getDraftReply(chatID, threadID));
        }
      }),
    [chatID, threadID],
  );
  useEffect(() => {
    const timer = setTimeout(() => void syncDraft(api, chatID, threadID), 600);
    return () => clearTimeout(timer);
  }, [api, chatID, threadID, body, target]);

  function setReply(next: ReplyTarget | null) {
    setTarget(next ?? undefined);
    revision.current++;
    if (body) {
      try {
        setLocalDraft(chatID, threadID, body, next ?? undefined);
      } catch {
        setSendError(true);
      }
    }
  }
  function updateText(next: string) {
    revision.current++;
    setBody(next);
    coordinator.typing(chatID, Boolean(next), threadID);
    try {
      setLocalDraft(chatID, threadID, next, target);
    } catch {
      setSendError(true);
    }
  }
  function clearText() {
    setTarget(undefined);
    updateText("");
    void syncDraft(api, chatID, threadID);
  }
  async function submit(persist: () => Promise<void>, accepted?: () => void) {
    if (saving.current) return;
    const submitted = revision.current;
    saving.current = true;
    setSendError(false);
    try {
      await persist();
      if (api.tokenOwnerID() !== user.id) return;
      if (submitted === revision.current) clearText();
      accepted?.();
    } catch {
      setSendError(true);
    } finally {
      saving.current = false;
    }
  }
  return {
    reply: reply ?? null,
    setReply,
    body,
    updateText,
    clearText,
    submit,
    sendError,
    setSendError,
    onBlur: () => void syncDraft(api, chatID, threadID),
  };
}
