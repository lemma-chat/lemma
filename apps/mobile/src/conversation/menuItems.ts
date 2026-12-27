import type { MessageMenuAction as BaseAction } from "@comamessenger/core";
export type MessageMenuAction = BaseAction | "quote" | "report" | "block" | "unblock";
// The menu order and rights live in @comamessenger/core, shared with the web.
export { messageMenu, type MessageMenuFacts } from "@comamessenger/core";

// Only reorder actions that are already authorized for this message.
// Keep the original dividers and order on the second page.
export function mobileMessageActions(sections: MessageMenuAction[][]) {
  const available = new Set(sections.flat());
  const shortcuts: MessageMenuAction[] = [
    "reply",
    "quote",
    available.has("copyText")
      ? "copyText"
      : available.has("unsave")
        ? "unsave"
        : "save",
    "forward",
  ];
  const primary = shortcuts.filter((action) => available.has(action));
  const more = sections
    .map((section) => section.filter((action) => !primary.includes(action)))
    .filter((section) => section.length > 0);
  return { primary, more };
}
