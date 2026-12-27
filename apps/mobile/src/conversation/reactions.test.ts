import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import type { MessengerAPI } from "@comamessenger/core";
import { reactionsKey, toggleReaction } from "./reactions";

it("removes the highlighted emoji even with an outdated closed menu", async () => {
  const client = new QueryClient();
  client.setQueryData(reactionsKey("m"), []);
  const api = { react: vi.fn(), unreact: vi.fn(), reactions: vi.fn() };
  for (const selected of [false, true])
    await toggleReaction(
      api as unknown as MessengerAPI,
      client,
      "m",
      "👍",
      "me",
      selected,
    );
  expect(api.react).toHaveBeenCalledTimes(1);
  expect(api.unreact).toHaveBeenCalledWith("m", "👍");
  expect(api.reactions).not.toHaveBeenCalled();
  client.clear();
});

it("honours a second tap while the first request is pending", async () => {
  const client = new QueryClient();
  const writes: string[] = [];
  const api = {
    react: async () => {
      await Promise.resolve();
      writes.push("add");
    },
    unreact: async () => {
      writes.push("remove");
    },
  } as unknown as MessengerAPI;
  const tap = () => toggleReaction(api, client, "m", "👍", "me", false);
  await Promise.all([tap(), tap()]);
  expect(writes).toEqual(["add", "remove"]);
  client.clear();
});
