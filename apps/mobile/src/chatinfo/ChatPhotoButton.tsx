import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { Camera } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { chatAvatarSource, type Chat } from "@comamessenger/core";
import { spacing } from "@comamessenger/tokens";
import { ChatAvatar } from "@/chats/ChatAvatar";
import { useTheme } from "@/lib/theme";
import { useMessenger } from "@/messenger/MessengerProvider";
import { useSignedIn } from "@/session/SessionProvider";
import { ActionSheet } from "@/ui/ActionSheet";
import { afterSheetCloses } from "@/ui/MenuSheet";
import { Text } from "@/ui/Text";
import { ChatAvatarTooLarge, pickAndUploadChatAvatar } from "./chatAvatar";

export function ChatPhotoButton({
  chat,
  title,
  testID,
}: {
  chat: Chat;
  title: string;
  testID: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { api } = useSignedIn();
  const { reload } = useMessenger();
  const [photoMenu, setPhotoMenu] = useState(false);
  const [photoPending, setPhotoPending] = useState(false);

  async function changePhoto(action: "change" | "remove") {
    setPhotoMenu(false);
    setPhotoPending(true);
    try {
      if (action === "remove") await api.deleteChatAvatar(chat.id);
      else {
        // Let the sheet finish closing before the system picker appears.
        if (photoMenu)
          await new Promise<void>((resolve) => afterSheetCloses(resolve));
        if (!(await pickAndUploadChatAvatar(api, chat.id))) return;
      }
      await reload();
    } catch (cause) {
      Alert.alert(
        cause instanceof ChatAvatarTooLarge
          ? t("chatPhotoTooLarge")
          : t("actionFailed"),
      );
    } finally {
      setPhotoPending(false);
    }
  }

  return (
    <>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={t("changePhoto")}
        accessibilityHint={t("chatPhoto")}
        accessibilityState={{ busy: photoPending, disabled: photoPending }}
        disabled={photoPending}
        onPress={() => {
          if (chat.avatar_version > 0) setPhotoMenu(true);
          else void changePhoto("change");
        }}
        style={({ pressed }) => [styles.photo, pressed && styles.pressed]}
      >
        <View>
          <ChatAvatar
            name={title}
            seed={chat.avatar_seed || chat.id}
            size={88}
            shape="square"
            {...chatAvatarSource(chat)}
          />
          <View
            style={[
              styles.camera,
              { backgroundColor: theme.primary, borderColor: theme.canvas },
            ]}
          >
            <Camera size={16} color={theme.onPrimary} />
          </View>
        </View>
        <Text tone="primary" weight="medium" size={15} style={styles.label}>
          {photoPending ? t("uploading") : t("changePhoto")}
        </Text>
      </Pressable>
      <ActionSheet<"change" | "remove">
        title={t("chatPhoto")}
        visible={photoMenu}
        options={[
          { value: "change", label: t("changePhoto") },
          ...(chat.avatar_version > 0
            ? [
                {
                  value: "remove" as const,
                  label: t("removePhoto"),
                  danger: true,
                },
              ]
            : []),
        ]}
        onSelect={(action) => void changePhoto(action)}
        onClose={() => setPhotoMenu(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  photo: {
    alignSelf: "center",
    alignItems: "center",
    gap: spacing[2],
    maxWidth: "100%",
  },
  label: { textAlign: "center" },
  pressed: { opacity: 0.65 },
  camera: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
