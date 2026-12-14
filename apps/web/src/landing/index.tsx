import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ChevronLeft, CornerUpLeft, FileText, Search, X } from "lucide-react";
import { messagePlainText } from "@comamessenger/core";
import "../i18n";
import "@fontsource-variable/onest";
import "@comamessenger/tokens/theme.css";
import "../styles/base.css";
import "../styles/ui.css";
import "../styles/chat-list.css";
import "../styles/conversation.css";
import "../styles/composer.css";
import "../styles/requests.css";
import "../styles/tasks.css";
import "./landing.css";
import { Avatar, IconButton, SearchField } from "../ui";
import { ChatRow } from "../chats/ChatRow";
import { Composer } from "../composer/Composer";
import {
  attachmentLimit,
  type ComposerAttachment,
} from "../composer/useAttachments";
import { MessageContent } from "../conversation/MessageContent";
import { Markdown } from "../markdown";
import { Activity, type Progress } from "./Cards";
import {
  authorOf,
  chatSummary,
  initial,
  line,
  me,
  members,
  respond,
  rooms,
  rules,
  type Line,
} from "./scenarios";

type Conversation = Progress & {
  lines: Line[];
  draft: string;
  files: ComposerAttachment[];
  reply: Line | null;
  pending: number;
};
function start(): Conversation[] {
  return Array.from({ length: rooms.length * 2 }, (_, i) => ({
    lines: initial(Math.floor(i / 2), i % 2),
    draft: "",
    reply: null,
    files: [],
    status: i % 2 ? "open" : "in_progress",
    answer: null,
    pending: 0,
  }));
}

