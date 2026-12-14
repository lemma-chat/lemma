import type {
  Message,
  MessageRequestViewer,
  TaskStatus,
} from "@comamessenger/core";
import { RequestCard } from "../requests/RequestCard";
import { TaskCard } from "../tasks/TaskCard";
import { demoNow, demoTime, me, members, todayAt } from "./scenarios";

export type Progress = {
  answer: MessageRequestViewer["answer"];
  status: TaskStatus;
};

export function Activity({
  message,
  alt,
  progress,
  update,
}: {
  message: Message;
  alt: number;
  progress: Progress;
  update(change: Partial<Progress>): void;
}) {
  if (message.type === "request") {
    const { answer } = progress;
    return (
      <RequestCard
        message={{
          ...message,
          request: {
            status: "open",
            closed_reason: null,
            answer: {
              preset: "custom",
              options: alt
                ? ["В 10:00", "В 15:00"]
                : ["Я могу выйти", "Не смогу"],
            },
            allow_comment: true,
            due_at: null,
            auto_remind_at: null,
            audience: { kind: "chat", label: "", count: 2 },
            answered_count: answer ? 2 : 1,
            waiting_count: answer ? 0 : 1,
            version: 1,
          },
        }}
        now={demoTime}
        selfID={me.actor_id}
        viewer={{
          role: "recipient",
          answer,
          can_answer: true,
          can_change: !!answer,
          can_view_answers: false,
          can_close: false,
          can_remind: false,
          next_remind_at: null,
          tally: null,
        }}
        actions={{
          busy: null,
          async answer(option, comment = "") {
            update({
              answer: {
                option,
                comment,
                answered_at: demoNow(),
                late: false,
                version: 1,
              },
            });
            return true;
          },
          close: async () => false,
          remind: async () => false,
        }}
      />
    );
  }
  return (
    <TaskCard
      message={{
        ...message,
        task: {
          title: message.body,
          description: alt
            ? "Приложить таблицу посещаемости."
            : "Перенести детскую группу на 16:00.",
          status: progress.status,
          canceled_reason: null,
          status_changed_at: null,
          status_changed_by: null,
          assignee: {
            kind: "person",
            actor_id: me.actor_id,
            label: "",
            candidate_ids: [],
            in_chat: true,
          },
          due_at: todayAt(alt ? 17 : 12),
          remind_before_due: true,
          items: [],
          items_done: 0,
          source: null,
          last_nudge_at: null,
          nudge_count: 0,
          version: 1,
        },
      }}
      now={demoTime}
      members={members}
      viewer={{ actorID: me.actor_id, chatRole: "member" }}
      actions={{
        busy: null,
        async setStatus(status) {
          update({ status });
          return true;
        },
        take: async () => false,
        checkItem: async () => false,
        nudge: async () => false,
      }}
    />
  );
}
