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
function setup(methods: Record<string, unknown>, members = false) {
  const value = {
    api: methods,
    user: { id: "me", role: "owner", permissions: [] },
    store: createMessengerStore(),
    navigate: vi.fn(),
    scheduleReload: vi.fn(),
  } as unknown as MessengerContextValue;
  value.store.getState().setFeatures(["chat_registry"]);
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
          <WorkspaceChatsPage />
        )}
      </MessengerContext.Provider>
    </QueryClientProvider>,
  );
  return value;
}

it("requires confirmation for private entry and shows archived groups without actions", async () => {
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
  const button = screen.getByRole("button", { name: "Вступить" });
  fireEvent.click(button);
  expect(confirm.mock.calls[0]?.[0]).toContain("Team");
  expect(adminJoinChat).not.toHaveBeenCalled();
  fireEvent.click(button);
  await waitFor(() => expect(ctx.navigate).toHaveBeenCalledWith("/chat/c"));
  expect(adminJoinChat).toHaveBeenCalledExactlyOnceWith("c");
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
