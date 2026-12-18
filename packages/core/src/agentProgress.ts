import type { components } from "@comamessenger/protocol";
import type { MessengerAPI } from "./api";
import type { ChatMember, Message } from "./types";

export type AgentProgress = components["schemas"]["AgentMessageProgress"];
type Member = Pick<ChatMember, "actor_id" | "type" | "display_name">;
const working = (p: AgentProgress) =>
  ["queued", "thinking", "tool"].includes(p.state);

export function agentProgressQuery(
  api: Pick<MessengerAPI, "agentProgress">,
  viewer: string,
  chat: string,
  messages: readonly Message[],
  members: readonly Member[],
  root?: string | null,
) {
  const own = messages.filter(
    (m) =>
      m.actor_id === viewer &&
      m.chat_id === chat &&
      m.created_seq > 0 &&
      !m.deleted_at,
  );
  const ids = own.map((m) => m.id).slice(-50);
  if (root && !ids.includes(root) && own.some((m) => m.id === root))
    ids[0] = root;
  // A reply in a thread can enqueue a new linked turn even after the
  // original message has been on screen for a while.
  const recent = messages.some(
    (m) =>
      (ids.includes(m.id) ||
        (m.thread_root_id && ids.includes(m.thread_root_id))) &&
      Date.now() - Date.parse(m.created_at) < 20000,
  );
  const replies = own
    .filter((m) => ids.includes(m.id))
    .map((m) => m.thread_reply_count);
  return {
    queryKey: ["agent-progress", viewer, chat, ids, replies],
    enabled: !!ids.length && members.some((m) => m.type === "agent"),
    queryFn: () => api.agentProgress(chat, ids),
    retry: false,
    gcTime: 30000,
    refetchInterval: ({
      state,
    }: {
      state: {
        data?: AgentProgress[];
        dataUpdateCount: number;
        status: string;
      };
    }): number | false => {
      if (state.status === "error") return false;
      // Triggers may be created just after the send or a peer publication.
      if (
        state.data?.some(
          (p) => working(p) && Date.parse(p.expires_at) > Date.now() - 5000,
        )
      )
        return 2500;
      if (recent && state.dataUpdateCount < 5) return 2500;
      return false;
    },
  };
}

export function agentProgressView(
  items: readonly AgentProgress[] | undefined,
  members: readonly Member[],
  language = "en",
) {
  const ru = language.startsWith("ru");
  const names = new Map(
    members
      .filter((m) => m.type === "agent")
      .map((m) => [m.actor_id, m.display_name]),
  );
  const byMessage = new Map<string, AgentProgress[]>();
  const pending: string[] = [];
  const labels = ru
    ? {
        queued: "в очереди",
        thinking: "думает…",
        tool: "использует инструмент…",
        replied: "ответил",
        reacted: "реакция",
        completed: "завершено",
        failed: "нет ответа",
      }
    : {
        queued: "queued",
        thinking: "thinking…",
        tool: "using a tool…",
        replied: "replied",
        reacted: "reacted",
        completed: "finished",
        failed: "no response",
      };
  const name = (p: AgentProgress) =>
    (p.from_actor_id ? names.get(p.from_actor_id) + " → " : "") +
    names.get(p.actor_id);
  const label = (p: AgentProgress) => name(p) + " · " + labels[p.state];
  for (const item of items ?? []) {
    if (
      !names.has(item.actor_id) ||
      (item.from_actor_id && !names.has(item.from_actor_id))
    )
      continue;
    const p =
      working(item) && Date.parse(item.expires_at) <= Date.now()
        ? { ...item, state: "failed" as const }
        : item;
    const list = byMessage.get(p.message_id) ?? [];
    list.push(p);
    byMessage.set(p.message_id, list);
    if (working(p)) pending.push(label(p));
  }
  const rows = new Map<
    string,
    { read: boolean; summary: string; details: string }
  >();
  for (const [id, list] of byMessage) {
    const readers = new Set(
      list.filter((p) => !p.depth && p.read_at).map((p) => p.actor_id),
    );
    const shown = list.filter((p) => working(p) || p.state === "failed");
    const summary = shown.length
      ? shown.map(label).join(" · ")
      : readers.size
        ? (ru ? "Прочитано" : "Read") +
          (readers.size > 1 ? " · " + readers.size : "")
        : "";
    const details = list
      .map((p) => {
        if (!p.read_at) return label(p);
        const time = new Date(p.read_at).toLocaleTimeString(ru ? "ru" : "en", {
          hour: "2-digit",
          minute: "2-digit",
        });
        return label(p) + " · " + (ru ? "прочитано " : "read ") + time;
      })
      .join("\n");
    if (summary) rows.set(id, { read: !!readers.size, summary, details });
  }
  return {
    rows,
    subtitle: pending.length ? [...new Set(pending)].join(" · ") : undefined,
  };
}
export type AgentProgressRow = ReturnType<
  ReturnType<typeof agentProgressView>["rows"]["get"]
>;
