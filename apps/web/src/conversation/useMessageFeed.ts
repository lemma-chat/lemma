import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useStore } from "zustand";
import type { ClientMessage, MessengerAPI } from "@comamessenger/core";
import type { MessengerStore } from "../shell/MessengerContext";

const emptyMessages: ClientMessage[] = [];

/**
 * Loads history for a chat, keeps the scroll anchored (read boundary on open,
 * bottom while following), marks messages read and paginates upwards.
 */
/** Scrolls to a message opened by a link, a push or a reminder and marks it briefly. */
function highlight(messageID: string) {
  const element = document.getElementById(`message-${messageID}`);
  if (!element) return;
  element.scrollIntoView({ block: "center" });
  element.classList.add("message--highlight");
  window.setTimeout(() => element.classList.remove("message--highlight"), 2400);
}

export function useMessageFeed({
  api,
  store,
  chatID,
  scroller,
  whenReady,
  obscured = false,
}: {
  api: MessengerAPI;
  store: MessengerStore;
  chatID: string;
  scroller: RefObject<HTMLDivElement | null>;
  whenReady(): Promise<void>;
  obscured?: boolean;
}) {
  const messages = useStore(
    store,
    (state) => state.messages[chatID] ?? emptyMessages,
  );
  const routeTarget = new URLSearchParams(window.location.search).get(
    "message",
  );
  const [reload, setReload] = useState(0);
  const [endSeq, setEndSeq] = useState<number | null>(null);
  const [returnID, setReturnID] = useState<string | null>(null);
  const [previousError, setPreviousError] = useState(false);
  const [jumpError, setJumpError] = useState(false);
  const generation = useRef(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingPrevious, setLoadingPrevious] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [newBelow, setNewBelow] = useState(0);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [feedReady, setFeedReady] = useState(false);
  const [unreadAnchor, setUnreadAnchor] = useState(0);
  const loadingPreviousRef = useRef(false);
  const atBottom = useRef(true);
  const initialPositioned = useRef(false);
  const pendingInitialPosition = useRef<{
    chatID: string;
    target?: string;
    hasUnread: boolean;
    lastReadSeq: number;
  } | null>(null);
  const previousVisibleLength = useRef(0);
  const lastReadRequested = useRef(0);

  const visible = messages.filter(
    (item) =>
      !item.thread_root_id && (endSeq === null || item.created_seq <= endSeq),
  );
  const virtual = useVirtualizer({
    count: visible.length,
    getItemKey: (index) => visible[index]!.id,
    getScrollElement: () => scroller.current,
    estimateSize: () => 68,
    overscan: 12,
  });

  // A deep link and the latest page are alternative entry points. Only the
  // most recent navigation may commit data or move the virtualized list.
  const openPage = useCallback(
    async (target?: string, initial = false, source?: string) => {
      const ticket = ++generation.current;
      setJumpError(false);
      setPreviousError(false);
      try {
        const [page] = await Promise.all([
          target
            ? api.messageContext(target)
            : api.messages(chatID, { limit: 50 }),
          whenReady(),
        ]);
        if (ticket !== generation.current) return;
        if (
          target &&
          !page.messages.some(
            (item) =>
              item.id === target &&
              item.chat_id === chatID &&
              !item.thread_root_id,
          )
        )
          throw new Error("Missing message");
        const unread = store
          .getState()
          .unread.chats.find((item) => item.chat_id === chatID);
        const lastReadSeq = unread?.last_read_seq ?? 0;
        setUnreadAnchor(lastReadSeq);
        lastReadRequested.current = lastReadSeq;
        initialPositioned.current = false;
        atBottom.current = false;
        const later = "has_later" in page && page.has_later;
        setEndSeq(
          later
            ? Math.max(...page.messages.map((item) => item.created_seq))
            : null,
        );
        setHasMore(
          "has_earlier" in page
            ? page.has_earlier
            : page.next_before_seq != null,
        );
        setReturnID(source ?? null);
        setNewBelow(0);
        setShowScrollDown(later);
        pendingInitialPosition.current = {
          chatID,
          target,
          hasUnread: initial && !target && Boolean(unread?.unread_count),
          lastReadSeq,
        };
        store.getState().replaceMessages(chatID, page.messages);
        if (!page.messages.length) {
          pendingInitialPosition.current = null;
          initialPositioned.current = true;
          atBottom.current = true;
          setFeedReady(true);
        }
      } catch {
        if (ticket !== generation.current) return;
        if (initial) {
          setLoadError(true);
          setFeedReady(true);
        } else setJumpError(true);
      }
    },
    [api, chatID, store, whenReady],
  );

  useEffect(() => {
    initialPositioned.current = false;
    pendingInitialPosition.current = null;
    atBottom.current = false;
    setFeedReady(false);
    setLoadError(false);
    void openPage(routeTarget ?? undefined, true);
    return () => {
      generation.current++;
    };
  }, [openPage, routeTarget, reload]);

  // Opening a quote, wrapping the draft or showing the keyboard changes the
  // viewport without adding a message. Follow the end only for readers there.
  useEffect(() => {
    const element = scroller.current;
    if (!element || !feedReady) return;
    const observer = new ResizeObserver(() => {
      if (
        initialPositioned.current &&
        atBottom.current &&
        !loadingPreviousRef.current
      )
        element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, [scroller, feedReady]);

  const latestSeq = visible.at(-1)?.created_seq ?? 0;
  const markLatestRead = useCallback(() => {
    if (
      endSeq !== null ||
      !initialPositioned.current ||
      obscured ||
      document.visibilityState !== "visible" ||
      !latestSeq ||
      latestSeq >= Number.MAX_SAFE_INTEGER ||
      latestSeq <= lastReadRequested.current
    )
      return;
    lastReadRequested.current = latestSeq;
    void api
      .markRead(chatID, latestSeq)
      .then(() =>
        store.getState().setUnread({
          ...store.getState().unread,
          chats: store
            .getState()
            .unread.chats.map((item) =>
              item.chat_id === chatID
                ? {
                    ...item,
                    unread_count: 0,
                    mention_count: 0,
                    last_read_seq: latestSeq,
                  }
                : item,
            ),
        }),
      )
      .catch(() => {
        if (lastReadRequested.current === latestSeq)
          lastReadRequested.current = unreadAnchor;
      });
  }, [api, chatID, latestSeq, store, unreadAnchor, obscured, endSeq]);

  useEffect(() => {
    const resume = () => {
      if (initialPositioned.current && atBottom.current) markLatestRead();
    };
    resume();
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [markLatestRead]);

  useEffect(() => {
    const pending = pendingInitialPosition.current;
    if (!pending || pending.chatID !== chatID || !visible.length) return;
    const ticket = generation.current;
    pendingInitialPosition.current = null;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const element = scroller.current;
        if (!element || ticket !== generation.current) return;
        const finishPositioning = () => {
          if (ticket !== generation.current) return;
          const distance =
            element.scrollHeight - element.scrollTop - element.clientHeight;
          atBottom.current = endSeq === null && distance < 64;
          setShowScrollDown(!atBottom.current);
          initialPositioned.current = true;
          setFeedReady(true);
          if (atBottom.current) markLatestRead();
        };
        if (pending.target) {
          const target = pending.target;
          const index = visible.findIndex((item) => item.id === target);
          if (index >= 0) virtual.scrollToIndex(index, { align: "center" });
          requestAnimationFrame(() => {
            if (ticket !== generation.current) return;
            highlight(target);
            requestAnimationFrame(finishPositioning);
          });
        } else if (pending.hasUnread) {
          let lastReadIndex = -1;
          for (let index = visible.length - 1; index >= 0; index -= 1) {
            if (visible[index]!.created_seq <= pending.lastReadSeq) {
              lastReadIndex = index;
              break;
            }
          }
          const targetIndex = Math.max(0, lastReadIndex);
          const targetID = visible[targetIndex]!.id;
          virtual.scrollToIndex(targetIndex, {
            align: pending.lastReadSeq > 0 ? "center" : "start",
          });
          requestAnimationFrame(() => {
            if (ticket !== generation.current) return;
            document
              .getElementById(`message-${targetID}`)
              ?.scrollIntoView({ block: "center" });
            requestAnimationFrame(finishPositioning);
          });
        } else {
          element.scrollTop = element.scrollHeight;
          requestAnimationFrame(finishPositioning);
        }
      }),
    );
  }, [chatID, endSeq, markLatestRead, scroller, virtual, visible]);

  useEffect(() => {
    const previous = previousVisibleLength.current;
    previousVisibleLength.current = visible.length;
    if (
      !initialPositioned.current ||
      loadingPreviousRef.current ||
      visible.length <= previous
    )
      return;
    const added = visible.length - previous;
    if (atBottom.current)
      requestAnimationFrame(() => {
        const element = scroller.current;
        if (!element) return;
        element.scrollTo({ top: element.scrollHeight });
        markLatestRead();
      });
    else {
      setNewBelow((value) => value + added);
      setShowScrollDown(true);
    }
  }, [markLatestRead, scroller, visible.length]);

  async function loadPrevious() {
    if (loadingPreviousRef.current || !hasMore) return;
    const first = visible.find(
      (item) => item.created_seq < Number.MAX_SAFE_INTEGER,
    );
    if (!first) return;
    const ticket = generation.current;
    loadingPreviousRef.current = true;
    setPreviousError(false);
    setLoadingPrevious(true);
    const element = scroller.current;
    const anchor =
      element &&
      Array.from(element.querySelectorAll<HTMLElement>("article.message")).find(
        (row) =>
          row.getBoundingClientRect().bottom >
          element.getBoundingClientRect().top,
      );
    const anchorTop = anchor?.getBoundingClientRect().top;
    const previousHeight = element?.scrollHeight ?? 0;
    try {
      const page = await api.messages(chatID, { beforeSeq: first.created_seq });
      if (ticket !== generation.current) return;
      previousVisibleLength.current = visible.length + page.messages.length;
      store.getState().prependMessages(chatID, page.messages);
      setHasMore(page.next_before_seq != null);
      requestAnimationFrame(() => {
        if (ticket !== generation.current || !element) return;
        element.scrollTop += element.scrollHeight - previousHeight;
        requestAnimationFrame(() => {
          if (ticket !== generation.current || !anchor || anchorTop == null)
            return;
          const row = document.getElementById(anchor.id);
          if (row && element.contains(row))
            element.scrollTop += row.getBoundingClientRect().top - anchorTop;
        });
      });
    } catch {
      if (ticket === generation.current) setPreviousError(true);
    } finally {
      loadingPreviousRef.current = false;
      setLoadingPrevious(false);
    }
  }

  function jump(messageID: string, source?: string) {
    return openPage(messageID, false, source);
  }

  function onScroll(element: HTMLDivElement) {
    if (!initialPositioned.current) return;
    if (!previousError && element.scrollTop < 96) void loadPrevious();
    atBottom.current =
      endSeq === null &&
      element.scrollHeight - element.scrollTop - element.clientHeight < 64;
    setShowScrollDown(!atBottom.current);
    if (atBottom.current) {
      setNewBelow(0);
      markLatestRead();
    }
  }

  function scrollToBottom() {
    if (endSeq !== null || loadError) {
      setLoadError(false);
      void openPage();
      return;
    }
    setReturnID(null);
    scroller.current?.scrollTo({
      top: scroller.current.scrollHeight,
      behavior: "smooth",
    });
    setNewBelow(0);
  }

  return {
    messages,
    visible,
    virtual,
    hasMore,
    loadingPrevious,
    loadError,
    newBelow,
    showScrollDown,
    feedReady,
    unreadAnchor,
    onScroll,
    scrollToBottom,
    jump,
    retryInitial: () => setReload((value) => value + 1),
    returnID,
    jumpError,
    previousError,
    loadPrevious,
    hasLater: endSeq !== null,
  };
}
