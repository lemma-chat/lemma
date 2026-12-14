import { Users, UserPlus } from "lucide-react";
import { chatAvatarSource } from "@comamessenger/core";
import { useTranslation } from "react-i18next";
import type { Chat } from "@comamessenger/core";
import { Avatar, Button } from "../ui";
import { formatLongDate } from "../lib/format";
import { chatGlyph } from "../lib/chats";

/** Shown at the very top of history: who the chat is and when it started. */
export function ChatIntro({
  chat,
  title,
  onAddMembers,
  onMembers,
}: {
  chat: Chat;
  title: string;
  onAddMembers?(): void;
  onMembers(): void;
}) {
  const { t } = useTranslation();
  return (
    <section className="chat-intro">
      <Avatar
        name={title}
        seed={chat.avatar_seed}
        {...chatAvatarSource(chat)}
        agent={chat.direct_peer?.type === "agent"}
        glyph={chatGlyph(chat)}
        size="xxl"
      />
      <h2>{title}</h2>
      <p>
        {chat.topic ? `${t("topicLabel", { topic: chat.topic })} · ` : ""}
        {t("createdOn", { date: formatLongDate(chat.created_at) })}
      </p>
      {chat.kind !== "direct" && (
        <Button size="sm" onClick={onAddMembers ?? onMembers}>
          {onAddMembers ? (
            <>
              <UserPlus />
              {t("addMembers")}
            </>
          ) : (
            <>
              <Users />
              {t("members")}
            </>
          )}
        </Button>
      )}
    </section>
  );
}
