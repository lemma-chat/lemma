import { useEffect, useMemo, useState } from "react";
import { Bell, X, FolderPlus, MessageCircle, Plus, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { enableBrowserPush } from "../lib/browserPush";
import { messageOf } from "../errors";
import { formatListTime } from "../lib/format";
import { useStore } from "zustand";
import {
  directoryPreviewKey,
  chatDirectoryQuery,
  chatListEntries,
  matchesChatQuery,
  openDirectoryRow,
  sortChats,
  type DirectoryRow,
  chatRequestBadge,
  chatTaskBadge,
  toggleChatInFolder,
  typingScope,
  type Chat,
} from "@comamessenger/core";
import { useWorkplaceFeatures } from "../requests/format";
import {
  Avatar,
  Button,
  Chip,
  EmptyState,
  IconButton,
  InlineError,
  SearchField,
  SkeletonRow,
  cx,
} from "../ui";
import {
  chatFilterFromURL,
  isChatMuted,
  matchesFilter,
  titleOf,
  systemChatFilters,
  writeChatFilterToURL,
  type ChatFilter,
} from "../lib/chats";
import { useIsMobile } from "../lib/useMediaQuery";
import { useMessenger } from "../shell/MessengerContext";
import { Logo } from "../shell/Logo";
import { ConnectionPill } from "../shell/ConnectionPill";
import { ConfirmDialog } from "../dialogs/ConfirmDialog";
import { ChatRow } from "./ChatRow";

function scopeKey(filter: ChatFilter) {
  switch (filter) {
    case "all":
      return "scopeAll";
    case "direct":
      return "scopeDirect";
    case "grouped":
      return "scopeGrouped";
    case "channel":
      return "scopeChannel";
    default:
      return "scopeFolder";
  }
}

export function ChatListPane({
  offerPush,
  dismissPushOffer,
  selectedID,
  loading,
  error,
  onRetry,
}: {
  offerPush: boolean;
  dismissPushOffer(): void;
  selectedID: string | null;
  loading: boolean;
  error: string;
  onRetry(): void;
}) {
  const { t } = useTranslation();
  const features = useWorkplaceFeatures();
  const isMobile = useIsMobile();
  const {
    api,
    user,
    store,
    navigate,
    reload,
    folders,
    saveFolders,
    pinnedChatIDs,
    togglePinnedChat,
    openDialog,
  } = useMessenger();
  const peerReads = useStore(store, (state) => state.peerReads);
  const chatMap = useStore(store, (state) => state.chats);
  const unread = useStore(store, (state) => state.unread);
  const presence = useStore(store, (state) => state.presence);
  const [filter, setFilter] = useState<ChatFilter>(chatFilterFromURL);
  const [query, setQuery] = useState("");
  const [leaving, setLeaving] = useState<Chat | null>(null);
  const [leavePending, setLeavePending] = useState(false);

  useEffect(() => {
    const listener = (event: Event) =>
      setFilter((event as CustomEvent<ChatFilter>).detail);
    window.addEventListener("coma-chat-filter", listener);
    return () => window.removeEventListener("coma-chat-filter", listener);
  }, []);

  const directory = useQuery(chatDirectoryQuery(api, user.id));
  const [openError, setOpenError] = useState("");
  const [enabling, setEnabling] = useState(false);
  async function enableNotifications() {
    if (enabling) return;
    if (Notification.permission === "denied") {
      openDialog({ kind: "notifications" });
      dismissPushOffer();
      return;
    }
    setOpenError("");
    setEnabling(true);
    try {
      await enableBrowserPush(api, t("notificationUnavailable"));
      dismissPushOffer();
    } catch (cause) {
      setOpenError(messageOf(cause));
    } finally {
      setEnabling(false);
    }
  }
  const [opening, setOpening] = useState<string | null>(null);
  const chats = useMemo(
    () => chatListEntries(Object.values(chatMap), directory.data, user.id),
    [chatMap, directory.data, user.id],
  );
  async function openDirectory(row: DirectoryRow) {
    if (opening) return;
    setOpening(row.id);
    setOpenError("");
    try {
      const chat = await openDirectoryRow(api, row);
      store.setState((state) => ({
        chats: { ...state.chats, [chat.id]: chat },
      }));
      navigate(`/chat/${chat.id}`);
    } catch (cause) {
      setOpenError(messageOf(cause));
      void directory.refetch();
    } finally {
      setOpening(null);
    }
  }
  const activeFolder = filter.startsWith("folder:")
    ? folders.find((folder) => `folder:${folder.id}` === filter)
    : undefined;
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = sortChats(
    chats.filter(
      (chat) =>
        matchesFilter(chat, filter, activeFolder?.chat_ids) &&
        matchesChatQuery(chat, normalizedQuery, true),
    ),
    pinnedChatIDs,
  );

  function selectFilter(next: ChatFilter) {
    setFilter(next);
    writeChatFilterToURL(next);
  }
  async function toggleFolder(folderID: string, chatID: string) {
    await saveFolders(toggleChatInFolder(folders, folderID, chatID));
  }
  async function leave() {
    if (!leaving) return;
    setLeavePending(true);
    try {
      await api.removeMember(leaving.id, user.id);
      await reload();
      if (selectedID === leaving.id) navigate("/chats");
      setLeaving(null);
    } finally {
      setLeavePending(false);
    }
  }

  const chips = (
    <div
      className="chat-list__chips"
      role="group"
      aria-label={t("chatFilters")}
    >
      {systemChatFilters.map((item) => (
        <Chip
          key={item}
          size={isMobile ? "lg" : "md"}
          active={filter === item}
          onClick={() => selectFilter(item)}
        >
          {t(item === "channel" ? "channels" : item)}
        </Chip>
      ))}
      {folders.map((folder) => (
        <Chip
          key={folder.id}
          size={isMobile ? "lg" : "md"}
          active={filter === `folder:${folder.id}`}
          dot={folder.color}
          onClick={() => selectFilter(`folder:${folder.id}`)}
        >
          {folder.name}
        </Chip>
      ))}
      <Chip
        className="ui-chip--icon"
        size={isMobile ? "lg" : "md"}
        aria-label={t("newFolder")}
        title={t("newFolder")}
        onClick={() => openDialog({ kind: "new-folder" })}
      >
        {folders.length ? <Plus strokeWidth={2.2} /> : <FolderPlus />}
      </Chip>
    </div>
  );

  return (
    <aside className="chat-list" aria-label={t("chatNavigation")}>
      <header className="chat-list__head">
        {isMobile ? (
          <div className="chat-list__mobile-bar">
            <Logo size="sm" className="chat-list__workspace-logo" />
            <strong className="truncate">{user.organization_name}</strong>
            <IconButton
              size="icon-lg"
              className="chat-list__mobile-action"
              label={t("search")}
              onClick={() => openDialog({ kind: "search" })}
            >
              <Search />
            </IconButton>
            <IconButton
              size="icon-lg"
              variant="primary"
              className="chat-list__mobile-action"
              label={t("newChat")}
              onClick={() => openDialog({ kind: "new-chat" })}
            >
              <Plus strokeWidth={2.2} />
            </IconButton>
          </div>
        ) : (
          <div className="chat-list__title">
            <h1>{t("chatListTitle")}</h1>
            {!loading && <span className="tabular">{chats.length}</span>}
            <span className="chat-list__spacer" />
            <IconButton
              size="icon-sm"
              className="chat-list__new"
              label={t("newChat")}
              onClick={() => openDialog({ kind: "new-chat" })}
            >
              <Plus strokeWidth={2.2} />
            </IconButton>
          </div>
        )}
        <SearchField
          className="chat-list__search"
          size={isMobile ? "lg" : "md"}
          value={query}
          onChange={setQuery}
          placeholder={t("searchChats")}
          clearLabel={t("clearSearch")}
        />
        {chips}
      </header>
      <div
        className={cx(
          "chat-list__scroll",
          loading && "chat-list__scroll--loading",
        )}
      >
        {offerPush && (
          <div className="chat-list__push">
            <Button
              variant="ghost"
              pending={enabling}
              onClick={() => void enableNotifications()}
            >
              <Bell size={16} />
              {t("notificationEnable")}
            </Button>
            <IconButton
              size="icon-sm"
              label={t("skip")}
              onClick={dismissPushOffer}
            >
              <X />
            </IconButton>
          </div>
        )}
        {openError && <InlineError title={openError} />}
        {(error || directory.isError) && !loading && (
          <InlineError
            title={t("chatListRefreshFailed")}
            hint={t("chatListRefreshFailedHint")}
            retryLabel={t("retry")}
            onRetry={() => {
              onRetry();
              void directory.refetch();
            }}
          />
        )}
        {loading || (!chats.length && directory.isPending) ? (
          <div className="chat-list__skeleton" aria-busy="true">
            {["62%", "48%", "70%", "40%", "55%", "66%", "45%"].map(
              (width, index) => (
                <SkeletonRow
                  key={index}
                  lines={[
                    width,
                    ["80%", "60%", "90%", "70%", "75%", "55%", "85%"][index]!,
                  ]}
                />
              ),
            )}
          </div>
        ) : filtered.length ? (
          <div className="chat-list__rows">
            {filtered.map((chat) => {
              if ("directory" in chat) {
                const person = chat.person;
                return (
                  <button
                    key={chat.id}
                    className="chat-row"
                    type="button"
                    aria-busy={opening === chat.id}
                    onClick={() => void openDirectory(chat)}
                  >
                    <Avatar
                      name={chat.display_name}
                      seed={person?.actor_id ?? chat.id}
                      actorID={person?.actor_id}
                      avatarVersion={person?.avatar_version}
                      glyph={chat.kind === "channel" ? "#" : undefined}
                      size="lg"
                      className="chat-row__avatar"
                    />
                    <span className="chat-row__body">
                      <span className="chat-row__top">
                        <strong className="truncate">
                          {chat.display_name}
                        </strong>
                        {person ? (
                          <time
                            className="chat-row__time"
                            dateTime={chat.created_at}
                          >
                            {formatListTime(chat.created_at)}
                          </time>
                        ) : (
                          <span className="chat-row__join">
                            {t("directoryJoin")}
                          </span>
                        )}
                      </span>
                      <span className="chat-row__bottom">
                        <span className="chat-row__preview truncate">
                          {t(directoryPreviewKey(chat))}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              }
              const counts = unread.chats.find(
                (item) => item.chat_id === chat.id,
              );
              return (
                <ChatRow
                  key={chat.id}
                  chat={chat}
                  ownID={user.id}
                  peerReadSeq={
                    peerReads[
                      typingScope(chat.id, chat.last_message?.thread_root_id)
                    ]
                  }
                  selected={chat.id === selectedID}
                  unreadCount={counts?.unread_count ?? 0}
                  mentionCount={counts?.mention_count ?? 0}
                  requestBadge={
                    features.requests ? chatRequestBadge(counts) : null
                  }
                  taskBadge={
                    features.tasks ? chatTaskBadge(counts, new Date()) : null
                  }
                  pinned={pinnedChatIDs.includes(chat.id)}
                  pinnedCount={pinnedChatIDs.length}
                  presence={
                    chat.direct_peer
                      ? presence[chat.direct_peer.actor_id]
                      : undefined
                  }
                  folders={folders}
                  onOpen={() => navigate(`/chat/${chat.id}`)}
                  onTogglePin={() => void togglePinnedChat(chat.id)}
                  onToggleMute={() =>
                    void api
                      .updateChatNotifications(chat.id, {
                        notify_level: isChatMuted(chat) ? "default" : "none",
                        muted_until: null,
                      })
                      .then(() => reload())
                  }
                  onMarkRead={() =>
                    void api
                      .markRead(chat.id, chat.last_activity_seq)
                      .then(() => reload())
                  }
                  onToggleFolder={(folderID) =>
                    void toggleFolder(folderID, chat.id)
                  }
                  onLeave={() => setLeaving(chat)}
                />
              );
            })}
          </div>
        ) : chats.length === 0 && !error ? (
          <EmptyState
            icon={<MessageCircle />}
            title={t("chatListEmptyTitle")}
            hint={t("chatListEmptyHint")}
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => openDialog({ kind: "new-chat" })}
              >
                {t("newChat")}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Search />}
            title={t("chatListEmptyFilterTitle")}
            hint={
              normalizedQuery
                ? t("chatListEmptyFilterHint", {
                    scope: t(scopeKey(filter), {
                      name: activeFolder?.name ?? "",
                    }),
                    query: query.trim(),
                  })
                : t("chatListEmptyFilterHintNoQuery")
            }
            action={
              normalizedQuery ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    openDialog({
                      kind: "search",
                      request: { tab: "messages", query: query.trim() },
                    })
                  }
                >
                  {t("searchInMessages")}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => selectFilter("all")}
                >
                  {t("all")}
                </Button>
              )
            }
          />
        )}
      </div>
      <footer className="chat-list__footer">
        <ConnectionPill className="chat-list__connection" />
      </footer>
      {leaving && (
        <ConfirmDialog
          danger
          title={t("leaveGroupTitle", { name: titleOf(leaving, [], user.id) })}
          description={
            leaving.kind === "channel"
              ? t("leaveChannelHint")
              : t("leaveGroupHint")
          }
          confirmLabel={
            leaving.kind === "channel"
              ? t("leaveChannelConfirm")
              : t("leaveGroupConfirm")
          }
          pending={leavePending}
          onConfirm={() => void leave()}
          onClose={() => setLeaving(null)}
        />
      )}
    </aside>
  );
}
