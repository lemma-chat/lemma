import type { AgentProgressRow } from "@comamessenger/core";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Clock3,
  Copy,
  CornerUpLeft,
  Eye,
  Forward,
  Link2,
  ListChecks,
  MessagesSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  SmilePlus,
  Star,
  StarOff,
  Trash2,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  groupReactions,
  selectedQuote, toggleOwnReaction,
  canMakeTask,
  typingScope,
  compactUUID,
  decodeMentions,
  encodeMentions,
  mentionedActorIDs,
  mentionedDepartmentIDs,
  messagePlainText,
  orgKeys,
  renderableBlocks,
  taskDraftFromMessage,
  updateMentionText,
  type ChatMember,
  type ClientMessage,
  type Message,
  type OrgStructure,
} from "@comamessenger/core";
import {
  Button, Dialog,
  Avatar,
  AvatarStack,
  FloatingPopover,
  IconButton,
  Menu,
  MenuDivider,
  MenuItem,
  cx,
} from "../ui";
import { Markdown } from "../markdown";
import { formatTime } from "../lib/format";
import { EmojiPickerPanel, quickReactions } from "../lib/emoji";
import { useMessenger } from "../shell/MessengerContext";
import { useToast } from "../shell/ToastProvider";
import { ConfirmDialog } from "../dialogs/ConfirmDialog";
import { ForwardMessageDialog } from "../dialogs/ForwardMessageDialog";
import { MessageDetailsDialog } from "../dialogs/MessageDetailsDialog";
import { MessageFile } from "./MessageFile";
import { useThreadPreview } from "./useThreadPreview";
import { saveFailureKey, useSaveMessage, useSavedIDs } from "./useSaved";
import { MessageBlocksView } from "../agentchat/MessageBlocksView";
import { AgentWhy } from "../agentchat/AgentWhy";
import { RequestMessage } from "../requests/RequestMessage";
import { TaskMessage } from "../tasks/TaskMessage";
import { PollMessage } from "../polls/PollMessage";
import { PollEditDialog } from "../polls/PollEditDialog";
import { CreateTaskDialog } from "../tasks/CreateTask";
import { isReadOnly } from "../lib/chats";
import { useStore } from "zustand";
import { useWorkplaceFeatures } from "../requests/format";
import { ReminderPicker } from "../reminders/ReminderPicker";
import { MessageContent } from "./MessageContent";
import {
  reminderWhenText,
  useMessageReminder,
  useReminderActions,
} from "../reminders/useReminders";

export type MessageRowProps = {
  progress?: AgentProgressRow;
  message: ClientMessage;
  members: ChatMember[];
  replyMessage?: ClientMessage;
  author?: ChatMember;
  own: boolean;
  canModerate: boolean;
  grouped: boolean;
  chatName: string;
  pinned?: boolean;
  /** Owner or admin of the chat: may pin and unpin (`chat.manage`). */
  canPin?: boolean;
  onReply(selection?: Message["reply_quote"]): void;
  onJump(id: string): void;
  onRetry(id: string): void;
  onCancelSend?(id: string): void;
  onThread(): void;
  onChanged(value: Message): void;
  onPinnedChanged?(): void;
  domIDPrefix?: string;
  showThreadIndicator?: boolean;
  compact?: boolean;
  /** Details on a request: the answers panel. */
  onOpenRequest?(messageID: string): void;
};

