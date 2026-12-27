import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStore } from "zustand";
import {
  decodeMentions,
  encodeMentions,
  feedRows,
  isChatAdmin,
  isReadOnly,
  mentionedActorIDs,
  mentionedDepartmentIDs,
  messageMentionFields,
  typingScope,
  updateMentionText,
  type ClientMessage,
  type DraftReply,
  type ReplyTarget,
  type FileMetadata,
  type Message,
  type MessagePage,
} from "@comamessenger/core";
import { draftStorage } from "@/lib/database";
import { isNetworkError } from "@/lib/errors";
import { cachedMessages, withCache } from "@/messenger/cache";
import { saveDraft, subscribeDrafts, syncDraft } from "@/lib/drafts";
import { useMessenger } from "@/messenger/MessengerProvider";
import { useSignedIn } from "@/session/SessionProvider";
import { useOrg } from "@/org/useOrg";
import { noteSentMessage } from "@/org/mentionNotes";

const noMessages: ClientMessage[] = [];

// Focus and blur of stacked screens can arrive in either order; only the
// screen that subscribed last may release the realtime subscription.
let subscriptionOwner: object | null = null;
const typingRepeatMs = 3000;

function sortedUnique(messages: ClientMessage[]) {
  return [
    ...new Map(messages.map((message) => [message.id, message])).values(),
  ].sort((left, right) => left.created_seq - right.created_seq);
}

/**
 * State of one conversation feed — the chat itself or a thread inside it:
 * history and pagination, read markers, drafts, typing and sending.
 */
