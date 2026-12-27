import { Fragment, useState, type ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useColorScheme,
} from "react-native";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ArrowLeft,
  Ellipsis,
  Flag,
  Ban,
  ShieldCheck,
  Bell,
  CircleCheck,
  Copy,
  CornerUpLeft,
  Eye,
  Forward,
  Link2,
  MessagesSquare,
  Pencil,
  Pin,
  PinOff,
  Star,
  StarOff,
  Trash2,
  type LucideIcon,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { radius, spacing } from "@comamessenger/tokens";
import { useTheme } from "@/lib/theme";
import { Text } from "@/ui/Text";
import { mobileMessageActions, type MessageMenuAction } from "./menuItems";
import { quickReactions } from "./reactions";

const items: Record<
  MessageMenuAction,
  { icon: LucideIcon; label: string; danger?: boolean }
> = {
  report: { icon: Flag, label: "safetyReport", danger: true },
  block: { icon: Ban, label: "safetyBlock", danger: true },
  unblock: { icon: ShieldCheck, label: "safetyUnblock" },
  quote: { icon: CornerUpLeft, label: "quotePart" },
  reply: { icon: CornerUpLeft, label: "reply" },
  thread: { icon: MessagesSquare, label: "replyInThread" },
  save: { icon: Star, label: "addToImportant" },
  unsave: { icon: StarOff, label: "removeFromImportant" },
  // «Напомнить мне», or «Изменить напоминание» through `labelKeys`.
  remind: { icon: Bell, label: "messageRemindMe" },
  // Shown once the screen passes `tasks: true` (package M3 adds the string).
  makeTask: { icon: CircleCheck, label: "messageMakeTask" },
  pin: { icon: Pin, label: "pinMessage" },
  unpin: { icon: PinOff, label: "unpinMessage" },
  forward: { icon: Forward, label: "forwardMessage" },
  details: { icon: Eye, label: "viewsAndReactions" },
  copyLink: { icon: Link2, label: "copyLink" },
  copyText: { icon: Copy, label: "copyText" },
  edit: { icon: Pencil, label: "messageEdit" },
  delete: { icon: Trash2, label: "deleteMessage", danger: true },
};

/**
 * Long-press menu: the background dims, the message stays in sight above a
 * card with pinned reactions and a scrollable page of actions.
 */
export function MessageMenu({
  visible,
  own,
  preview,
  sections,
  canReact,
  ownReactions,
  onReact,
  onAction,
  onClose,
  labelKeys,
}: {
  visible: boolean;
  /** Lines the card up with the reader's own bubble on the right. */
  own: boolean;
  /** A still copy of the message. */
  preview: ReactNode;
  sections: MessageMenuAction[][];
  canReact: boolean;
  /** Emoji the reader has already put on the message. */
  ownReactions: string[];
  onReact(emoji: string): void;
  onAction(action: MessageMenuAction): void;
  onClose(): void;
  /** Labels that depend on the message, such as «Изменить напоминание». */
  labelKeys?: Partial<Record<MessageMenuAction, string>>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const scheme = useColorScheme();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const { primary, more } = mobileMessageActions(sections);
  const showMore = expanded && more.length > 0;
  const visibleSections = showMore ? more : [primary];
  const switchPage = more.length > 0 && (
    <Pressable
      accessibilityRole="menuitem"
      testID={showMore ? "message-menu-back" : "message-menu-more"}
      onPress={() => setExpanded(!showMore)}
      style={({ pressed }) => [
        styles.item,
        pressed && { backgroundColor: theme.surfaceSelected },
      ]}
    >
      {showMore ? (
        <ArrowLeft size={19} color={theme.muted} />
      ) : (
        <Ellipsis size={19} color={theme.muted} />
      )}
      <Text size={15} style={styles.label}>
        {t(showMore ? "back" : "tabMore")}
      </Text>
    </Pressable>
  );
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={showMore ? () => setExpanded(false) : onClose}
    >
      <BlurView
        intensity={24}
        tint={scheme === "dark" ? "dark" : "light"}
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("close")}
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: theme.overlay, opacity: 0.7 },
        ]}
        onPress={onClose}
      />
      <View
        pointerEvents="box-none"
        style={[
          styles.stage,
          {
            paddingLeft: insets.left,
            paddingRight: insets.right,
            paddingTop: insets.top + spacing[3],
            paddingBottom: insets.bottom + spacing[5],
            alignItems: own ? "flex-end" : "flex-start",
          },
        ]}
      >
        <ScrollView
          style={styles.preview}
          contentContainerStyle={styles.previewContent}
          bounces={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {preview}
        </ScrollView>
        <View
          testID="message-menu"
          accessibilityViewIsModal
          accessibilityRole="menu"
          accessibilityLabel={t("messageActions")}
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceRaised,
              borderColor: theme.border,
            },
          ]}
        >
          {canReact && (
            <View style={[styles.quick, { borderBottomColor: theme.border }]}>
              {quickReactions.map((emoji) => {
                const mine = ownReactions.includes(emoji);
                return (
                  <Pressable
                    key={emoji}
                    accessibilityRole="button"
                    accessibilityLabel={emoji}
                    accessibilityState={{ selected: mine }}
                    onPress={() => onReact(emoji)}
                    style={({ pressed }) => [
                      styles.emoji,
                      {
                        backgroundColor: mine
                          ? theme.primary
                          : pressed
                            ? theme.surfaceSelected
                            : "transparent",
                      },
                    ]}
                  >
                    <Text size={22} allowFontScaling={false}>
                      {emoji}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <ScrollView
            key={showMore ? "more" : "primary"}
            style={styles.actions}
            bounces={false}
            keyboardShouldPersistTaps="handled"
          >
            {showMore && switchPage}
            {visibleSections.map((section, index) => (
              <Fragment key={section.join()}>
                {index > 0 && (
                  <View
                    style={[styles.divider, { backgroundColor: theme.border }]}
                  />
                )}
                {section.map((action) => {
                  const item = items[action];
                  const Icon = item.icon;
                  const color = item.danger ? theme.danger : theme.muted;
                  return (
                    <Pressable
                      key={action}
                      testID={`message-action-${action}`}
                      accessibilityRole="menuitem"
                      onPress={() => onAction(action)}
                      style={({ pressed }) => [
                        styles.item,
                        pressed && { backgroundColor: theme.surfaceSelected },
                      ]}
                    >
                      <Icon size={19} color={color} />
                      <Text
                        size={15}
                        tone={item.danger ? "danger" : "default"}
                        style={styles.label}
                      >
                        {t(labelKeys?.[action] ?? item.label)}
                      </Text>
                    </Pressable>
                  );
                })}
              </Fragment>
            ))}
            {!showMore && switchPage}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, justifyContent: "flex-end", gap: spacing[2] },
  preview: { flexGrow: 0, flexShrink: 1, alignSelf: "stretch" },
  previewContent: { flexGrow: 1, justifyContent: "flex-end" },
  card: {
    width: 292,
    maxWidth: "93%",
    maxHeight: "100%",
    flexShrink: 0,
    marginHorizontal: 10,
    borderWidth: 1,
    borderRadius: radius.bubble,
    padding: 5,
  },
  actions: { flexGrow: 0, flexShrink: 1 },
  quick: {
    flexWrap: "wrap",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 3,
    paddingTop: 3,
    paddingBottom: spacing[2],
    marginBottom: spacing[1],
    borderBottomWidth: 1,
  },
  emoji: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing[3],
    minHeight: 44,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  label: { flex: 1 },
  divider: { height: 1, marginVertical: spacing[1] },
});