const noop = () => {};
function Demo() {
  const [history, setHistory] = useState(start);
  const [variants, setVariants] = useState([0, 0, 0]);
  const [room, setRoom] = useState(0);
  const [list, setList] = useState(false);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState<string | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const timers = useRef(new Set<number>());
  const touched = useRef(new Set<number>());
  const alt = variants[room];
  const id = 2 * room + alt;
  const chat = history[id];
  function change(fn: (current: Conversation) => Partial<Conversation>) {
    if (!touched.current.has(room)) {
      touched.current.add(room);
      parent.postMessage({ type: "lemma:touched", room }, "*");
    }
    // The closure keeps the original room for delayed replies.
    setHistory((all) => all.map((c, i) => (i === id ? { ...c, ...fn(c) } : c)));
  }
  function update(patch: Partial<Conversation>) {
    change(() => patch);
  }
  function open(index: number) {
    setRoom(index);
    setList(false);
    setSearch(null);
    setFilter("");
  }
  function focusComposer() {
    document
      .querySelector<HTMLTextAreaElement>(".composer__input")
      ?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const timersToClear = timers.current;
    const reset = () => {
      timersToClear.forEach((timer) => clearTimeout(timer));
      timersToClear.clear();
      touched.current.clear();
      setHistory(start());
    };
    function receive({ source, data }: MessageEvent) {
      if (source !== parent || data?.type !== "lemma:demo") return;
      if (data.reset) reset();
      if (Array.isArray(data.variants) && data.variants.length === 3)
        setVariants(data.variants.map((v: unknown) => Number(v === 1)));
      if (Number.isInteger(data.room) && rooms[data.room]) open(data.room);
    }
    addEventListener("message", receive);
    parent.postMessage({ type: "lemma:ready" }, "*");
    return () => {
      removeEventListener("message", receive);
      timersToClear.forEach((timer) => clearTimeout(timer));
    };
  }, []);
  useLayoutEffect(() => {
    const node = scroll.current!;
    if (search === null) node.scrollTop = node.scrollHeight;
    else node.scrollTop = 0;
  }, [id, chat.lines, chat.reply, chat.files, chat.pending, search, list]);
  function send() {
    const body = chat.draft.trim();
    if (!body && !chat.files.length) return;
    const sent = line(room, me, body, {
      reply_to_id: chat.reply?.id,
      attachments: chat.files.map((file) => file.source),
    });
    change((c) => ({
      lines: [...c.lines, sent],
      draft: "",
      reply: null,
      files: [],
      pending: c.pending + 1,
    }));
    setSearch(null);
    focusComposer();
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      const answer = body
        ? respond(room, messagePlainText(body), alt)
        : line(
            room,
            members[3],
            "В демо видны только названия вложений. Файлы остаются на вашем устройстве.",
          );
      change((c) => ({ lines: [...c.lines, answer], pending: c.pending - 1 }));
    }, 780);
    timers.current.add(timer);
  }
  function jump(key: string) {
    setSearch(null);
    requestAnimationFrame(() => {
      const item = document.getElementById(key);
      const feed = scroll.current;
      if (item && feed)
        feed.scrollTop +=
          item.getBoundingClientRect().top - feed.getBoundingClientRect().top;
    });
  }
  const visible = chat.lines.filter(
    (m) =>
      !search ||
      messagePlainText(m.body).toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <aside className="chat-list" aria-label="Чаты">
        <header className="chat-list__head">
          <div className="chat-list__title">
            <h1>Чаты</h1>
            <span>{rooms.length}</span>
          </div>
          <SearchField
            value={filter}
            onChange={setFilter}
            placeholder="Поиск чатов"
            clearLabel="Очистить"
          />
        </header>
        <div className="chat-list__scroll">
          <div className="chat-list__rows">
            {rooms.map((title, i) => {
              const c = history[2 * i + variants[i]];
              return (
                title.toLowerCase().includes(filter.trim().toLowerCase()) && (
                  <ChatRow
                    key={i}
                    chat={chatSummary(i, c.lines.at(-1)!)}
                    selected={i === room}
                    ownID={me.actor_id}
                    onOpen={() => {
                      open(i);
                      parent.postMessage({ type: "lemma:room", room: i }, "*");
                    }}
                    contextMenu={false}
                    pinned={false}
                    pinnedCount={0}
                    unreadCount={0}
                    mentionCount={0}
                    folders={[]}
                    onLeave={noop}
                    onMarkRead={noop}
                    onTogglePin={noop}
                    onToggleMute={noop}
                    onToggleFolder={noop}
                  />
                )
              );
            })}
            {!rooms.some((title) =>
              title.toLowerCase().includes(filter.trim().toLowerCase()),
            ) && <p>Чат не найден</p>}
          </div>
        </div>
        <footer className="chat-list__footer">
          <Avatar name={me.display_name} seed={me.actor_id} size="sm" />
          {me.display_name}
        </footer>
      </aside>
      <section className="conversation" hidden={list} aria-label={rooms[room]}>
        <div className="conversation__main">
          <header className="conversation-head">
            <IconButton
              className="conversation-head__back"
              size="icon-lg"
              label="Все чаты"
              onClick={() => setList(true)}
            >
              <ChevronLeft />
            </IconButton>
            <Avatar name={rooms[room]} seed={rooms[room]} size="md" />
            <div className="conversation-head__title">
              <h1 className="truncate">{rooms[room]}</h1>
              <span className="truncate" aria-live="polite">
                {chat.pending ? "Лем печатает…" : "4 участника"}
              </span>
            </div>
            <div className="conversation-head__actions">
              <IconButton
                label={search === null ? "Поиск в чате" : "Закрыть поиск"}
                onClick={() => setSearch(search === null ? "" : null)}
              >
                {search === null ? <Search /> : <X />}
              </IconButton>
            </div>
          </header>
          {search !== null && (
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Поиск сообщений"
              autoFocus
              clearLabel="Очистить"
              onKeyDown={(e) => {
                if (e.key === "Escape") setSearch(null);
              }}
            />
          )}
          <div className="message-scroll message-scroll--ready" ref={scroll}>
            <div className="message-feed" role="log" aria-label="Переписка">
              {search === null && (
                <div className="day-separator">
                  <span>Сегодня</span>
                </div>
              )}
              {!visible.length && <p>Сообщений не найдено</p>}
              {visible.map((m) => {
                const author = authorOf(m);
                const reply = chat.lines.find(
                  (other) => other.id === m.reply_to_id,
                );
                return (
                  <article
                    className={
                      "message" +
                      (author.type === "agent" ? " message--agent" : "")
                    }
                    key={m.id}
                    id={m.id}
                  >
                    <MessageContent
                      message={m}
                      name={author.display_name}
                      author={author}
                      resolvedReply={reply}
                      replyAuthor={reply && authorOf(reply)}
                      onJump={jump}
                    >
                      {m.type === "text" ? (
                        <div className="message__body">
                          <Markdown source={m.body} />
                        </div>
                      ) : (
                        <Activity
                          message={m}
                          alt={alt}
                          progress={chat}
                          update={update}
                        />
                      )}
                      {m.attachments?.map((file, index) => (
                        <div className="local-file" key={index}>
                          <FileText size={16} />
                          {file.name}
                        </div>
                      ))}
                      {m.source !== undefined && (
                        <details
                          className="source"
                          onToggle={(e) => {
                            const feed = scroll.current;
                            if (feed && e.currentTarget.open) {
                              feed.scrollTop += Math.max(
                                0,
                                e.currentTarget.getBoundingClientRect().bottom -
                                  feed.getBoundingClientRect().bottom +
                                  8,
                              );
                            }
                          }}
                        >
                          <summary>
                            {m.source
                              ? "Памятка тренера"
                              : "Правила клуба, п. 4"}
                          </summary>
                          {rules[m.source]}
                        </details>
                      )}
                    </MessageContent>
                    <div className="message__toolbar">
                      <IconButton
                        size="icon-sm"
                        label="Ответить"
                        onClick={() => {
                          update({ reply: m });
                          focusComposer();
                        }}
                      >
                        <CornerUpLeft />
                      </IconButton>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
          <Composer
            key={id}
            members={members}
            authorID={me.actor_id}
            body={chat.draft}
            setBody={(draft) => update({ draft })}
            onBlur={noop}
            onSend={send}
            readonly={false}
            reply={chat.reply}
            replyAuthor={
              chat.reply ? authorOf(chat.reply).display_name : undefined
            }
            onCancelReply={() => update({ reply: null })}
            attachments={chat.files}
            onFiles={(files) =>
              change((c) => ({
                files: [
                  ...c.files,
                  ...files.map((source) => ({
                    id: crypto.randomUUID(),
                    source,
                    status: "ready" as const,
                    progress: 1,
                    controller: new AbortController(),
                  })),
                ].slice(0, attachmentLimit),
              }))
            }
            onCancelFile={(fileID) =>
              update({ files: chat.files.filter((file) => file.id !== fileID) })
            }
          />
        </div>
      </section>
    </>
  );
}
const theme = matchMedia("(prefers-color-scheme: dark)");
function setTheme() {
  document.documentElement.dataset.theme = theme.matches ? "dark" : "light";
}
setTheme();
theme.addEventListener("change", setTheme);
createRoot(document.getElementById("root")!).render(<Demo />);
