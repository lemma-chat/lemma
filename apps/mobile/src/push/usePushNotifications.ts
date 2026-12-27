import { useEffect } from "react";
import { AppState } from "react-native";
import { router } from "expo-router";
import * as Notifications from "expo-notifications";
import type { QueryClient } from "@tanstack/react-query";
import type { MessengerAPI, UnreadSnapshot } from "@comamessenger/core";
import type { MessengerStore } from "@/messenger/MessengerProvider";
import { reminderCategory } from "@/reminders/actionQueue";
import {
  flushReminderActions,
  handleReminderResponse,
  registerReminderCategory,
  setLiveReminderAPI,
} from "@/reminders/pushActions";
import { registerBackgroundNotifications } from "./background";
import { notificationRoute } from "./codec";
import { offerPush } from "./signIn";
import { registerForPush } from "./registration";

// While the app is open realtime already shows new messages; the server also
// suppresses pushes for the open chat. A «Напомнить мне» reminder is an
// alarm the person set: it shows and sounds in the app too.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const reminder =
      notification.request.content.categoryIdentifier === reminderCategory;
    return {
      shouldShowBanner:
        reminder || notification.request.content.data?.kind === "test",
      shouldShowList: true,
      shouldPlaySound: reminder,
      shouldSetBadge: true,
    };
  },
});

function unreadTotal(unread: UnreadSnapshot): number {
  return unread.chats.reduce((sum, item) => sum + item.unread_count, 0);
}

/**
 * Ask once on entry. Handle settings changes and token rotation silently
 * for the rest of the session.
 */
export function usePushNotifications(
  api: MessengerAPI,
  store: MessengerStore,
  queryClient: QueryClient,
  userID: string,
) {
  useEffect(() => {
    void registerBackgroundNotifications().catch(() => undefined);
    void registerReminderCategory().catch(() => undefined);
    let mounted = true;
    let checking = false;
    let offered = false;
    const active = () => mounted && AppState.currentState === "active";
    const check = async () => {
      if (checking || !active()) return;
      checking = true;
      try {
        if (!offered) {
          offered = await offerPush(api, queryClient, active);
        } else if (
          (await Notifications.getPermissionsAsync()).granted &&
          active()
        ) {
          await registerForPush(api, { prompt: false });
        }
      } catch {
        // Retry on foreground after an offline start.
      } finally {
        checking = false;
      }
    };
    void check();
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    const tokens = Notifications.addPushTokenListener(() => {
      void registerForPush(api, { prompt: false }).catch(() => undefined);
    });
    return () => {
      mounted = false;
      foreground.remove();
      tokens.remove();
    };
  }, [api, queryClient, userID]);

  // Buttons of a reminder push run here while the app is in memory.
  useEffect(() => {
    setLiveReminderAPI(api);
    return () => setLiveReminderAPI(null);
  }, [api]);

  useEffect(() => {
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      if (
        response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER &&
        handleReminderResponse(response)
      ) {
        void flushReminderActions(api, queryClient, userID).catch(
          () => undefined,
        );
        return;
      }
      const route = notificationRoute(
        response.notification.request.content.data,
      );
      if (route) router.push(route as never);
    };
    open(Notifications.getLastNotificationResponse());
    Notifications.clearLastNotificationResponse();
    const subscription =
      Notifications.addNotificationResponseReceivedListener(open);
    return () => subscription.remove();
  }, [api, queryClient, userID]);

  useEffect(() => {
    const sync = () =>
      void Notifications.setBadgeCountAsync(
        unreadTotal(store.getState().unread),
      ).catch(() => undefined);
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.unread !== previous.unread) sync();
    });
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "background") sync();
    });
    return () => {
      unsubscribe();
      appState.remove();
    };
  }, [store]);
}
