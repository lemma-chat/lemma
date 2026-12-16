import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { createMessengerStore } from "@comamessenger/core";
import { setLocale } from "../../../i18n";
import {
  MessengerContext,
  type MessengerContextValue,
} from "../../../shell/MessengerContext";
import { WorkspaceChatsPage } from "./WorkspaceChatsPage";
import { WorkspaceMembersPage } from "./WorkspaceMembersPage";

beforeAll(() => {
  setLocale("ru");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function setup(
  methods: Record<string, unknown>,
  members = false,
  archive = false,
) {
  const value = {
    api: methods,
    user: { id: "me", role: archive ? "member" : "owner", permissions: [] },
    store: createMessengerStore(),
    navigate: vi.fn(),
    scheduleReload: vi.fn(),
  } as unknown as MessengerContextValue;
  value.store.getState().setFeatures(["chat_registry", "chat_archive"]);
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MessengerContext.Provider value={value}>
        {members ? (
          <WorkspaceMembersPage
            api={value.api}
            user={value.user}
            navigate={value.navigate}
            onUserUpdated={vi.fn()}
          />
        ) : (
          <WorkspaceChatsPage archive={archive} />
        )}
      </MessengerContext.Provider>
    </QueryClientProvider>,
  );
  return value;
}

it("requires confirmation for private entry and does not expose history to an administrator outside an archived group", async () => {
  const row = {
    id: "c",
    name: "Team",
    kind: "group",
    visibility: "private",
    owner: "Alice",
    member_count: 3,
    joined: false,
    archived: false,
  };
  const adminJoinChat = vi.fn(async () => ({ id: "c" }));
  const confirm = vi
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  const ctx = setup({
    chatRegistry: async () => [
      row,
      { ...row, id: "old", name: "Archive", archived: true },
    ],
    adminJoinChat,
  });
  expect(await screen.findByText("Archive")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "История" })).toBeNull();
  const button = screen.getByRole("button", { name: "Вступить" });
  fireEvent.click(button);
  expect(confirm.mock.calls[0]?.[0]).toContain("Team");
  expect(adminJoinChat).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(ctx.navigate).toHaveBeenCalledWith("/chat/c"));
  expect(adminJoinChat).toHaveBeenCalledExactlyOnceWith("c");
});

it("pages through the member archive with no restore or message actions", async () => {
  const archivedMessages = vi.fn(async (_id: string, before?: number) => ({
    authors: { a: "Лена" },
    next_before_seq: before ? null : 7,
    messages: [
      {
        id: before ? "old" : "new",
        actor_id: "a",
        created_at: "2026-12-16T10:00:00Z",
        body: before ? "Раньше" : "Недавно",
        files: [],
      },
    ],
  }));
  setup(
    {
      archivedChats: async () => [
        {
          id: "g",
          name: "Альфа",
          joined: true,
          archived: true,
          visibility: "private",
          kind: "group",
          owner: "Лена",
          member_count: 2,
        },
      ],
      archivedMessages,
    },
    false,
    true,
  );
  fireEvent.click(await screen.findByRole("button", { name: "История" }));
  expect(await screen.findByText("Недавно")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Восстановить" })).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Показать более ранние сообщения" }),
  );
  expect(await screen.findByText("Раньше")).toBeInTheDocument();
  expect(archivedMessages).toHaveBeenLastCalledWith("g", 7);
  fireEvent.click(screen.getByRole("button", { name: "К списку чатов" }));
  expect(screen.queryByRole("button", { name: "Восстановить" })).toBeNull();
});
it("confirms restoration, refreshes and does not enter the restored chat", async () => {
  const restoreChat = vi.fn();
  const chatRegistry = vi.fn(async () => [
    {
      id: "g",
      name: "Бета",
      joined: false,
      archived: restoreChat.mock.calls.length === 0,
      visibility: "private",
      kind: "group",
      owner: "A",
      member_count: 2,
    },
  ]);
  vi.spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  const ctx = setup({ chatRegistry, restoreChat });
  const button = await screen.findByRole("button", { name: "Восстановить" });
  fireEvent.click(button);
  expect(restoreChat).not.toHaveBeenCalled();
  fireEvent.click(button);
  expect(
    await screen.findByRole("button", { name: "Вступить" }),
  ).toBeInTheDocument();
  expect(restoreChat).toHaveBeenCalledExactlyOnceWith("g");
  expect(ctx.navigate).not.toHaveBeenCalled();
  expect(ctx.scheduleReload).toHaveBeenCalledTimes(1);
});
it("stages a copied administrator grant and saves the edited selection once", async () => {
  const target = {
    actor_id: "target",
    role: "admin",
    status: "active",
    display_name: "Alex",
    handle: "alex",
    permissions: [],
  };
  const source = {
    ...target,
    actor_id: "source",
    display_name: "Sam",
    handle: "sam",
    permissions: ["chats.access", "audit.read"],
  };
  const update = vi.fn(async (_id, patch) => ({ ...target, ...patch }));
  setup(
    {
      branding: async () => ({}),
      organizationMembers: async () => [target, source],
      updateOrganizationMember: update,
    },
    true,
  );
  const card = (await screen.findByText("Alex")).closest("article")!;
  fireEvent.click(within(card).getByRole("button"));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByLabelText("Набор прав"));
  fireEvent.click(screen.getByRole("option", { name: "Все права" }));
  expect(
    dialog
      .getAllByRole("checkbox")
      .every((item) => (item as HTMLInputElement).checked),
  ).toBe(true);
  fireEvent.click(dialog.getByLabelText("Скопировать права администратора"));
  fireEvent.click(screen.getByRole("option", { name: /Sam/ }));
  fireEvent.click(dialog.getByLabelText(/Все группы и каналы/));
  expect(update).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "Сохранить" }));
  await waitFor(() =>
    expect(update).toHaveBeenCalledExactlyOnceWith("target", {
      permissions: ["audit.read"],
    }),
  );
});
