import { useInfiniteQuery } from "@tanstack/react-query";
import { FlatList, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { canAccessSettingsPage } from "@comamessenger/core";
import { Markdown } from "@/conversation/Markdown";
import { MessageFiles } from "@/conversation/MessageFiles";
import { useMessenger } from "@/messenger/MessengerProvider";
import { useSignedIn } from "@/session/SessionProvider";
import { ActionRow, Divider } from "@/ui/Settings";
import { Text } from "@/ui/Text";
import { messageOf } from "@/lib/errors";
import { SettingsScreen, settingsContent } from "./SettingsScreen";

export function ArchiveHistory({
  chatID,
  name,
}: {
  chatID: string;
  name?: string;
}) {
  const { t, i18n } = useTranslation();
  const { api, user } = useSignedIn();
  const { store } = useMessenger();
  const features = useStore(store, (state) => state.features);
  const allowed = canAccessSettingsPage(user, "archive", features);
  const history = useInfiniteQuery({
    queryKey: ["archived-messages", api.apiURL, user.id, chatID],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => api.archivedMessages(chatID, pageParam),
    getNextPageParam: (page) => page.next_before_seq ?? undefined,
    enabled: allowed,
    gcTime: 0,
    retry: false,
  });
  return (
    <SettingsScreen
      allowed={allowed}
      title={name || t("personalArchiveTitle")}
      query={history}
      scroll={false}
    >
      <FlatList
        contentContainerStyle={settingsContent}
        ListHeaderComponent={<Text tone="muted">{t("archiveReadOnly")}</Text>}
        data={history.data?.pages.flatMap((page) =>
          page.messages.map((message) => ({
            message,
            author: page.authors?.[message.actor_id],
          })),
        )}
        keyExtractor={(item) => item.message.id}
        ItemSeparatorComponent={Divider}
        ListEmptyComponent={<Text>{t("archiveEmpty")}</Text>}
        renderItem={({ item: { message, author } }) => (
          <View style={{ gap: 4 }}>
            <Text weight="semibold">{author || t("archiveAuthor")}</Text>
            <Text tone="muted" size={13}>
              {[
                message.thread_root_id && t("archiveReply"),
                new Date(message.created_at).toLocaleString(i18n.language),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {message.deleted_at ? (
              <Text tone="muted">{t("archiveDeleted")}</Text>
            ) : (
              <>
                {!!message.body && <Markdown source={message.body} />}
                {message.files.length > 0 && (
                  <MessageFiles api={api} files={message.files} />
                )}
              </>
            )}
          </View>
        )}
        ListFooterComponent={
          history.isError ? (
            <ActionRow
              label={t("retry")}
              hint={messageOf(history.error)}
              onPress={() => void history.refetch()}
            />
          ) : history.hasNextPage ? (
            <ActionRow
              label={t("archiveOlder")}
              pending={history.isFetchingNextPage}
              onPress={() => void history.fetchNextPage()}
            />
          ) : null
        }
      />
    </SettingsScreen>
  );
}
