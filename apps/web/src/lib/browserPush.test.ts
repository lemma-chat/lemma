import { afterEach, expect, it, vi } from "vitest";
import type { MessengerAPI } from "@comamessenger/core";
import { enableBrowserPush, shouldOfferBrowserPush } from "./browserPush";

afterEach(() => vi.unstubAllGlobals());
function setup(permission: NotificationPermission) {
  const pushManager = {
    getSubscription: vi
      .fn()
      .mockResolvedValue({
        endpoint: "device",
        toJSON: () => ({ keys: { p256dh: "key", auth: "auth" } }),
      }),
    subscribe: vi.fn(),
  };
  const requestPermission = vi.fn().mockResolvedValue("denied");
  vi.stubGlobal("window", {
    Notification: {},
    PushManager: {},
    dispatchEvent: vi.fn(),
  });
  vi.stubGlobal("Notification", { permission, requestPermission });
  vi.stubGlobal("navigator", {
    serviceWorker: {
      getRegistration: async () => ({ pushManager }),
      register: vi.fn(),
      ready: Promise.resolve({ pushManager }),
    },
  });
  const api = {
    pushConfig: vi.fn().mockResolvedValue({ enabled: true }),
    pushSubscriptions: async () => [{ current: true }],
    registerPush: vi.fn(),
    updatePreferences: vi.fn(),
  };
  return {
    api: api as unknown as MessengerAPI,
    requestPermission,
    pushManager,
  };
}
it("shows an offer without triggering the system dialog and respects refusal", async () => {
  const { api, requestPermission } = setup("default");
  expect(await shouldOfferBrowserPush(api, true)).toBe(true);
  expect(requestPermission).not.toHaveBeenCalled();
  expect(await enableBrowserPush(api, "offline")).toBe("denied");
  expect(api.registerPush).not.toHaveBeenCalled();
  expect(api.updatePreferences).not.toHaveBeenCalled();
});
it("skips a working subscription and reuses it on explicit opt-in", async () => {
  const { api, pushManager, requestPermission } = setup("granted");
  expect(await shouldOfferBrowserPush(api, true)).toBe(false);
  expect(await shouldOfferBrowserPush(api, false)).toBe(true);
  await enableBrowserPush(api, "offline");
  expect(requestPermission).not.toHaveBeenCalled();
  expect(pushManager.subscribe).not.toHaveBeenCalled();
  expect(api.registerPush).toHaveBeenCalledWith({
    endpoint: "device",
    keys: { p256dh: "key", auth: "auth" },
  });
  expect(api.updatePreferences).toHaveBeenCalledWith({ push_enabled: true });
});