export function MessageRow({
  progress,
  message,
  members,
  replyMessage,
  author,
  own,
  canModerate,
  grouped,
  chatName,
  pinned = false,
  canPin = false,
  onReply,
  onJump,
  onRetry,
  onCancelSend,
  onThread,
  onChanged,
  onPinnedChanged,
  domIDPrefix = "message",
  showThreadIndicator = true,
  compact = false,
  onOpenRequest,
}: MessageRowProps) {
  const { t } = useTranslation();
  const { api, user, store } = useMessenger();
  const queryClient = useQueryClient();
  const chatReadonly = useStore(store, (state) => {
    const chat = state.chats[message.chat_id];
    return chat ? isReadOnly(chat) : false;
  });
  const [expanded, setExpanded] = useState(false);
  const [makingTask, setMakingTask] = useState(false);
  const { toast } = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [selection, setSelection] = useState<Message["reply_quote"]>();
  const quoteField = useRef<HTMLTextAreaElement>(null);
  // WebKit selection handles can change the range without a key or mouse event.
  useEffect(() => {
    const field = quoteField.current;
    if (!quoting || !field) return;
    const sync = () => {
      if (document.activeElement === field)
        setSelection(selectedQuote(message, field.selectionStart, field.selectionEnd));
    };
    field.addEventListener("select", sync);
    document.addEventListener("selectionchange", sync);
    return () => {
      field.removeEventListener("select", sync);
      document.removeEventListener("selectionchange", sync);
    };
  }, [quoting, message]);
  function selectPassage({currentTarget}: SyntheticEvent<HTMLTextAreaElement>) {
    setSelection(selectedQuote(message, currentTarget.selectionStart, currentTarget.selectionEnd));
  }
  useEffect(() => {
    if (!selection || quoting) return;
    const clear = () => {
      const part = window.getSelection()?.toString().replace(/\s+/g, " ").trim();
      if (selection.version !== message.version ||
          part !== messagePlainText(message.body).slice(selection.start, selection.end))
        setSelection(undefined);
    };
    clear();
    document.addEventListener("selectionchange", clear);
    return () => document.removeEventListener("selectionchange", clear);
  }, [selection, quoting, message.version, message.body]);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editingPoll, setEditingPoll] = useState(false);
  const [editText, setEditText] = useState("");
  const [busy, setBusy] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const reactionsQuery = useQuery({
    queryKey: ["message-reactions", message.id, "summary", message.reaction_summary],
    queryFn: async () => groupReactions(await api.reactions(message.id), user.id),
    initialData: message.reaction_summary,
    staleTime: message.reaction_summary ? Infinity : 15_000,
    enabled: !message.deleted_at && (!message.delivery || message.delivery === "sent"),
  });
  const replyQuery = useQuery({
    queryKey: ["message-context", message.reply_to_id],
    queryFn: () => api.messageContext(message.reply_to_id!),
    enabled: Boolean(message.reply_to_id && !replyMessage),
    staleTime: 5 * 60_000,
  });
  const threadPreview = useThreadPreview(message, showThreadIndicator);
  const persisted = !message.delivery || message.delivery === "sent";
  const savedIDs = useSavedIDs(persisted ? message.chat_id : undefined);
  const saved = persisted && savedIDs.has(message.id);
  const setSaved = useSaveMessage();
  const features = useWorkplaceFeatures();
  const reminder = useMessageReminder(
    persisted && features.reminders ? message.chat_id : undefined,
    message.id,
  );
  const reminderActions = useReminderActions();
  const [reminding, setReminding] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);
  const request = message.request && !message.deleted_at ? message.request : null;
  const task = message.task && !message.deleted_at ? message.task : null;
  const poll = message.poll && !message.deleted_at ? message.poll : null;
  const makeTaskShown = canMakeTask({
    tasks: features.tasks && !chatReadonly,
    persisted,
    hasText: Boolean(messagePlainText(message.body).trim()),
    messageType: message.type,
  });
  const resolvedReply =
    replyMessage ?? replyQuery.data?.messages.find((item) => item.id === message.reply_to_id);
  const replyAuthor = members.find((item) => item.actor_id === resolvedReply?.actor_id);
  const name = author?.display_name ?? (own ? t("you") : t("participant"));
  const isAgent = author?.type === "agent";
  const overlayOpen = menuOpen || pickerOpen || reminding;
  // Unknown block versions and deleted messages fall back to the body text.
  const blocks = renderableBlocks(message);
  // With a card the body is the server-generated text fallback of that card.
  const hideBody = Boolean(blocks?.card);

  const reactionGroups = reactionsQuery.data ?? [];

  function closeOverlays() {
    setMenuOpen(false);
    setPickerOpen(false);
  }
  async function toggleReaction(emoji: string) {
    closeOverlays();
    const ownReaction = (reactionsQuery.data ?? []).some(
      (reaction) => reaction.emoji === emoji && reaction.own,
    );
    try {
      await toggleOwnReaction(api, message.id, emoji, user.id, ownReaction, () =>
        queryClient.invalidateQueries({ queryKey: ["message-reactions", message.id] }),
      );
    } catch {
      toast({ message: t("actionFailed"), tone: "danger" });
    }
  }
  async function togglePin() {
    closeOverlays();
    setBusy(true);
    try {
      if (pinned) {
        await api.unpin(message.id);
        toast({
          message: t("messageUnpinned"),
          action: { label: t("undo"), onClick: () => void api.pin(message.id).then(onPinnedChanged) },
        });
      } else {
        await api.pin(message.id);
        toast({
          message: t("messagePinned"),
          action: { label: t("undo"), onClick: () => void api.unpin(message.id).then(onPinnedChanged) },
        });
      }
      onPinnedChanged?.();
    } catch {
      toast({ message: t("actionFailed"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }
  async function toggleSaved() {
    closeOverlays();
    setBusy(true);
    const next = !saved;
    try {
      await setSaved(message, next);
      toast({
        message: next ? t("messageSaved") : t("messageUnsaved"),
        action: {
          label: t("undo"),
          onClick: () => void setSaved(message, !next).catch(() => undefined),
        },
      });
    } catch (error) {
      toast({ message: t(saveFailureKey(error)), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }
  async function copy(kind: "link" | "text") {
    closeOverlays();
    const value =
      kind === "link"
        ? `${location.origin}/m/${compactUUID(message.id)}`
        : messagePlainText(message.body);
    try {
      await navigator.clipboard.writeText(value);
      toast({ message: kind === "link" ? t("linkCopied") : t("textCopied") });
    } catch {
      toast({ message: t("actionFailed"), tone: "danger" });
    }
  }
  function startEdit() {
    closeOverlays();
    setEditText(decodeMentions(message.body).text);
    setEditing(true);
  }
  /** People and, on org_structure servers, departments of an edited body. */
  function editMentionFields(body: string) {
    const structure = store.getState().features.includes("org_structure")
      ? queryClient.getQueryData<OrgStructure>(orgKeys.all)
      : undefined;
    const departmentIDs = structure?.departments.map((item) => item.id);
    const departments = departmentIDs
      ? mentionedDepartmentIDs(body, departmentIDs)
      : [];
    return {
      mentioned_actor_ids: mentionedActorIDs(body, departmentIDs),
      ...(departments.length ? { mentioned_department_ids: departments } : {}),
    };
  }
  async function saveEdit() {
    const original = decodeMentions(message.body);
    if (!editText.trim() || editText === original.text) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      const body = encodeMentions(updateMentionText(original, editText));
      onChanged(
        await api.updateMessage(message.id, {
          body,
          body_format: "markdown",
          expected_version: message.version,
          ...editMentionFields(body),
        }),
      );
      setEditing(false);
    } catch {
      toast({ message: t("actionFailed"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      onChanged(await api.deleteMessage(message.id));
      setDeleting(false);
    } catch {
      toast({ message: t("actionFailed"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  const delivery = message.delivery;
  const failed = delivery === "failed";
  // Two separate marks: a pin for the chat's pins (everyone sees it), a star
  // for the reader's own saves (only they see it).
  const shownPin = pinned && !message.deleted_at;
  const shownStar = saved && !message.deleted_at;
  // The reader's own reminder: a bell only they see.
  const shownBell = Boolean(reminder) && !message.deleted_at;
  const shownReceipt = own && persisted && !message.deleted_at;
  const readByPeer = useStore(
    store,
    (state) =>
      shownReceipt &&
      message.created_seq > 0 &&
      message.created_seq <=
        (state.peerReads[typingScope(message.chat_id, message.thread_root_id)] ?? 0),
  );
  const read = readByPeer || !!progress?.read;
  const Receipt = read ? CheckCheck : Check;
  const marks =
    shownPin || shownStar || shownBell || shownReceipt ? (
      <>
        {shownReceipt && (
          <Receipt
            className="message-receipt"
            role="img"
            aria-label={t(read ? "deliveryRead" : "deliverySent")}
          />
        )}
        {shownPin && (
          <Pin className="message__pinned" role="img" aria-label={t("pinnedMark")} />
        )}
        {shownStar && (
          <Star className="message__saved" role="img" aria-label={t("savedMark")} />
        )}
        {shownBell && reminder && (
          <button
            type="button"
            className={cx(
              "message__reminder",
              reminder.state === "fired" && "message__reminder--fired",
            )}
            title={
              reminder.state === "fired"
                ? t("reminderBellFired")
                : t("reminderBell", { when: reminderWhenText(reminder.remind_at) })
            }
            aria-label={
              reminder.state === "fired"
                ? t("reminderBellFired")
                : t("reminderBell", { when: reminderWhenText(reminder.remind_at) })
            }
            onClick={() => {
              closeOverlays();
              setReminding(true);
            }}
          >
            {reminder.state === "fired" ? (
              <BellRing aria-hidden="true" />
            ) : (
              <Bell aria-hidden="true" />
            )}
          </button>
        )}
      </>
    ) : null;

  return (
    <article
      id={`${domIDPrefix}-${message.id}`}
      className={cx(
        "message",
        grouped && "message--grouped",
        compact && "message--compact",
        failed && "message--failed",
        isAgent && delivery === undefined && "message--agent",
        overlayOpen && "message--overlay-open",
        pinned && "message--pinned",
        message.auto_reply && !message.deleted_at && "message--auto-reply",
      )}
    >
      <MessageContent
        message={message}
        author={author}
        name={name}
        grouped={grouped}
        compact={compact}
        marks={marks}
        replyAuthor={replyAuthor}
        resolvedReply={resolvedReply}
        quoteUnavailable={!resolvedReply && !replyQuery.isPending}
        onJump={onJump}
      >
        {editing ? (
          <div className="message__editor">
            <textarea
              value={editText}
              autoFocus
              rows={2}
              aria-label={t("editPrompt")}
              onChange={(event) => setEditText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setEditing(false);
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void saveEdit();
                }
              }}
            />
            <div className="message__editor-actions">
              <button type="button" className="ui-button ui-button--ghost ui-button--xs" onClick={() => setEditing(false)}>
                {t("cancel")}
              </button>
              <button type="button" className="ui-button ui-button--primary ui-button--xs" disabled={busy} onClick={() => void saveEdit()}>
                {t("save")}
              </button>
            </div>
          </div>
        ) : task ? (
          <TaskMessage
            message={{ ...message, task }}
            members={members}
            onThread={showThreadIndicator ? onThread : undefined}
            onJump={onJump}
          />
        ) : poll ? (
          <PollMessage message={{ ...message, poll }} members={members} />
        ) : request ? (
          <RequestMessage
            message={message}
            onOpenAnswers={
              onOpenRequest ? () => onOpenRequest(message.id) : undefined
            }
          />
        ) : (
          !hideBody && (
            <div className={cx("message__body", message.deleted_at && "message__body--deleted")}
              onMouseUp={(event) => {
                const selected = window.getSelection();
                if (!persisted || chatReadonly || message.deleted_at || !selected?.rangeCount || selected.isCollapsed ||
                    !event.currentTarget.contains(selected.getRangeAt(0).commonAncestorContainer)) return;
                const part = selected.toString().replace(/\s+/g," ").trim();
                const text = messagePlainText(message.body);
                const range = selected.getRangeAt(0);
                const before = range.cloneRange();
                before.selectNodeContents(event.currentTarget);
                before.setEnd(range.startContainer, range.startOffset);
                const prefix = (before.toString() + (selected.toString().match(/^\s*/)?.[0] ?? "")).replace(/\s+/g, " ").trimStart();
                // Markdown lists and blocks can insert line breaks absent from DOM text.
                // Only fall back to searching when there is exactly one match.
                const start = text.startsWith(prefix + part) ? prefix.length :
                  text.indexOf(part) === text.lastIndexOf(part) ? text.indexOf(part) : -1;
                setSelection(selectedQuote(message, start, start + part.length));
              }}>
              {message.deleted_at ? (
                <em>{t("messageDeleted")}</em>
              ) : (
                <Markdown source={message.body} departments={message.mentioned_department_ids} />
              )}
            </div>
          )
        )}
        {selection && !quoting && !message.deleted_at && (
          <Button size="sm" onMouseDown={(event) => event.preventDefault()} onClick={() => { onReply(selection); setSelection(undefined); window.getSelection()?.removeAllRanges(); }}>
            {t("quotePart")} · {messagePlainText(message.body).slice(selection.start, Math.min(selection.end,selection.start+32))}
          </Button>
        )}
        {blocks && !editing && (
          <MessageBlocksView
            message={message}
            blocks={blocks}
            members={members}
            authorName={name}
            onChanged={onChanged}
          />
        )}
        {!message.deleted_at && message.files.length > 0 && (
          <div className="message__files">
            {message.files.map((file) => (
              <MessageFile key={file.id} api={api} file={file} />
            ))}
          </div>
        )}
        {!message.deleted_at && progress && (
          <button
            type="button"
            className="message__agent-progress"
            aria-expanded={expanded}
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
          >
            {expanded ? progress.details : progress.summary}
          </button>
        )}
        {!message.deleted_at && (
          <AgentWhy provenance={message.agent_provenance} />
        )}
        {reactionGroups.length > 0 && !message.deleted_at && (
          <div className="message__reactions">
            {reactionGroups.map(({emoji, ...group}) => (
              <button
                type="button"
                key={emoji}
                className={cx("reaction-chip", group.own && "reaction-chip--own")}
                aria-pressed={group.own}
                onClick={() => void toggleReaction(emoji)}
              >
                <span>{emoji}</span>
                <span className="tabular">{group.count}</span>
              </button>
            ))}
            <button
              type="button"
              className="reaction-chip reaction-chip--add"
              aria-label={t("addReaction")}
              onClick={() => {
                setMenuOpen(false);
                setPickerOpen((open) => !open);
              }}
            >
              <Plus aria-hidden="true" />
            </button>
          </div>
        )}
        {showThreadIndicator && message.thread_reply_count > 0 && (
          <button type="button" className="message__thread" onClick={onThread}>
            {threadPreview.participantIDs.length > 0 ? (
              <AvatarStack>
                {threadPreview.participantIDs.map((actorID) => {
                  const member = members.find((item) => item.actor_id === actorID);
                  return (
                    <Avatar
                      key={actorID}
                      name={member?.display_name ?? ""}
                      seed={actorID}
                      actorID={actorID}
                      avatarVersion={member?.avatar_version}
                      size="xs"
                    />
                  );
                })}
              </AvatarStack>
            ) : (
              <MessagesSquare aria-hidden="true" />
            )}
            <strong>{t("threadReplies", { count: message.thread_reply_count })}</strong>
            {threadPreview.lastReplyAt && (
              <span>{t("threadLastReply", { time: formatTime(threadPreview.lastReplyAt) })}</span>
            )}
          </button>
        )}
        {delivery && delivery !== "sent" && (
          <span className={cx("message__delivery", failed && "message__delivery--failed")}>
            {delivery === "sending" ? (
              <>
                <Clock3 aria-hidden="true" />
                {t("deliverySending")}
              </>
            ) : delivery === "retrying" ? (
              <>
                <RefreshCw aria-hidden="true" />
                {t("retrying")}
              </>
            ) : (
              <>
                <AlertCircle aria-hidden="true" />
                {t("notSent")}
                {message.errorCode !== "idempotency_conflict" && <button type="button" className="message__retry" onClick={() => onRetry(message.client_msg_id || message.id)}>
                  {t("retry")}
                </button>}
                {onCancelSend && <button type="button" className="message__retry" onClick={() => onCancelSend(message.client_msg_id || message.id)}>
                  {t("cancelSend")}
                </button>}
              </>
            )}
          </span>
        )}
      </MessageContent>

      {!message.deleted_at && !editing && (
        <div ref={toolbarRef} className="message__toolbar" aria-label={t("messageActions")}>
          <IconButton
            size="icon-sm"
            label={t("addReaction")}
            aria-expanded={pickerOpen}
            onClick={() => {
              setMenuOpen(false);
              setPickerOpen((open) => !open);
            }}
          >
            <SmilePlus />
          </IconButton>
          {showThreadIndicator && (
            <IconButton size="icon-sm" label={t("thread")} onClick={onThread}>
              <MessagesSquare />
            </IconButton>
          )}
          <IconButton
            ref={mobileMenuRef}
            size="icon-sm"
            label={t("openMenu")}
            aria-expanded={menuOpen}
            onClick={() => {
              setPickerOpen(false);
              setMenuOpen((open) => !open);
            }}
          >
            <MoreHorizontal />
          </IconButton>
        </div>
      )}

      {pickerOpen && (
        <FloatingPopover
          anchorRef={toolbarRef}
          placement="bottom-end"
          width={340}
          className="reaction-picker"
          onDismiss={() => setPickerOpen(false)}
        >
          <div role="dialog" aria-label={t("emoji")}>
            <div className="reaction-picker__quick">
              {quickReactions.map((emoji) => (
                <button type="button" key={emoji} aria-pressed={reactionGroups.some((group) => group.emoji === emoji && group.own)} onClick={() => void toggleReaction(emoji)}>
                  {emoji}
                </button>
              ))}
            </div>
            <EmojiPickerPanel height={320} onPick={(emoji) => void toggleReaction(emoji)} />
          </div>
        </FloatingPopover>
      )}
      {menuOpen && (
        <FloatingPopover
          anchorRef={toolbarRef}
          placement="bottom-end"
          width={228}
          onDismiss={() => setMenuOpen(false)}
        >
          <Menu label={t("messageActions")} className="message-menu">
            <div className="message-menu__quick">
              {quickReactions.map((emoji) => (
                <button type="button" key={emoji} aria-pressed={reactionGroups.some((group) => group.emoji === emoji && group.own)} aria-label={emoji} onClick={() => void toggleReaction(emoji)}>
                  {emoji}
                </button>
              ))}
              <button
                type="button"
                className="message-menu__quick-more"
                aria-label={t("addReaction")}
                onClick={() => {
                  setMenuOpen(false);
                  setPickerOpen(true);
                }}
              >
                <Plus aria-hidden="true" />
              </button>
            </div>
            <MenuItem icon={<CornerUpLeft />} onClick={() => { closeOverlays(); onReply(); }}>
              {t("reply")}
            </MenuItem>
            {persisted && !hideBody && message.type === "text" && messagePlainText(message.body) && (
              <MenuItem icon={<CornerUpLeft />} onClick={() => { closeOverlays(); setSelection(undefined); setQuoting(true); }}>
                {t("quotePart")}
              </MenuItem>
            )}
            {showThreadIndicator && (
              <MenuItem icon={<MessagesSquare />} onClick={() => { closeOverlays(); onThread(); }}>
                {t("replyInThread")}
              </MenuItem>
            )}
            <MenuDivider />
            {persisted && (
              <MenuItem
                icon={saved ? <StarOff /> : <Star />}
                disabled={busy}
                onClick={() => void toggleSaved()}
              >
                {saved ? t("unsaveMessage") : t("saveMessage")}
              </MenuItem>
            )}
            {persisted && features.reminders && (
              <MenuItem
                icon={<Bell />}
                onClick={() => {
                  closeOverlays();
                  setReminding(true);
                }}
              >
                {reminder ? t("messageEditReminder") : t("messageRemindMe")}
              </MenuItem>
            )}
            {makeTaskShown && (
              <MenuItem
                icon={<ListChecks />}
                onClick={() => {
                  closeOverlays();
                  setMakingTask(true);
                }}
              >
                {t("messageMakeTask")}
              </MenuItem>
            )}
            {canPin && (
              <MenuItem
                icon={<Pin />}
                disabled={busy}
                onClick={() => void togglePin()}
              >
                {pinned ? t("unpinMessage") : t("pinMessage")}
              </MenuItem>
            )}
            <MenuItem icon={<Forward />} onClick={() => { closeOverlays(); setForwarding(true); }}>
              {t("forwardMessage")}
            </MenuItem>
            <MenuItem icon={<Eye />} onClick={() => { closeOverlays(); setDetailsOpen(true); }}>
              {t("viewsAndReactions")}
            </MenuItem>
            <MenuDivider />
            <MenuItem icon={<Link2 />} onClick={() => void copy("link")}>
              {t("copyLink")}
            </MenuItem>
            {messagePlainText(message.body).trim() && <MenuItem icon={<Copy />} onClick={() => void copy("text")}>
              {t("copyText")}
            </MenuItem>}
            {own && !task && !poll && (
              <>
                <MenuDivider />
                <MenuItem icon={<Pencil />} onClick={startEdit}>
                  {t("editMessage")}
                </MenuItem>
              </>
            )}
            {own && poll && poll.status === "open" && (
              <>
                <MenuDivider />
                <MenuItem
                  icon={<Pencil />}
                  onClick={() => {
                    closeOverlays();
                    setEditingPoll(true);
                  }}
                >
                  {t("editMessage")}
                </MenuItem>
              </>
            )}
            {(own || canModerate) && (
              <>
                <MenuDivider />
                <MenuItem danger icon={<Trash2 />} onClick={() => { closeOverlays(); setDeleting(true); }}>
                  {t("deleteMessage")}
                </MenuItem>
              </>
            )}
          </Menu>
        </FloatingPopover>
      )}
      {reminding && (
        <ReminderPicker
          initial={
            reminder?.state === "pending" ? new Date(reminder.remind_at) : undefined
          }
          editing={Boolean(reminder)}
          pending={reminderBusy}
          onConfirm={(at, note) => {
            setReminderBusy(true);
            void reminderActions
              .set({ chatID: message.chat_id, messageID: message.id }, at, note)
              .then((saved) => {
                if (saved) setReminding(false);
              })
              .finally(() => setReminderBusy(false));
          }}
          onRemove={() => {
            setReminderBusy(true);
            void reminderActions
              .remove({ chatID: message.chat_id, messageID: message.id })
              .then((done) => {
                if (done) setReminding(false);
              })
              .finally(() => setReminderBusy(false));
          }}
          onClose={() => setReminding(false)}
        />
      )}
      {makingTask && (
        <CreateTaskDialog
          chatID={message.chat_id}
          members={members}
          initial={taskDraftFromMessage(message)}
          source={{
            authorName: name,
            excerpt: messagePlainText(message.body).trim().slice(0, 140),
          }}
          onClose={() => setMakingTask(false)}
        />
      )}
      {editingPoll && poll && (
        <PollEditDialog
          messageID={message.id}
          poll={poll}
          onSaved={(updated) => {
            setEditingPoll(false);
            onChanged(updated);
          }}
          onClose={() => setEditingPoll(false)}
        />
      )}
      {forwarding && (
        <ForwardMessageDialog
          message={message}
          authorName={name}
          chatName={chatName}
          onClose={() => setForwarding(false)}
        />
      )}
      {quoting && !message.deleted_at && (
        <Dialog title={t("selectQuote")} onClose={() => { setQuoting(false); setSelection(undefined); }}
          footer={<Button variant="primary" disabled={!selection || selection.version !== message.version} onClick={() => {
            onReply(selection); setQuoting(false); setSelection(undefined);
          }}>{t("quotePart")}</Button>}>
          <textarea ref={quoteField} readOnly autoFocus rows={7} aria-label={t("selectQuote")}
            style={{width:"100%",font:"inherit",lineHeight:1.6,background:"transparent",color:"inherit",border:0}}
            value={messagePlainText(message.body)}
            onSelect={selectPassage}
            onKeyUp={selectPassage}
            onTouchEnd={selectPassage}
            onMouseUp={selectPassage} />
        </Dialog>
      )}
      {detailsOpen && (
        <MessageDetailsDialog message={message} members={members} onClose={() => setDetailsOpen(false)} />
      )}
      {deleting && (
        <ConfirmDialog
          danger
          title={t("deleteMessageTitle")}
          description={t("deleteMessageHint")}
          confirmLabel={t("deleteMessage")}
          pending={busy}
          icon={<Trash2 />}
          onConfirm={() => void remove()}
          onClose={() => setDeleting(false)}
        />
      )}
    </article>
  );
}
