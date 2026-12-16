import { useCallback, useMemo, useRef } from "react";
import { Alert } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { router } from "expo-router";
import {
  chatDirectoryQuery,
  chatListEntries,
  openDirectoryRow,
  type DirectoryRow,
} from "@comamessenger/core";
import { useSignedIn } from "@/session/SessionProvider";
import { useMessenger } from "@/messenger/MessengerProvider";
import { messageOf } from "@/lib/errors";

export function useChatList(enabled = true) {
  const { api, user } = useSignedIn();
  const { store, scheduleReload } = useMessenger();
  const { t } = useTranslation();
  const chats = useStore(store, (state) => state.chats);
  const { data, refetch, isPending, isError } = useQuery({
    ...chatDirectoryQuery(api, user.id),
    enabled,
  });
  const rows = useMemo(
    () => chatListEntries(Object.values(chats), data, user.id),
    [chats, data, user.id],
  );
  const opening = useRef(false);
  const openDirectory = useCallback(
    async (row: DirectoryRow) => {
      if (opening.current) return;
      opening.current = true;
      try {
        const chat = await openDirectoryRow(api, row);
        store.setState((state) => ({
          chats: { ...state.chats, [chat.id]: chat },
        }));
        scheduleReload();
        router.push(`/chat/${chat.id}`);
      } catch (error) {
        void refetch();
        Alert.alert(t("actionFailed"), messageOf(error));
      } finally {
        opening.current = false;
      }
    },
    [api, store, refetch, scheduleReload, t],
  );
  return { rows, refetch, isPending, isError, openDirectory };
}
