import { APIError, type MessengerAPI } from "@comamessenger/core";

export const termsVersion = "2026-12-14";
export type SafetyState = Awaited<ReturnType<MessengerAPI["safety"]>>;

export function safetyKey(server: string, userID: string) {
  return JSON.stringify(["safety", termsVersion, server, userID]);
}

/** Only the current account's acceptance of the current terms permits an offline start. */
export async function startupSafety(
  api: Pick<MessengerAPI, "safety">,
  offline: boolean,
  read: () => Promise<SafetyState | null>,
) {
  // Don't follow a failed network refresh with another blocking request.
  if (!offline) {
    try {
      return { source: "server", state: await api.safety() } as const;
    } catch (cause) {
      if (cause instanceof APIError) throw cause;
    }
  }
  const cached = await read().catch(() => null);
  return { source: "cache", state: cached?.accepted ? cached : null } as const;
}
