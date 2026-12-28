import { beforeEach, expect, it, vi } from "vitest";
import { main } from "../../package.json";

type Task = (body: { data?: unknown; error?: unknown }) => Promise<void>;

const mocks = vi.hoisted(() => ({
  tasks: new Map<string, unknown>(),
  tasksAtRouterStart: [] as string[],
  schedule: vi.fn(async () => "id"),
  databaseOpened: vi.fn(),
  reminder: vi.fn(() => true),
}));

vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-task-manager", () => ({
  defineTask: (name: string, task: unknown) => mocks.tasks.set(name, task),
}));
vi.mock("expo-notifications", () => ({
  setBadgeCountAsync: async () => true,
  scheduleNotificationAsync: mocks.schedule,
}));
vi.mock("../lib/polyfills", () => ({}));
vi.mock("./keys", () => ({ openNotification: async () => null }));
vi.mock("./channels", () => ({
  ensureMessageChannels: async () => undefined,
  messagesChannel: "messages",
  quietMessagesChannel: "messages-quiet",
}));
vi.mock("@/lib/branding", () => ({ appName: "Lemma" }));
vi.mock("@/reminders/actionQueue", () => ({ reminderCategory: "reminder" }));
vi.mock("@/reminders/pushActions", () => {
  mocks.databaseOpened();
  return { handleReminderResponse: mocks.reminder };
});
// Without a screen the router registers the root and loads no route.
vi.mock("expo-router/entry", () => {
  mocks.tasksAtRouterStart = [...mocks.tasks.keys()];
  return {};
});

/** Starts the app the way Android does for a push while it is closed. */
async function startWithoutScreen(): Promise<Task> {
  await import(
    /* @vite-ignore */ main.startsWith("expo-router") ? main : `../../${main}`
  );
  return mocks.tasks.get("coma-push") as Task;
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.tasks.clear();
  mocks.tasksAtRouterStart = [];
});

it("defines the push task before the router starts and shows a push without a screen", async () => {
  const task = await startWithoutScreen();
  expect(mocks.tasksAtRouterStart).toEqual(["coma-push"]);

  await task({
    data: { data: { fallback_title: "Lemma", fallback_body: "New message" } },
  });
  expect(mocks.schedule).toHaveBeenCalledWith(
    expect.objectContaining({
      content: expect.objectContaining({ title: "Lemma", body: "New message" }),
      trigger: { channelId: "messages" },
    }),
  );
  expect(mocks.databaseOpened).not.toHaveBeenCalled();
});

it("still handles the buttons of a reminder push", async () => {
  const task = await startWithoutScreen();
  const response = { actionIdentifier: "done", notification: {} };
  await task({ data: response });
  expect(mocks.reminder).toHaveBeenCalledWith(response);
  expect(mocks.schedule).not.toHaveBeenCalled();
});
