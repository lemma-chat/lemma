import type { MessengerAPI } from "@comamessenger/core";
import { base64Key } from "./forms";

export function supportsBrowserPush() {
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export async function shouldOfferBrowserPush(
  api: MessengerAPI,
  enabled: boolean,
) {
  if (!supportsBrowserPush() || !(await api.pushConfig()).enabled) return false;
  if (!enabled || Notification.permission !== "granted") return true;
  const registration = await navigator.serviceWorker.getRegistration("/sw.js");
  if (!(await registration?.pushManager.getSubscription())) return true;
  return !(await api.pushSubscriptions()).some((sub) => sub.current);
}

// Called only from a click. Ask before any network await to retain user activation.
export async function enableBrowserPush(
  api: MessengerAPI,
  unavailable: string,
) {
  const permission =
    Notification.permission === "default"
      ? await Notification.requestPermission()
      : Notification.permission;
  if (permission !== "granted") return permission;
  const config = await api.pushConfig();
  if (!config.enabled) throw new Error(unavailable);
  await navigator.serviceWorker.register("/sw.js");
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64Key(config.public_key),
    }));
  const json = subscription.toJSON();
  await api.registerPush({
    endpoint: subscription.endpoint,
    keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" },
  });
  await api.updatePreferences({ push_enabled: true });
  window.dispatchEvent(new Event("coma-notifications-changed"));
  return permission;
}
