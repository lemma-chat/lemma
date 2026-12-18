import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type {
  MessengerAPI,
  PublicBranding,
  TokenResponse,
  User,
} from "@comamessenger/core";
import { createMessengerAPI } from "@/lib/api";
import { claimUserData, clearUserData, serverStorage } from "@/lib/database";
import { APIError, isRefreshRejected } from "@comamessenger/core";
import { pendingInvite } from "@/lib/inviteLinks";
import { normalizeServerURL, type ServerTarget } from "@/lib/server";
import { refreshTokenStore } from "@/lib/session";
import { unregisterFromPush } from "@/push/registration";
import { cacheUser, cachedUser } from "@/messenger/cache";

export type SessionPhase =
  | { kind: "loading" }
  | { kind: "server"; suggested?: string; confirmSwitch?: boolean }
  | { kind: "offline"; server: string }
  | { kind: "signed-out"; server: string; inviteToken?: string }
  | { kind: "signed-in"; server: string; user: User; offlineStart?: boolean };

export class ServerUnreachableError extends Error {}

type SessionValue = {
  phase: SessionPhase;
  api: MessengerAPI | null;
  branding: PublicBranding | null;
  /** Checks that the address is a Lemma server and switches to it. */
  connect(target: ServerTarget, signal?: AbortSignal): Promise<void>;
  authenticated(tokens: TokenResponse): Promise<void>;
  retry(): void;
  signOut(): Promise<void>;
  sessionExpired(): void;
  forgetServer(): Promise<void>;
  updateUser(user: User): void;
  /** Reloads the workspace name, accent and logo after they change. */
  refreshBranding(): void;
  dismissInvite(): void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value)
    throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

/** Signed-in only: the API client and user of the active session. */
export function useSignedIn(): { api: MessengerAPI; user: User } {
  const { phase, api } = useSession();
  if (phase.kind !== "signed-in" || !api)
    throw new Error("useSignedIn requires a signed-in session");
  return { api, user: phase.user };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<SessionPhase>({ kind: "loading" });
  const [api, setAPI] = useState<MessengerAPI | null>(null);
  const [branding, setBranding] = useState<PublicBranding | null>(null);

  const resume = useCallback(async (server: string, client: MessengerAPI) => {
    setAPI(client);
    void client
      .branding()
      .then(setBranding)
      .catch(() => undefined);
    let tokens: TokenResponse;
    try {
      tokens = await client.refresh();
    } catch (cause) {
      if (isRefreshRejected(cause)) {
        setPhase({ kind: "signed-out", server });
        return;
      }
      // Keep transient failures offline. Never show cached account data
      // while secure storage is inaccessible or a logout has cleared it.
      const stored = await refreshTokenStore.load().catch(() => null);
      const user = stored ? await cachedUser().catch(() => null) : null;
      setPhase(
        user
          ? {
              kind: "signed-in",
              server,
              user,
              offlineStart: !(cause instanceof APIError),
            }
          : { kind: "offline", server },
      );
      return;
    }
    try {
      await claimUserData(tokens.user.id);
      setPhase({ kind: "signed-in", server, user: tokens.user });
    } catch {
      // Never fall back to an old account if binding the new one failed.
      setPhase({ kind: "offline", server });
    }
  }, []);

  // The account shown on an offline start.
  useEffect(() => {
    if (phase.kind === "signed-in")
      void cacheUser(phase.user).catch(() => undefined);
  }, [phase]);

  useEffect(() => {
    void (async () => {
      const server = await serverStorage.get();
      // Older releases could remember HTTP. Never send a refresh token there.
      if (!server || normalizeServerURL(server) !== server)
        setPhase({ kind: "server", confirmSwitch: !!server });
      else await resume(server, createMessengerAPI(server));
    })();
  }, [resume]);

  const connect = useCallback(
    async ({ serverURL, inviteToken }: ServerTarget, signal?: AbortSignal) => {
      const client = createMessengerAPI(serverURL);
      // The public branding endpoint doubles as a check that this is Lemma.
      const value = await client.branding(signal).catch(() => {
        throw new ServerUnreachableError(serverURL);
      });
      if (signal?.aborted) return;
      if (!value || typeof value.workspace_name !== "string") {
        throw new ServerUnreachableError(serverURL);
      }
      const previous = await serverStorage.get();
      if (signal?.aborted) return;
      if (previous !== serverURL) {
        await refreshTokenStore.save(null);
        await clearUserData();
      }
      if (signal?.aborted) return;
      await serverStorage.set(serverURL);
      setAPI(client);
      setBranding(value);
      setPhase({ kind: "signed-out", server: serverURL, inviteToken });
    },
    [],
  );

  // A signed-in user following an invitation keeps the current session.
  useEffect(() => {
    if (phase.kind === "loading") return;
    const consume = () => {
      const target = pendingInvite.take();
      if (!target || phase.kind === "signed-in") return;
      if (!target.inviteToken) {
        if (
          phase.kind === "server" ||
          (phase.kind === "signed-out" &&
            !phase.inviteToken &&
            phase.server !== target.serverURL)
        )
          setPhase({
            kind: "server",
            suggested: target.serverURL,
            // Never replace a previously selected server without confirmation.
            confirmSwitch: phase.kind === "signed-out" || phase.confirmSwitch,
          });
        return;
      }
      void connect(target).catch(() => undefined);
    };
    consume();
    return pendingInvite.subscribe(consume);
  }, [connect, phase]);

  const authenticated = useCallback(
    async (tokens: TokenResponse) => {
      if (phase.kind === "loading" || phase.kind === "server") return;
      await claimUserData(tokens.user.id);
      setPhase({ kind: "signed-in", server: phase.server, user: tokens.user });
    },
    [phase],
  );

  const retry = useCallback(() => {
    if (phase.kind !== "offline" || !api) return;
    setPhase({ kind: "loading" });
    void resume(phase.server, api);
  }, [api, phase, resume]);

  const signOut = useCallback(async () => {
    if (phase.kind !== "signed-in" || !api) return;
    await unregisterFromPush(api);
    await api.logout().catch(() => refreshTokenStore.save(null));
    await clearUserData();
    setPhase({ kind: "signed-out", server: phase.server });
  }, [api, phase]);

  const sessionExpired = useCallback(() => {
    setPhase((current) =>
      current.kind === "signed-in"
        ? { kind: "signed-out", server: current.server }
        : current,
    );
  }, []);

  const forgetServer = useCallback(async () => {
    await refreshTokenStore.save(null);
    await clearUserData();
    await serverStorage.set(null);
    setAPI(null);
    setBranding(null);
    setPhase({ kind: "server" });
  }, []);

  const updateUser = useCallback((user: User) => {
    setPhase((current) =>
      current.kind === "signed-in" ? { ...current, user } : current,
    );
  }, []);

  const refreshBranding = useCallback(() => {
    void api
      ?.branding()
      .then(setBranding)
      .catch(() => undefined);
  }, [api]);

  const dismissInvite = useCallback(() => {
    setPhase((current) =>
      current.kind === "signed-out"
        ? { kind: "signed-out", server: current.server }
        : current,
    );
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      phase,
      api,
      branding,
      connect,
      authenticated,
      retry,
      signOut,
      sessionExpired,
      forgetServer,
      updateUser,
      refreshBranding,
      dismissInvite,
    }),
    [
      phase,
      api,
      branding,
      connect,
      authenticated,
      retry,
      signOut,
      sessionExpired,
      forgetServer,
      updateUser,
      refreshBranding,
      dismissInvite,
    ],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}
