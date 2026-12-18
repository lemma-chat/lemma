import { expect, test, vi } from "vitest";
import {
  agentProgressQuery,
  agentProgressView,
  type AgentProgress,
} from "./agentProgress";
import type { Message } from "./types";

const members = ["Alpha", "Beta"].map((name) => ({
  actor_id: name,
  type: "agent" as const,
  display_name: name,
}));
const now = new Date().toISOString();
const turn: AgentProgress = {
  message_id: "root",
  actor_id: "Alpha",
  depth: 0,
  expires_at: new Date(Date.now() + 60000).toISOString(),
  state: "queued",
};
test("a receipt belongs to one source, and a peer reading a reply never reads the root", () => {
  const view = agentProgressView(
    [
      turn,
      {
        ...turn,
        actor_id: "Beta",
        depth: 1,
        from_actor_id: "Alpha",
        read_at: now,
        state: "tool",
      },
      { ...turn, message_id: "next", read_at: now, state: "replied" },
    ],
    members,
    "ru",
  );
  expect(view.rows.get("root")?.read).toBe(false);
  expect(view.rows.get("next")?.read).toBe(true);
  expect(view.subtitle).toContain("Alpha → Beta · использует инструмент");
  expect(view.rows.get("next")?.details).toContain("прочитано");
});
test("expired work stops, and a departed actor does not appear", () => {
  const view = agentProgressView(
    [
      { ...turn, expires_at: new Date(0).toISOString() },
      { ...turn, actor_id: "gone" },
    ],
    members,
    "en",
  );
  expect(view.subtitle).toBeUndefined();
  expect(view.rows.get("root")?.summary).toBe("Alpha · no response");
  expect(view.rows.get("root")?.read).toBe(false);
});
test("batch only persisted, own messages and stop polling when idle or denied", async () => {
  const api = { agentProgress: vi.fn(async () => []) };
  const own = {
    actor_id: "u",
    id: "m",
    chat_id: "chat",
    created_seq: 1,
    created_at: now,
  } as Message;
  const inputs = [
    own,
    { ...own, id: "bad", deleted_at: now },
    { ...own, id: "local", created_seq: 0 },
    { ...own, actor_id: "v", id: "foreign" },
  ];
  const q = agentProgressQuery(api, "u", "chat", inputs, members);
  await q.queryFn();
  expect(api.agentProgress).toHaveBeenCalledWith("chat", ["m"]);
  expect(agentProgressQuery(api, "u", "chat", inputs, []).enabled).toBe(false);
  const state = { data: [turn], status: "success", dataUpdateCount: 8 };
  expect(q.refetchInterval({ state })).toBe(2500);
  expect(q.refetchInterval({ state: { ...state, status: "error" } })).toBe(
    false,
  );
  expect(q.refetchInterval({ state: { ...state, data: [] } })).toBe(false);
});
