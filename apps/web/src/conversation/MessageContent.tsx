import { ProfileLink } from "./ProfileLink";
import type { ReactNode } from "react";
import { Forward } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  quotePreview,
  type ChatMember,
  type Message,
} from "@comamessenger/core";
import { Avatar, Tag } from "../ui";
import { formatTime } from "../lib/format";
import { AutoReplyTag } from "../status/AutoReplyTag";

export function MessageContent({
  message,
  author,
  name,
  grouped = false,
  compact = false,
  marks,
  replyAuthor,
  resolvedReply,
  quoteUnavailable,
  onJump,
  children,
}: {
  message: Message;
  author?: ChatMember;
  name: string;
  grouped?: boolean;
  compact?: boolean;
  marks?: ReactNode;
  replyAuthor?: ChatMember;
  resolvedReply?: Message;
  quoteUnavailable?: boolean;
  onJump(id: string): void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const isAgent = author?.type === "agent";
  return (
    <>
      <div className="message__gutter">
        {!grouped && (
          <ProfileLink actorID={message.actor_id} className="message__profile" label={t("openProfile", { name })}>
            <Avatar
              name={name}
              seed={message.actor_id}
              actorID={author?.actor_id}
              avatarVersion={author?.avatar_version}
              agent={isAgent}
              size={compact ? "sm" : "md"}
            />
          </ProfileLink>
        )}
        {grouped && marks ? (
          <span className="message__marks message__marks--gutter">{marks}</span>
        ) : grouped ? (
          <time className="message__hover-time" dateTime={message.created_at}>
            {formatTime(message.created_at)}
          </time>
        ) : null}
      </div>
      <div className="message__content">
        {!grouped && (
          <header className="message__meta">
            <strong>
              <ProfileLink actorID={message.actor_id} className="message__profile">{name}</ProfileLink>
            </strong>
            {isAgent && <Tag tone="agent">{t("agentTag")}</Tag>}
            {message.auto_reply && !message.deleted_at && <AutoReplyTag />}
            {marks && <span className="message__marks">{marks}</span>}
            <time dateTime={message.created_at}>
              {formatTime(message.created_at)}
            </time>
            {message.edited_at &&
              !message.deleted_at &&
              !message.request &&
              !message.task &&
              !message.poll && (
                <span className="message__edited">{t("edited")}</span>
              )}
          </header>
        )}
        {message.forwarded_from && !message.deleted_at && (
          <span className="message__forwarded">
            <Forward aria-hidden="true" />
            {t("forwardedFrom", { name: message.forwarded_from.author_name })}
          </span>
        )}
        {message.reply_to_id && !message.deleted_at && (
          <button
            type="button"
            className="message__quote"
            onClick={() => onJump(message.reply_to_id!)}
          >
            <strong>{replyAuthor?.display_name ?? t("reply")}</strong>
            <span className="truncate">
              {resolvedReply
                ? quotePreview(resolvedReply, {
                    deleted: t("previewDeleted"),
                    attachment: t("previewAttachment"),
                    voice: t("previewVoice"),
                  }, message.reply_quote, t("quoteEdited"))
                : t(quoteUnavailable ? "quoteUnavailable" : "loading")}
            </span>
          </button>
        )}
        {children}
      </div>
    </>
  );
}
