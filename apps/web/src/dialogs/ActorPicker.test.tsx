import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createMessengerStore } from "@comamessenger/core";
import {
  MessengerContext,
  type MessengerContextValue,
} from "../shell/MessengerContext";
import { ActorPicker } from "./ActorPicker";
import { SearchPalette } from "./SearchPalette";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const people = Array.from({ length: 35 }, (_, index) => ({
  actor_id: String(index),
  display_name: index === 34 ? "Алёна Петрова" : "User " + index,
  handle: "user" + index,
  type: "user",
  title: "",
  avatar_version: 0,
}));

function show(content: React.ReactNode) {
  const actors = vi.fn(async (_query: string, after: string) =>
    after
      ? { actors: people.slice(29) }
      : { actors: people.slice(0, 30), next_after_id: "29" },
  );
  const value = {
    api: {
      actors,
      chatDirectory: async () => ({ chats: [], people: people.slice(2) }),
    },
    user: { id: "0" },
    store: createMessengerStore(),
  } as unknown as MessengerContextValue;
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MessengerContext.Provider value={value}>
        {content}
      </MessengerContext.Provider>
    </QueryClientProvider>,
  );
  return actors;
}

it("pages past existing members, deduplicates and selects a later match", async () => {
  const select = vi.fn();
  const actors = show(
    <ActorPicker
      label="Pick"
      placeholder=""
      selected={[]}
      exclude={people.slice(1, 25).map((p) => p.actor_id)}
      onChange={select}
    />,
  );
  const field = screen.getByLabelText("Pick");
  fireEvent.focus(field);
  await screen.findByText("Алёна Петрова");
  expect(screen.getAllByRole("option")).toHaveLength(10);
  fireEvent.change(field, { target: { value: "петрова алена" } });
  expect(screen.getAllByRole("option")).toHaveLength(1);
  fireEvent.keyDown(field, { key: "Enter" });
  expect(select).toHaveBeenCalledWith([people[34]]);
  expect(actors).toHaveBeenCalledTimes(2);
});

it("searches the same full directory by handle and respects unavailable people", async () => {
  show(<SearchPalette onOpen={vi.fn()} onClose={vi.fn()} />);
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(33));
  fireEvent.change(document.querySelector(".search-palette input")!, {
    target: { value: "@user34" },
  });
  expect(screen.getAllByRole("option")).toHaveLength(1);
  expect(screen.getByText("Алёна Петрова")).toBeInTheDocument();
});
