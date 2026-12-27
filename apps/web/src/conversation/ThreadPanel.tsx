import {
  isReplyTarget,
  agentProgressQuery,
  agentProgressView,
} from "@comamessenger/core";
import { Fragment, useEffect, useMemo, useState } from "react";
import { chatAvatarSource } from "@comamessenger/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ExternalLink,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import type { Chat, ChatMember, ClientMessage } from "@comamessenger/core";
import { hasPermission } from "../settings";
import {
  Avatar,
  Chip,
  EmptyState,
  IconButton,
  InlineError,
  SkeletonRow,
  cx,
} from "../ui";
import { useComposerDraft } from "./useComposerDraft";
import { formatAgePhrase, minuteGap } from "../lib/format";
import { messageMentionFields } from "@comamessenger/core";
import { noteDepartmentSend, useMentionStructure } from "../org/mentions";
import { canManageChat, isChatAdmin, isReadOnly } from "../lib/chats";
import { useIsMobile } from "../lib/useMediaQuery";
import { useMessenger } from "../shell/MessengerContext";
import { useToast } from "../shell/ToastProvider";
import { Composer } from "../composer/Composer";
import {
  AwayMentionNote,
  noteAwaySend,
  useAwayMentionHints,
  useMentionAwayNote,
} from "../status/AwayMentions";
import { MessageRow } from "./MessageRow";
import { AgentStreamRow } from "./AgentStreamRow";
import {
  ComposerScheduleDialog,
  type ScheduleDraft,
} from "../scheduled/ComposerScheduleDialog";

const emptyMessages: ClientMessage[] = [];

