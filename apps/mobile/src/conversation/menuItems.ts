import type { MessageMenuAction as BaseAction } from "@comamessenger/core";
export type MessageMenuAction = BaseAction | "report" | "block" | "unblock";
// The menu order and rights live in @comamessenger/core, shared with the web.
export {
  canPinIn,
  messageMenu,
  type MessageMenuFacts,
} from "@comamessenger/core";
