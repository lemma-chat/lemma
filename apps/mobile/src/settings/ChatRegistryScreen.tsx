import { useStore } from "zustand";
import { useState } from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  canAccessSettingsPage,
  matchingRegistryChats,
  registryDetails,
  type RegistryChat,
} from "@comamessenger/core";
import { messageOf } from "@/lib/errors";
import { useMessenger } from "@/messenger/MessengerProvider";
import { SearchField } from "@/people/PersonRow";
import { useSignedIn } from "@/session/SessionProvider";
import { ActionRow, Divider, SettingsGroup } from "@/ui/Settings";
import { Text } from "@/ui/Text";
import { SettingsScreen } from "./SettingsScreen";

export function ChatRegistryScreen() {
  const { t } = useTranslation();
  const { api, user } = useSignedIn();
  const { store, scheduleReload } = useMessenger();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState("");
  const features = useStore(store, (state) => state.features);
  const allowed = canAccessSettingsPage(user, "workspace-chats", features);
  const query = useQuery({
    queryKey: ["chat-registry", api.apiURL, user.id],
    queryFn: () => api.chatRegistry(),
    enabled: allowed,
    gcTime: 0,
    retry: false,
  });
  const rows = matchingRegistryChats(query.data ?? [], search);
  async function join(row: RegistryChat) {
    if (pending || row.archived) return;
    setPending(row.id);
    try {
      const chat = await (row.visibility === "private"
        ? api.adminJoinChat(row.id)
        : api.joinChat(row.id));
      store.setState((state) => ({
        chats: { ...state.chats, [chat.id]: chat },
      }));
      scheduleReload();
      router.replace(`/chat/${chat.id}`);
    } catch (cause) {
      Alert.alert(t("actionFailed"), messageOf(cause));
      void query.refetch();
    } finally {
      setPending("");
    }
  }
  function open(row: RegistryChat) {
    if (row.archived || pending) return;
    if (row.joined) return router.push(`/chat/${row.id}`);
    if (row.visibility === "public") return void join(row);
    Alert.alert(t("registryJoin"), t("registryConfirm", { name: row.name }), [
      { text: t("cancel"), style: "cancel" },
      { text: t("registryJoin"), onPress: () => void join(row) },
    ]);
  }
  return (
    <SettingsScreen allowed={allowed} title={t("chatRegistry")} query={query}>
      <Text tone="muted">{t("chatRegistryHint")}</Text>
      <SearchField
        value={search}
        onChange={setSearch}
        placeholder={t("registrySearch")}
      />
      {query.isError ? (
        <Text>{messageOf(query.error)}</Text>
      ) : !rows.length ? (
        <Text>{t("registryEmpty")}</Text>
      ) : (
        <SettingsGroup>
          {rows.map((row, index) => (
            <View key={row.id}>
              {index > 0 && <Divider />}
              <ActionRow
                label={
                  row.archived
                    ? row.name
                    : [row.name, t(row.joined ? "open" : "registryJoin")].join(
                        " · ",
                      )
                }
                hint={registryDetails(row, t)}
                disabled={row.archived || !!pending}
                pending={pending === row.id}
                onPress={() => open(row)}
              />
            </View>
          ))}
        </SettingsGroup>
      )}
    </SettingsScreen>
  );
}
