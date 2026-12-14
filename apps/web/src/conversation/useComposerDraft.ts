import { useEffect, useRef, useState } from "react";
import {
  getLocalDraft,
  setLocalDraft,
  syncDraft,
  subscribeDrafts,
} from "../lib/drafts";
import { useMessenger } from "../shell/MessengerContext";

/** One instance per chat or thread. Local edits never wait for a server response. */
export function useComposerDraft(chatID: string, threadID: string | null) {
  const { api, user, coordinator } = useMessenger();
  const [body, setBody] = useState(() => getLocalDraft(chatID, threadID));
  const [sendError, setSendError] = useState(false);
  const saving = useRef(false);
  const revision = useRef(0);
  useEffect(
    () =>
      subscribeDrafts(() => {
        if (!revision.current) setBody(getLocalDraft(chatID, threadID));
      }),
    [chatID, threadID],
  );
  useEffect(() => {
    const timer = setTimeout(() => void syncDraft(api, chatID, threadID), 600);
    return () => clearTimeout(timer);
  }, [api, chatID, threadID, body]);

  function updateText(next: string) {
    revision.current++;
    setBody(next);
    coordinator.typing(chatID, Boolean(next), threadID);
    try {
      setLocalDraft(chatID, threadID, next);
    } catch {
      setSendError(true);
    }
  }
  function clearText() {
    updateText("");
    void syncDraft(api, chatID, threadID);
  }
  async function submit(persist: () => Promise<void>, accepted: () => void) {
    if (saving.current) return;
    const submitted = revision.current;
    saving.current = true;
    setSendError(false);
    try {
      await persist();
      if (api.tokenOwnerID() !== user.id) return;
      if (submitted === revision.current) clearText();
      accepted();
    } catch {
      setSendError(true);
    } finally {
      saving.current = false;
    }
  }
  return {
    body,
    updateText,
    clearText,
    submit,
    sendError,
    setSendError,
    onBlur: () => void syncDraft(api, chatID, threadID),
  };
}
