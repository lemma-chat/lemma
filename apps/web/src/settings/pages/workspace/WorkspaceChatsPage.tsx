import { useState } from "react";
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  canAccessSettingsPage,
  matchingRegistryChats,
  registryDetails,
  type RegistryChat,
} from "@comamessenger/core";
import { Markdown } from "../../../markdown";
import { MessageFile } from "../../../conversation/MessageFile";
import { useServerFeatures } from "../../../org/useOrg";
import { messageOf } from "../../../errors";
import { useMessenger } from "../../../shell/MessengerContext";
import { Button, InlineError, SearchField, SkeletonRow } from "../../../ui";
import {
  SettingsAccessDenied,
  SettingsSection,
} from "../../components/SettingsPrimitives";
import { SettingsShell } from "../../components/SettingsShell";

export function WorkspaceChatsPage({ archive = false }: { archive?: boolean }) {
  const { api, user, navigate, store, scheduleReload } = useMessenger();
  const { t } = useTranslation();
  const features = useServerFeatures();
  const page = archive ? "archive" : "workspace-chats";
  const title = t(archive ? "personalArchiveTitle" : "chatRegistry");
  const allowed = canAccessSettingsPage(user, page, features);
  const hasArchive = canAccessSettingsPage(user, "archive", features);
  const canRestore =
    hasArchive && canAccessSettingsPage(user, "workspace-chats", features);
  const [selected, select] = useState<RegistryChat>();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: [archive ? "chat-archive" : "chat-registry", api.apiURL, user.id],
    queryFn: () => (archive ? api.archivedChats() : api.chatRegistry()),
    enabled: allowed,
    gcTime: 0,
    retry: false,
  });
  const rows = matchingRegistryChats(query.data ?? [], search);
  async function restore(row: RegistryChat) {
    if (pending || !window.confirm(t("archiveConfirm", { name: row.name })))
      return;
    setPending(row.id);
    setError("");
    try {
      await api.restoreChat(row.id);
      scheduleReload();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      await query.refetch();
      setPending("");
    }
  }
  async function open(row: RegistryChat) {
    if (pending || row.archived) return;
    if (row.joined) return navigate(`/chat/${row.id}`);
    const privateEntry = row.visibility === "private";
    if (
      privateEntry &&
      !window.confirm(t("registryConfirm", { name: row.name }))
    )
      return;
    setPending(row.id);
    setError("");
    try {
      const chat = await (privateEntry
        ? api.adminJoinChat(row.id)
        : api.joinChat(row.id));
      store.setState((state) => ({
        chats: { ...state.chats, [chat.id]: chat },
      }));
      scheduleReload();
      navigate(`/chat/${chat.id}`);
    } catch (cause) {
      setError(messageOf(cause));
      void query.refetch();
    } finally {
      setPending("");
    }
  }
  return (
    <SettingsShell user={user} active={page} title={title} navigate={navigate}>
      {!allowed ? (
        <SettingsAccessDenied />
      ) : (
        <div className="settings-page__body">
          {selected && hasArchive ? (
            <ArchiveHistory row={selected} back={() => select(undefined)} />
          ) : (
            <SettingsSection
              wide
              title={title}
              description={t(archive ? "personalArchiveHint" : "chatRegistryHint")}
            >
              <SearchField
                value={search}
                onChange={setSearch}
                placeholder={t("registrySearch")}
                clearLabel={t("clearSearch")}
              />
              {error && <InlineError title={error} />}
              {query.isError ? (
                <InlineError
                  title={messageOf(query.error)}
                  retryLabel={t("retry")}
                  onRetry={() => void query.refetch()}
                />
              ) : query.isPending ? (
                <SkeletonRow />
              ) : !rows.length ? (
                <p>{t("registryEmpty")}</p>
              ) : (
                rows.map((row) => (
                  <div className="settings-row registry-chat" key={row.id}>
                    <span>
                      <strong>{row.name}</strong>
                      <small>{registryDetails(row, t)}</small>
                    </span>
                    {row.archived &&
                      hasArchive &&
                      (row.joined || canRestore) && (
                        <div className="registry-chat__actions">
                          {row.joined && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={!!pending}
                              onClick={() => select(row)}
                            >
                              {t("archiveHistory")}
                            </Button>
                          )}
                          {canRestore && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={!!pending}
                              pending={pending === row.id}
                              onClick={() => void restore(row)}
                            >
                              {t("archiveRestore")}
                            </Button>
                          )}
                        </div>
                      )}
                    {!row.archived && (
                      <Button
                        size="sm"
                        variant={row.joined ? "ghost" : "secondary"}
                        disabled={!!pending}
                        pending={pending === row.id}
                        onClick={() => void open(row)}
                      >
                        {t(row.joined ? "open" : "registryJoin")}
                      </Button>
                    )}
                  </div>
                ))
              )}
            </SettingsSection>
          )}
        </div>
      )}
    </SettingsShell>
  );
}

function ArchiveHistory({
  row,
  back,
}: {
  row: RegistryChat;
  back: () => void;
}) {
  const { api, user } = useMessenger();
  const { t, i18n } = useTranslation();
  const history = useInfiniteQuery({
    queryKey: ["archived-messages", api.apiURL, user.id, row.id],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => api.archivedMessages(row.id, pageParam),
    getNextPageParam: (page) => page.next_before_seq ?? undefined,
    gcTime: 0,
    retry: false,
  });
  return (
    <SettingsSection wide title={row.name} description={t("archiveReadOnly")}>
      <Button size="sm" variant="ghost" onClick={back}>
        {t("archiveBack")}
      </Button>
      {history.isPending && <SkeletonRow />}
      {history.isError ? (
        <InlineError
          title={messageOf(history.error)}
          retryLabel={t("retry")}
          onRetry={() => void history.refetch()}
        />
      ) : (
        <>
          {history.data?.pages[0]?.messages.length === 0 && (
            <p>{t("archiveEmpty")}</p>
          )}
          {history.data?.pages.map((page) =>
            page.messages.map((message) => (
              <article key={message.id} className="archive-message">
                <header>
                  <strong>
                    {page.authors?.[message.actor_id] || t("archiveAuthor")}
                  </strong>
                  {message.thread_root_id && <small>{t("archiveReply")}</small>}
                  <time dateTime={message.created_at}>
                    {new Date(message.created_at).toLocaleString(i18n.language)}
                  </time>
                </header>
                {message.deleted_at ? (
                  t("archiveDeleted")
                ) : (
                  <>
                    {message.body && <Markdown source={message.body} />}
                    {message.files.map((file) => (
                      <MessageFile key={file.id} api={api} file={file} />
                    ))}
                  </>
                )}
              </article>
            )),
          )}
        </>
      )}
      {history.hasNextPage && (
        <Button
          variant="secondary"
          pending={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {t("archiveOlder")}
        </Button>
      )}
    </SettingsSection>
  );
}
