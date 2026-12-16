import { beforeEach, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { MessengerAPI } from "@comamessenger/core";
import { offerPush } from "./signIn";

const mocks = vi.hoisted(() => ({
  permissions: vi.fn(),
  register: vi.fn(),
  alert: vi.fn(),
  settings: vi.fn(),
  update: vi.fn(),
  supports: vi.fn(),
}));
vi.mock("react-native", () => ({
  Alert: { alert: mocks.alert },
  Linking: { openSettings: mocks.settings },
}));
vi.mock("expo-notifications", () => ({
  getPermissionsAsync: mocks.permissions,
}));
vi.mock("@/i18n", () => ({ default: { t: (s: string) => s } }));
vi.mock("./registration", () => ({
  registerForPush: mocks.register,
  supportsMobilePush: mocks.supports,
}));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.permissions.mockResolvedValue({ granted: false, canAskAgain: true });
  mocks.supports.mockReturnValue(true);
  mocks.register.mockResolvedValue("ready");
  mocks.update.mockResolvedValue({ push_enabled: true });
});
function offer(enabled = true, active = true) {
  const api = {
    pushConfig: async () => ({ mobile_relay_url: "relay" }),
    preferences: async () => ({ push_enabled: enabled }),
    updatePreferences: mocks.update,
  };
  return offerPush(
    api as unknown as MessengerAPI,
    new QueryClient(),
    () => active,
  );
}
it("asks for system permission at sign-in and leaves existing preferences unchanged", async () => {
  await offer();
  expect(mocks.register).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ prompt: true }),
  );
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.alert).not.toHaveBeenCalled();
});
it("keeps a deliberate opt-out until consent", async () => {
  await offer(false);
  expect(mocks.register).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
  mocks.alert.mock.calls[0]![2][1].onPress();
  await vi.waitFor(() =>
    expect(mocks.update).toHaveBeenCalledWith({ push_enabled: true }),
  );
});
it("does not change settings on denial", async () => {
  mocks.register.mockResolvedValue("denied");
  await offer(false);
  mocks.alert.mock.calls[0]![2][1].onPress();
  await Promise.resolve();
  expect(mocks.update).not.toHaveBeenCalled();
});
it("offers system settings when permission cannot be requested again", async () => {
  mocks.permissions.mockResolvedValue({ granted: false, canAskAgain: false });
  await offer();
  expect(mocks.register).not.toHaveBeenCalled();
  expect(mocks.settings).not.toHaveBeenCalled();
  mocks.alert.mock.calls[0]![2][1].onPress();
  expect(mocks.settings).toHaveBeenCalledOnce();
});
it("defers background sessions and skips unavailable relays", async () => {
  expect(await offer(true, false)).toBe(false);
  mocks.supports.mockReturnValue(false);
  await offer();
  expect(mocks.permissions).not.toHaveBeenCalled();
  expect(mocks.alert).not.toHaveBeenCalled();
});
