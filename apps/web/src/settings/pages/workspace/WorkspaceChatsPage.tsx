import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  canAccessSettingsPage,
  matchingRegistryChats,
  registryDetails,
  type RegistryChat,
} from "@comamessenger/core";
import { useServerFeatures } from "../../../org/useOrg";
import { messageOf } from "../../../errors";
import { useMessenger } from "../../../shell/MessengerContext";
import { Button, InlineError, SearchField, SkeletonRow } from "../../../ui";
import {
  SettingsAccessDenied,
  SettingsSection,
} from "../../components/SettingsPrimitives";
import { SettingsShell } from "../../components/SettingsShell";

export function WorkspaceChatsPage() {
  const { api, user, navigate, store, scheduleReload } = useMessenger();
  const { t } = useTranslation();
  const allowed = canAccessSettingsPage(
    user,
    "workspace-chats",
    useServerFeatures(),
  );
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["chat-registry", api.apiURL, user.id],
    queryFn: () => api.chatRegistry(),
    enabled: allowed,
    gcTime: 0,
    retry: false,
  });
  const rows = matchingRegistryChats(query.data ?? [], search);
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
    <SettingsShell
      user={user}
      active="workspace-chats"
      title={t("chatRegistry")}
      navigate={navigate}
    >
      {!allowed ? (
        <SettingsAccessDenied />
      ) : (
        <div className="settings-page__body">
          <SettingsSection
            wide
            title={t("chatRegistry")}
            description={t("chatRegistryHint")}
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
                <div className="settings-row" key={row.id}>
                  <span>
                    <strong>{row.name}</strong>
                    <small>{registryDetails(row, t)}</small>
                  </span>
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
        </div>
      )}
    </SettingsShell>
  );
}
