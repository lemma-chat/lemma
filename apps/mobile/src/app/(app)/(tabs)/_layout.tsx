import { Tabs } from "expo-router";
import { Platform, Text, type ColorValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Ellipsis,
  MessageCircle,
  MessagesSquare,
  Sparkles,
  Star,
  type LucideIcon,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { importantCounts, totalUnread } from "@comamessenger/core";
import { spacing } from "@comamessenger/tokens";
import { useTheme } from "@/lib/theme";
import { useMessenger } from "@/messenger/MessengerProvider";
import {
  useAgentAccess,
  useAgentLiveRefresh,
  useApprovals,
} from "@/agents/data";
import { countLabel } from "@/ui/CountBadge";
import { fonts } from "@/ui/Text";
import { phoneInboxFeatures } from "@/important/features";

function tabIcon(Icon: LucideIcon) {
  return function TabIcon({ color }: { color: ColorValue }) {
    return <Icon size={22} strokeWidth={1.8} color={String(color)} />;
  };
}

export default function TabsLayout() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Extend the measured insets so the tab bar grows with the extra clearance.
  const tabInsets =
    Platform.OS === "android"
      ? {
          bottom: insets.bottom + spacing[1],
          left: insets.left + spacing[1],
          right: insets.right + spacing[1],
        }
      : undefined;
  const { store } = useMessenger();
  const unread = useStore(store, (state) =>
    totalUnread(state.unread, state.chats),
  );
  // «Важные»: requests waiting for the reader's answer and fired reminders.
  const important = useStore(
    store,
    (state) =>
      importantCounts(state.unread, phoneInboxFeatures(state.features)).badge,
  );
  // Actions waiting for the reader's decision count on the «Агенты» tab.
  const { canApprove } = useAgentAccess();
  const approvals = useApprovals();
  const pending = canApprove ? (approvals.data?.length ?? 0) : 0;
  useAgentLiveRefresh();
  return (
    <Tabs
      safeAreaInsets={tabInsets}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.muted,
        // The built-in badge has a fixed diameter. Scale the Android label
        // independently and let longer translations fit their tab.
        tabBarAllowFontScaling: Platform.OS === "android" ? false : undefined,
        tabBarLabel:
          Platform.OS === "android"
            ? ({ children, color, position }) => (
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.3}
                  style={{
                    fontFamily: fonts.medium,
                    fontSize: 11,
                    color,
                    includeFontPadding: false,
                    marginStart: position === "beside-icon" ? spacing[1] : 0,
                  }}
                >
                  {children}
                </Text>
              )
            : undefined,
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        tabBarBadgeStyle: {
          backgroundColor: theme.danger,
          color: "#ffffff",
          fontFamily: fonts.bold,
          fontSize: 10,
        },
        tabBarStyle: {
          backgroundColor: theme.surface,
          borderTopColor: theme.border,
          borderTopWidth: 1,
          elevation: 0,
          shadowOpacity: 0,
        },
        sceneStyle: { backgroundColor: theme.surface },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabChats"),
          tabBarIcon: tabIcon(MessageCircle),
          tabBarBadge: unread > 0 ? countLabel(unread) : undefined,
          tabBarAccessibilityLabel:
            unread > 0
              ? `${t("tabChats")}, ${t("unreadCount", { count: unread })}`
              : t("tabChats"),
          tabBarButtonTestID: "tab-chats",
        }}
      />
      <Tabs.Screen
        name="threads"
        options={{
          title: t("tabThreads"),
          tabBarIcon: tabIcon(MessagesSquare),
          tabBarButtonTestID: "tab-threads",
        }}
      />
      <Tabs.Screen
        name="important"
        options={{
          title: t("tabImportant"),
          tabBarIcon: tabIcon(Star),
          tabBarBadge: important > 0 ? countLabel(important) : undefined,
          tabBarAccessibilityLabel:
            important > 0
              ? `${t("tabImportant")}, ${t("importantBadge", { count: important })}`
              : t("tabImportant"),
          tabBarButtonTestID: "tab-important",
        }}
      />
      <Tabs.Screen
        name="agents"
        options={{
          title: t("tabAgents"),
          tabBarIcon: tabIcon(Sparkles),
          tabBarBadge: pending > 0 ? countLabel(pending) : undefined,
          tabBarAccessibilityLabel:
            pending > 0
              ? `${t("tabAgents")}, ${t("agentPendingCount", { count: pending })}`
              : t("tabAgents"),
          tabBarButtonTestID: "tab-agents",
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: t("tabMore"),
          tabBarIcon: tabIcon(Ellipsis),
          tabBarButtonTestID: "tab-more",
        }}
      />
    </Tabs>
  );
}