export function ThreadPanel({
  chat,
  chatName,
  members,
  rootID,
  onClose,
  variant = "panel",
}: {
  chat: Chat;
  chatName: string;
  members: ChatMember[];
  rootID: string;
  onClose(): void;
  /** "page" — the /threads detail pane: chat-centric header, root card, unread separator. */
  variant?: "panel" | "page";
}) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const isMobile = useIsMobile();
  const { api, user, store, coordinator, outbox, navigate } = useMessenger();
  const isPage = variant === "page";
  const unreadThread = useStore(store, (state) =>
    state.unread.threads.find((item) => item.thread_root_id === rootID),
  );
  const queryClient = useQueryClient();
  const storedMessages = useStore(
    store,
    (state) => state.messages[chat.id] ?? emptyMessages,
  );
  const presence = useStore(store, (state) => state.presence);
  const orgStructure = useMentionStructure();
  const streams = useStore(store, (state) => state.messageStreams);
  const agentStatuses = useStore(store, (state) => state.agentStatuses);
  const query = useQuery({
    queryKey: ["thread", rootID],
    queryFn: () => api.thread(rootID),
  });
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderFailed, setOlderFailed] = useState(false);
  const [jumpID, setJumpID] = useState<string | null>(null);
  const rootQuery = useQuery({
    queryKey: ["message-context", rootID],
    queryFn: () => api.messageContext(rootID, 3),
    enabled:
      query.isSuccess &&
      !storedMessages.some((item) => item.id === rootID) &&
      !query.data.messages.some((item) => item.id === rootID),
  });
  async function loadEarlier() {
    const cursor = query.data?.next_before_seq;
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    setOlderFailed(false);
    try {
      const page = await api.thread(rootID, cursor);
      queryClient.setQueryData<typeof page>(["thread", rootID], (current) =>
        current?.next_before_seq === cursor
          ? { ...page, messages: [...page.messages, ...current.messages] }
          : current,
      );
    } catch {
      setOlderFailed(true);
    } finally {
      setLoadingOlder(false);
    }
  }
  const followed = useQuery({
    queryKey: ["threads"],
    queryFn: () => api.threads(),
  });
  const [followOverride, setFollowOverride] = useState<boolean | null>(null);
  const {
    body,
    reply,
    setReply,
    updateText,
    clearText,
    submit,
    sendError,
    setSendError,
    onBlur,
  } = useComposerDraft(chat.id, rootID);
  const awayHints = useAwayMentionHints(body, members);
  const mentionAwayNote = useMentionAwayNote();
  const [scheduling, setScheduling] = useState<ScheduleDraft | null>(null);

  const following =
    followOverride ??
    Boolean(followed.data?.threads.some((item) => item.root.id === rootID));
  const messages = useMemo(() => {
    const values = [
      ...(rootQuery.data?.messages.filter((m) => m.id === rootID) ?? []),
      ...(query.data?.messages ?? []),
      ...storedMessages.filter(
        (message) => message.id === rootID || message.thread_root_id === rootID,
      ),
    ];
    return [
      ...new Map(values.map((message) => [message.id, message])).values(),
    ].sort((left, right) => left.created_seq - right.created_seq);
  }, [query.data?.messages, rootQuery.data, rootID, storedMessages]);
  const progress = useQuery(
    agentProgressQuery(api, user.id, chat.id, messages, members, rootID),
  );
  const activity = agentProgressView(
    progress.isError ? undefined : progress.data,
    members,
    i18n.language,
  );
  const root = messages.find((message) => message.id === rootID);
  const replies = messages.filter(
    (message) => message.thread_root_id === rootID,
  );
  const replyCount = Math.max(root?.thread_reply_count ?? 0, replies.length);
  useEffect(() => {
    if (!jumpID) return;
    const target = document.getElementById(`thread-message-${jumpID}`);
    if (!target) {
      if (query.data?.next_before_seq && !olderFailed && !loadingOlder)
        void loadEarlier();
      else if (!loadingOlder) setJumpID(null);
      return;
    }
    target.scrollIntoView({ block: "center" });
    target.classList.add("message--highlight");
    window.setTimeout(
      () => target.classList.remove("message--highlight"),
      2400,
    );
    setJumpID(null);
  }, [jumpID, query.data, olderFailed, loadingOlder, messages]);
  const participantCount = new Set(replies.map((message) => message.actor_id))
    .size;
  const lastReply = replies[replies.length - 1];
  // The last reply can be below the fold when a long thread opens.
  const latestSeq = lastReply?.created_seq;
  const latestID = lastReply?.id;
  useEffect(() => {
    if (
      !latestID ||
      !latestSeq ||
      latestSeq >= Number.MAX_SAFE_INTEGER ||
      latestSeq <= (unreadThread?.last_read_seq ?? 0)
    )
      return;
    const target = document.getElementById(`thread-message-${latestID}`);
    if (!target) return;
    let visible = false;
    let requested = false;
    const mark = () => {
      if (!visible || requested || document.visibilityState !== "visible")
        return;
      requested = true;
      void api
        .markThreadRead(rootID, latestSeq)
        .then(() => {
          const { unread, setUnread } = store.getState();
          setUnread({
            ...unread,
            threads: unread.threads.map((item) =>
              item.thread_root_id === rootID && item.last_read_seq < latestSeq
                ? {
                    ...item,
                    last_read_seq: latestSeq,
                    unread_count: 0,
                    mention_count: 0,
                  }
                : item,
            ),
          });
        })
        .catch(() => {
          requested = false;
        });
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      mark();
    });
    observer.observe(target);
    document.addEventListener("visibilitychange", mark);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", mark);
    };
  }, [api, store, rootID, latestID, latestSeq, unreadThread?.last_read_seq]);
  // Replies past the reader's marker — the "new" separator goes before the first of them.
  const firstUnreadID =
    isPage && unreadThread && unreadThread.unread_count > 0
      ? replies.find(
          (message) => message.created_seq > unreadThread.last_read_seq,
        )?.id
      : undefined;
  const canModerate =
    hasPermission(user, "chats.moderate") || isChatAdmin(chat);

  async function toggleFollow() {
    const next = !following;
    setFollowOverride(next);
    try {
      if (next) await api.followThread(rootID);
      else await api.unfollowThread(rootID);
      await queryClient.invalidateQueries({ queryKey: ["threads"] });
    } catch {
      setFollowOverride(!next);
    }
  }
  // The thread composer takes no files, so a scheduled reply is text only.
  function composed(): ScheduleDraft | null {
    if (
      isReplyTarget(reply) &&
      reply.selection &&
      (reply.deleted_at || reply.version !== reply.selection.version)
    ) {
      toast({ message: t("quoteReselect"), tone: "danger" });
      return null;
    }
    const content = body.trim();
    if (!content) return null;
    return {
      body: content,
      body_format: "markdown",
      reply_to_id: reply?.id,
      reply_quote: reply?.selection,
      thread_root_id: rootID,
      ...messageMentionFields(content, {
        members,
        presence,
        structure: orgStructure,
      }),
    };
  }
  function clearComposer() {
    clearText();
  }

  async function send(silent = false) {
    const draft = composed();
    if (!draft) return;
    await submit(async () => {
      const clientMsgID = crypto.randomUUID();
      noteDepartmentSend(clientMsgID, draft.mentioned_department_ids);
      noteAwaySend(chat.id, clientMsgID, awayHints);
      await outbox.queue(chat.id, {
        client_msg_id: clientMsgID,
        ...draft,
        ...(silent ? { silent: true } : {}),
      });
    });
  }
  const refresh = () => void query.refetch();

  return (
    <aside
      className={cx("thread-panel", isPage && "thread-panel--page")}
      aria-label={t("threadTitle")}
    >
      <header
        className={cx(
          "thread-panel__head",
          isPage && "thread-panel__head--page",
        )}
      >
        {isMobile && (
          <IconButton size="icon-lg" label={t("back")} onClick={onClose}>
            <ChevronLeft />
          </IconButton>
        )}
        {isPage && (
          <Avatar
            name={chatName}
            seed={chat.avatar_seed}
            {...chatAvatarSource(chat)}
            size="md"
          />
        )}
        <div className="thread-panel__title">
          <strong className="truncate">
            {isPage ? t("threadIn", { chat: chatName }) : t("threadTitle")}
          </strong>
          <span className="truncate">
            {isPage
              ? [
                  t("threadReplies", { count: replyCount }),
                  !query.data?.next_before_seq &&
                    t("threadParticipants", { count: participantCount }),
                  lastReply &&
                    t("threadLastAgo", {
                      age: formatAgePhrase(lastReply.created_at),
                    }),
                ]
                  .filter(Boolean)
                  .join(" · ")
              : t("threadMeta", {
                  replies: t("threadReplies", { count: replyCount }),
                  chat: chatName,
                })}
          </span>
        </div>
        <Chip
          size={isMobile ? "xl" : "lg"}
          className={cx(
            "thread-panel__follow",
            following && "thread-panel__follow--on",
          )}
          aria-pressed={following}
          onClick={() => void toggleFollow()}
        >
          {following && <Check strokeWidth={2.4} />}
          {following ? t("threadSubscribed") : t("threadSubscribe")}
        </Chip>
        {isPage && !isMobile && (
          <Chip
            size="lg"
            onClick={() => navigate(`/chat/${chat.id}/thread/${rootID}`)}
          >
            {t("threadOpenInChat")}
            <ExternalLink aria-hidden="true" />
          </Chip>
        )}
        {!isMobile && !isPage && (
          <IconButton size="icon-sm" label={t("close")} onClick={onClose}>
            <X />
          </IconButton>
        )}
      </header>
      <div className="thread-panel__scroll">
        {query.isLoading && !root ? (
          <div className="thread-panel__skeleton">
            <SkeletonRow avatar={36} lines={["40%", "100%"]} />
            <SkeletonRow avatar={32} lines={["35%", "85%"]} />
          </div>
        ) : query.isError && !root ? (
          <InlineError
            title={t("threadLoadFailed")}
            retryLabel={t("retry")}
            onRetry={refresh}
          />
        ) : (
          <>
            {root && root.deleted_at ? (
              <div className="thread-panel__root thread-panel__root--deleted">
                <span
                  className="thread-panel__deleted-avatar"
                  aria-hidden="true"
                />
                <div>
                  <strong>{t("threadRootDeleted")}</strong>
                  <small>{t("threadRootDeletedHint")}</small>
                </div>
              </div>
            ) : root ? (
              <div
                className={cx(
                  "thread-panel__root",
                  isPage && "thread-panel__root--ink",
                )}
              >
                <MessageRow
                  progress={activity.rows.get(root.id)}
                  message={root}
                  members={members}
                  author={members.find(
                    (item) => item.actor_id === root.actor_id,
                  )}
                  own={root.actor_id === user.id}
                  canModerate={canModerate}
                  canPin={canManageChat(chat, user.role)}
                  grouped={false}
                  chatName={chatName}
                  onReply={(selection) => setReply({ ...root, selection })}
                  onJump={(id) => navigate(`/chat/${chat.id}?message=${id}`)}
                  onRetry={(id) =>
                    void outbox.retry(id).catch(() => setSendError(true))
                  }
                  onCancelSend={(id) =>
                    void outbox.cancel(id).catch(() => setSendError(true))
                  }
                  onThread={() => undefined}
                  onChanged={refresh}
                  domIDPrefix="thread-message"
                  showThreadIndicator={false}
                />
                {isPage && (
                  <button
                    type="button"
                    className="thread-panel__jump"
                    onClick={() =>
                      navigate(`/chat/${chat.id}?message=${rootID}`)
                    }
                  >
                    {t("threadJumpToMessage")}
                    <ArrowUpRight aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : null}
            {replies.length > 0 ? (
              <div className="thread-panel__separator">
                <span>{t("threadReplies", { count: replyCount })}</span>
                <i aria-hidden="true" />
              </div>
            ) : (
              query.isSuccess && (
                <EmptyState
                  compact
                  title={t("threadEmptyTitle")}
                  hint={t("threadEmptyHint")}
                />
              )
            )}
            {query.data?.next_before_seq && (
              <button
                type="button"
                className="ui-button ui-button--ghost"
                disabled={loadingOlder}
                onClick={() => void loadEarlier()}
              >
                {olderFailed
                  ? t("retry")
                  : loadingOlder
                    ? t("loading")
                    : t("olderReplies")}
              </button>
            )}
            {replies.map((message, index) => {
              const previous = replies[index - 1];
              const row = (
                <Fragment key={message.id}>
                  <MessageRow
                    progress={activity.rows.get(message.id)}
                    message={message}
                    members={members}
                    replyMessage={messages.find(
                      (item) => item.id === message.reply_to_id,
                    )}
                    author={members.find(
                      (item) => item.actor_id === message.actor_id,
                    )}
                    own={message.actor_id === user.id}
                    canModerate={canModerate}
                    canPin={canManageChat(chat, user.role)}
                    grouped={
                      previous?.actor_id === message.actor_id &&
                      minuteGap(previous.created_at, message.created_at) < 5
                    }
                    chatName={chatName}
                    compact
                    onReply={(selection) => setReply({ ...message, selection })}
                    onJump={setJumpID}
                    onRetry={(id) =>
                      void outbox.retry(id).catch(() => setSendError(true))
                    }
                    onCancelSend={(id) =>
                      void outbox.cancel(id).catch(() => setSendError(true))
                    }
                    onThread={() => undefined}
                    onChanged={refresh}
                    domIDPrefix="thread-message"
                    showThreadIndicator={false}
                  />
                  <AwayMentionNote message={message} />
                </Fragment>
              );
              if (message.id !== firstUnreadID) return row;
              return (
                <Fragment key={message.id}>
                  <div className="thread-panel__separator thread-panel__separator--unread">
                    <span>{t("threadNew")}</span>
                    <i aria-hidden="true" />
                  </div>
                  {row}
                </Fragment>
              );
            })}
            {Object.values(streams)
              .filter(
                (stream) =>
                  stream.chatID === chat.id && stream.threadRootID === rootID,
              )
              .map((stream) => (
                <AgentStreamRow
                  key={stream.streamID}
                  body={stream.body}
                  author={members.find(
                    (member) => member.actor_id === stream.actorID,
                  )}
                  state={agentStatuses[stream.runID]?.state ?? "streaming"}
                />
              ))}
          </>
        )}
      </div>
      {sendError && (
        <div role="alert" className="send-error">
          {t("queueFailed")}
        </div>
      )}
      <Composer
        compact
        awayHints={awayHints}
        mentionAwayNote={mentionAwayNote}
        members={members}
        presence={presence}
        structure={orgStructure}
        authorID={user.id}
        body={body}
        setBody={updateText}
        onBlur={onBlur}
        onSend={() => void send()}
        onSendSilent={() => void send(true)}
        onSchedule={() => setScheduling(composed())}
        reply={reply}
        replyAuthor={
          members.find(
            (item) =>
              item.actor_id ===
              (isReplyTarget(reply) ? reply.actor_id : undefined),
          )?.display_name
        }
        onCancelReply={() => setReply(null)}
        readonly={isReadOnly(chat)}
        placeholder={t("threadReplyPlaceholder")}
      />
      {scheduling && (
        <ComposerScheduleDialog
          chatID={chat.id}
          draft={scheduling}
          onScheduled={clearComposer}
          onClose={() => setScheduling(null)}
        />
      )}
    </aside>
  );
}