export function useConversation(
  chatID: string,
  threadRootID: string | null,
  focusMessageID: string | null = null,
) {
  const { api, user } = useSignedIn();
  const { store, coordinator, outbox, scheduleReload } = useMessenger();
  // @отдел goes to mentioned_department_ids with org_structure (wave 2).
  const { structure } = useOrg();
  const queryClient = useQueryClient();
  const chat = useStore(store, (state) => state.chats[chatID]);
  const stored = useStore(
    store,
    (state) => state.messages[chatID] ?? noMessages,
  );
  const presence = useStore(store, (state) => state.presence);
  const typingActions = useStore(
    store,
    (state) => state.typingActions[typingScope(chatID, threadRootID)],
  );
  const lastSeen = useStore(store, (state) => state.lastSeen);
  const streamsByID = useStore(store, (state) => state.messageStreams);
  const statusesByRun = useStore(store, (state) => state.agentStatuses);
  const membersQuery = useQuery({
    queryKey: ["members", chatID],
    queryFn: () => withCache(`members:${chatID}`, () => api.members(chatID)),
    staleTime: 60_000,
  });
  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const threadKey = ["thread", threadRootID] as const;
  const threadQuery = useQuery({
    queryKey: threadKey,
    queryFn: () => api.thread(threadRootID!),
    enabled: threadRootID !== null,
  });

  const rootQuery = useQuery({
    queryKey: ["message-context", threadRootID],
    queryFn: () => api.messageContext(threadRootID!, 3),
    enabled: Boolean(
      threadRootID &&
        threadQuery.isSuccess &&
        !stored.some((item) => item.id === threadRootID) &&
        !threadQuery.data.messages.some((item) => item.id === threadRootID),
    ),
  });
  const [loading, setLoading] = useState(threadRootID === null);
  const [loadError, setLoadError] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [unreadAnchor, setUnreadAnchor] = useState(0);
  // Opened from search: the feed shows a window around this message.
  const [focused, setFocused] = useState(focusMessageID);
  const [hasLater, setHasLater] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const loadingOlder = useRef(false);
  const lastReadRequested = useRef(0);
  const lastTyping = useRef(0);

  const messages = useMemo(() => {
    if (threadRootID === null)
      return stored.filter((message) => !message.thread_root_id);
    return sortedUnique([
      ...(rootQuery.data?.messages.filter((item) => item.id === threadRootID) ??
        []),
      ...(threadQuery.data?.messages ?? []),
      ...stored.filter(
        (message) =>
          message.id === threadRootID ||
          message.thread_root_id === threadRootID,
      ),
    ]);
  }, [stored, rootQuery.data, threadQuery.data, threadRootID]);
  const rows = useMemo(
    () => feedRows(messages, unreadAnchor),
    [messages, unreadAnchor],
  );

  const loadLatest = useCallback(async () => {
    const unread = store.getState().unread;
    const marker =
      threadRootID === null
        ? unread.chats.find((item) => item.chat_id === chatID)
        : unread.threads.find((item) => item.thread_root_id === threadRootID);
    const anchor = marker && marker.unread_count > 0 ? marker.last_read_seq : 0;
    setUnreadAnchor(anchor);
    lastReadRequested.current = marker?.last_read_seq ?? 0;
    if (threadRootID !== null) return;
    setLoadError(false);
    if (!store.getState().messages[chatID]?.length) {
      const saved = await cachedMessages(chatID).catch(() => []);
      if (saved.length && !store.getState().messages[chatID]?.length) {
        store.getState().replaceMessages(chatID, saved);
        setLoading(false);
      }
    }
    try {
      if (focused) {
        const window = await api.messageContext(focused, 51);
        store.getState().replaceMessages(
          chatID,
          window.messages.filter((message) => !message.thread_root_id),
        );
        setHasOlder(window.has_earlier);
        setHasLater(window.has_later);
        return;
      }
      const page = await api.messages(chatID, { limit: 50 });
      store.getState().replaceMessages(chatID, page.messages);
      setHasOlder(page.next_before_seq != null);
      setHasLater(false);
    } catch (cause) {
      // Saved messages stay readable offline; the banner explains why.
      if (!(isNetworkError(cause) && store.getState().messages[chatID]?.length))
        setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [api, chatID, focused, store, threadRootID]);

  useEffect(() => {
    void loadLatest();
  }, [loadLatest]);

  useEffect(() => {
    if (threadRootID !== null && threadQuery.data)
      setHasOlder(threadQuery.data.next_before_seq != null);
  }, [threadQuery.data, threadRootID]);

  // The screen on top owns the realtime subscription; returning from a thread
  // hands it back to the chat.
  useFocusEffect(
    useCallback(() => {
      const owner = {};
      subscriptionOwner = owner;
      store.getState().setActive(chatID);
      coordinator.subscribe(chatID, threadRootID);
      return () => {
        coordinator.typing(chatID, false, threadRootID);
        if (subscriptionOwner !== owner) return;
        subscriptionOwner = null;
        store.getState().setActive(null);
        coordinator.subscribe(null, null);
      };
    }, [chatID, coordinator, store, threadRootID]),
  );

  const loadOlder = useCallback(async () => {
    const first = messages.find(
      (message) => message.created_seq < Number.MAX_SAFE_INTEGER,
    );
    if (!hasOlder || loadingOlder.current || !first) return;
    loadingOlder.current = true;
    setOlderFailed(false);
    try {
      if (threadRootID === null) {
        const page = await api.messages(chatID, {
          beforeSeq: first.created_seq,
        });
        store.getState().prependMessages(chatID, page.messages);
        setHasOlder(page.next_before_seq != null);
      } else {
        const cursor = threadQuery.data?.next_before_seq;
        if (!cursor) return;
        const page = await api.thread(threadRootID, cursor);
        queryClient.setQueryData<MessagePage>(threadKey, (current) => ({
          messages: sortedUnique([
            ...page.messages,
            ...(current?.messages ?? []),
          ]),
          next_before_seq: page.next_before_seq,
        }));
        setHasOlder(page.next_before_seq != null);
      }
    } catch {
      setOlderFailed(true);
    } finally {
      loadingOlder.current = false;
    }
    // threadKey is derived from threadRootID.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    api,
    chatID,
    hasOlder,
    messages,
    queryClient,
    store,
    threadRootID,
    threadQuery.data?.next_before_seq,
  ]);

  /** Marks everything shown as read; called while the reader is at the bottom. */
  const markRead = useCallback(() => {
    const latest = messages.at(-1)?.created_seq ?? 0;
    if (
      !latest ||
      latest >= Number.MAX_SAFE_INTEGER ||
      latest <= lastReadRequested.current
    )
      return;
    lastReadRequested.current = latest;
    const request =
      threadRootID === null
        ? api.markRead(chatID, latest)
        : api.markThreadRead(threadRootID, latest);
    void request
      .then(() => {
        const unread = store.getState().unread;
        store.getState().setUnread(
          threadRootID === null
            ? {
                ...unread,
                chats: unread.chats.map((item) =>
                  item.chat_id === chatID
                    ? {
                        ...item,
                        unread_count: 0,
                        mention_count: 0,
                        last_read_seq: latest,
                      }
                    : item,
                ),
              }
            : {
                ...unread,
                threads: unread.threads.map((item) =>
                  item.thread_root_id === threadRootID
                    ? { ...item, unread_count: 0, last_read_seq: latest }
                    : item,
                ),
              },
        );
      })
      .catch(() => {
        lastReadRequested.current = 0;
      });
  }, [api, chatID, messages, store, threadRootID]);

  // Drafts: local copy at once, server mirror after a pause in typing.
  const [replyTarget, setReplyTarget] = useState<DraftReply | ReplyTarget>();
  const original = messages.find((item) => item.id === replyTarget?.id);
  const replyQuery = useQuery({
    queryKey: ["message-context", replyTarget?.id],
    queryFn: () => api.messageContext(replyTarget!.id, 3),
    enabled: Boolean(replyTarget && !("body" in replyTarget) && !original),
  });
  const replySource =
    original ??
    replyQuery.data?.messages.find(
      (item) => item.chat_id === chatID && item.id === replyTarget?.id,
    );
  const reply = useMemo(
    () =>
      replyTarget && replySource
        ? { ...replySource, selection: replyTarget.selection }
        : replyTarget,
    [replyTarget, replySource],
  );
  const [body, setBody] = useState("");
  const revision = useRef(0);
  const [draftError, setDraftError] = useState(false);
  const pendingWrite = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    let read = 0;
    const load = () => {
      if (revision.current) return;
      const ticket = ++read;
      void draftStorage
        .get(chatID, threadRootID)
        .then((draft) => {
          if (active && ticket === read && !revision.current) {
            setReplyTarget(draft.reply);
            setBody(draft.body);
          }
        })
        .catch(() => {
          if (active) setDraftError(true);
        });
    };
    load();
    const unsubscribe = subscribeDrafts(load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [chatID, threadRootID]);
  const flushDraft = useCallback(() => {
    void pendingWrite.current.then(() => syncDraft(api, chatID, threadRootID));
  }, [api, chatID, threadRootID]);
  useFocusEffect(
    useCallback(() => {
      const sub = AppState.addEventListener("change", (state) => {
        if (state !== "active") flushDraft();
      });
      return () => {
        sub.remove();
        flushDraft();
      };
    }, [flushDraft]),
  );
  useEffect(() => {
    const timer = setTimeout(flushDraft, 600);
    return () => clearTimeout(timer);
  }, [flushDraft, body, replyTarget]);

  const chooseReply = useCallback(
    (target?: ReplyTarget) => {
      revision.current++;
      setReplyTarget(target);
      if (body)
        pendingWrite.current = saveDraft(chatID, threadRootID, body, target)
          .then(() => setDraftError(false))
          .catch(() => setDraftError(true));
    },
    [chatID, threadRootID, body],
  );

  const changeBody = useCallback(
    (next: string) => {
      revision.current++;
      setBody(next);
      pendingWrite.current = saveDraft(chatID, threadRootID, next, replyTarget)
        .then(() => setDraftError(false))
        .catch(() => setDraftError(true));
      const now = Date.now();
      if (next && now - lastTyping.current > typingRepeatMs) {
        lastTyping.current = now;
        coordinator.typing(chatID, true, threadRootID);
      } else if (!next) {
        lastTyping.current = 0;
        coordinator.typing(chatID, false, threadRootID);
      }
    },
    [chatID, coordinator, threadRootID, replyTarget],
  );

  /**
   * Captures the composer text and returns the step
   * that queues the message with its files. Media still uploading send
   * later: their bubble waits in the feed until the files are up.
   */
  const takeDraft = useCallback(
    (replyTo: DraftReply | null, options: { silent?: boolean } = {}) => {
      const content = body.trim();
      const submitted = revision.current;
      const mentioned = messageMentionFields(content, {
        members,
        presence,
        structure,
      });
      // Known before sending: «видно только вам» under the message keys on it.
      const clientMsgID = crypto.randomUUID();
      return {
        content,
        clientMsgID,
        clear: () => {
          if (submitted === revision.current) {
            setReplyTarget(undefined);
            changeBody("");
            flushDraft();
          }
        },
        deliver: async (files: FileMetadata[]) => {
          if ((!content && !files.length) || (chat && isReadOnly(chat))) return;
          // «Уведомлены N человек из отдела …» under messages of this session.
          if (mentioned.mentioned_department_ids?.length)
            noteSentMessage(clientMsgID);
          await outbox.queue(
            chatID,
            {
              client_msg_id: clientMsgID,
              body: content,
              body_format: "markdown",
              reply_to_id: replyTo?.id,
              reply_quote: replyTo?.selection,
              thread_root_id: threadRootID ?? undefined,
              ...mentioned,
              file_ids: files.length ? files.map((file) => file.id) : undefined,
              // Recipients are notified as usual, without sound or vibration.
              ...(options.silent ? { silent: true } : {}),
            },
            { files },
          );
        },
      };
    },
    [
      body,
      chat,
      chatID,
      changeBody,
      flushDraft,
      members,
      outbox,
      presence,
      structure,
      threadRootID,
    ],
  );

  const send = useCallback(
    async (
      replyTo: ClientMessage | null,
      files: FileMetadata[] = [],
      options: { silent?: boolean } = {},
    ) => {
      const content = body.trim();
      if ((!content && !files.length) || (chat && isReadOnly(chat))) return;
      const draft = takeDraft(replyTo, options);
      await draft.deliver(files);
      draft.clear();
    },
    [body, chat, takeDraft],
  );

  const edit = useCallback(
    async (message: ClientMessage, nextText: string) => {
      const original = decodeMentions(message.body);
      if (!nextText.trim() || nextText === original.text) return;
      const nextBody = encodeMentions(updateMentionText(original, nextText));
      const departmentIDs = structure?.departments.map((item) => item.id);
      const departments = departmentIDs
        ? mentionedDepartmentIDs(nextBody, departmentIDs)
        : [];
      const updated = await api.updateMessage(message.id, {
        body: nextBody,
        body_format: "markdown",
        expected_version: message.version,
        mentioned_actor_ids: mentionedActorIDs(nextBody, departmentIDs),
        ...(departments.length
          ? { mentioned_department_ids: departments }
          : {}),
      });
      store.getState().reconcile(updated);
      scheduleReload();
    },
    [api, scheduleReload, store, structure],
  );

  /** Applies a message returned by a command (a card press) before its event arrives. */
  const applyMessage = useCallback(
    (updated: Message) => store.getState().reconcile(updated),
    [store],
  );

  const remove = useCallback(
    async (message: ClientMessage) => {
      store.getState().reconcile(await api.deleteMessage(message.id));
      scheduleReload();
    },
    [api, scheduleReload, store],
  );

  const typingNames = Object.keys(typingActions ?? {})
    .filter((id) => id !== user.id)
    .map((id) => members.find((member) => member.actor_id === id)?.display_name)
    .filter((name): name is string => Boolean(name));

  const streams = Object.values(streamsByID).filter(
    (stream) =>
      stream.chatID === chatID && stream.threadRootID === threadRootID,
  );
  const workingAgents = Object.values(statusesByRun).filter(
    (status) =>
      status.chatID === chatID &&
      status.threadRootID === threadRootID &&
      (status.state === "thinking" ||
        status.state === "tool" ||
        status.state === "streaming"),
  );
  const retryOutbox = useCallback(
    (id: string) => void outbox.retry(id).catch(() => setDraftError(true)),
    [outbox],
  );
  const cancelSend = useCallback(
    (id: string) => void outbox.cancel(id).catch(() => setDraftError(true)),
    [outbox],
  );

  /** Leaves the search window for the latest messages. */
  const jumpToLatest = useCallback(() => setFocused(null), []);

  return {
    chat,
    applyMessage,
    focusedMessageID: focused,
    hasLater,
    jumpToLatest,
    streams,
    workingAgents,
    members,
    rows,
    messages,
    loading: threadRootID === null ? loading : threadQuery.isPending,
    loadError: threadRootID === null ? loadError : threadQuery.isError,
    retry:
      threadRootID === null ? loadLatest : () => void threadQuery.refetch(),
    hasOlder,
    olderFailed,
    loadOlder,
    markRead,
    body,
    changeBody,
    reply,
    chooseReply,
    clearDraft: () => {
      setReplyTarget(undefined);
      changeBody("");
    },
    setBody,
    send,
    takeDraft,
    edit,
    remove,
    retryOutbox,
    cancelSend,
    draftError,
    typingNames,
    typingActions,
    presence,
    lastSeen,
    agentStatuses: Object.values(statusesByRun),
    readonly: chat ? isReadOnly(chat) : false,
    canModerate:
      user.permissions.includes("chats.moderate") ||
      (chat ? isChatAdmin(chat) : false),
  };
}
