import type { ReactNode } from "react";
import { Alert, Platform, Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { radius, spacing } from "@comamessenger/tokens";
import { useTheme } from "@/lib/theme";
import { Text } from "@/ui/Text";
import type { ReactionGroup } from "./reactions";

export function ReactionBar({
  reactions,
  ownColors = false,
  onLongPress,
  children,
}: {
  reactions: {
    groups: ReactionGroup[];
    toggle(emoji: string): Promise<void>;
  };
  ownColors?: boolean;
  onLongPress?: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={styles.row}>
      {reactions.groups.map((group) => {
        const backgroundColor = ownColors
          ? group.own
            ? theme.onOwn
            : theme.ownTrack
          : group.own
            ? theme.primary
            : theme.surfaceSelected;
        const color = ownColors
          ? group.own
            ? theme.own
            : theme.onOwn
          : group.own
            ? theme.onPrimary
            : theme.foreground;
        return (
          <Pressable
            key={group.emoji}
            accessibilityRole="button"
            accessibilityState={{ selected: group.own }}
            accessibilityLabel={t("reactionCount", group)}
            onPress={() =>
              void reactions
                .toggle(group.emoji)
                .catch(() => Alert.alert(t("actionFailed")))
            }
            onLongPress={onLongPress}
            style={styles.target}
          >
            <View style={[styles.pill, { backgroundColor }]}>
              <Text size={13} allowFontScaling={false}>
                {group.emoji}
              </Text>
              <Text weight="semibold" size={12.5} style={{ color }}>
                {group.count}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {children}
    </View>
  );
}

// Use the bubble's existing spacing for the transparent part of the targets.
// Adjacent targets never overlap, even when the reactions wrap.
const targetSize = Platform.OS === "ios" ? 44 : 48;
const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing[1],
    marginTop: -spacing[1],
    marginBottom: -spacing[1],
  },
  target: {
    minWidth: targetSize,
    minHeight: targetSize,
    justifyContent: "center",
    alignItems: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minWidth: 44,
    minHeight: 26,
    paddingHorizontal: 7,
    paddingVertical: 3,
    gap: 3,
    borderRadius: radius.full,
  },
});
