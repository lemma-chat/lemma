import { Alert, Linking } from "react-native";
import * as Notifications from "expo-notifications";
import type { MessengerAPI } from "@comamessenger/core";
import type { QueryClient } from "@tanstack/react-query";
import i18n from "@/i18n";
import { registerForPush, supportsMobilePush } from "./registration";

// Only an explicit opt-in changes the account-wide switch. A system refusal
// cannot be undone by registering a device or repeatedly asking the OS.
export async function offerPush(
  api: MessengerAPI,
  queries: QueryClient,
  active: () => boolean,
) {
  const [config, preferences] = await Promise.all([
    api.pushConfig(),
    queries.fetchQuery({
      queryKey: ["preferences"],
      queryFn: () => api.preferences(),
    }),
  ]);
  if (!active()) return false;
  if (!supportsMobilePush(config.mobile_relay_url)) return true;
  const permission = await Notifications.getPermissionsAsync();
  if (!active()) return false;
  const settings = !permission.granted && !permission.canAskAgain;
  async function enable() {
    if (!active()) return;
    if (
      !settings &&
      (await registerForPush(api, { prompt: true, config })) !== "ready"
    )
      return;
    if (!preferences.push_enabled && active()) {
      const updated = await api.updatePreferences({ push_enabled: true });
      if (active()) queries.setQueryData(["preferences"], updated);
    }
    if (settings && active()) await Linking.openSettings();
  }
  if (!settings && preferences.push_enabled) {
    await enable();
    return true;
  }
  Alert.alert(
    i18n.t("notifications"),
    i18n.t(
      settings
        ? preferences.push_enabled
          ? "notificationsDenied"
          : "pushBothOff"
        : "pushAccountOff",
    ),
    [
      { text: i18n.t("pushLater"), style: "cancel" },
      {
        text: i18n.t(settings ? "openSettings" : "enableNotifications"),
        onPress: () => {
          void enable().catch(() => Alert.alert(i18n.t("actionFailed")));
        },
      },
    ],
  );
  return true;
}
