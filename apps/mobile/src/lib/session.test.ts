import { afterEach, describe, expect, it, vi } from "vitest";
import { isRefreshRejected, MessengerAPI } from "@comamessenger/core";
import { refreshTokenStore } from "./session";

const keychain = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: 1,
  getItemAsync: async (key: string) => keychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => keychain.set(key, value),
  deleteItemAsync: async (key: string) => keychain.delete(key),
}));
vi.mock("expo-crypto", () => {
  let sequence = 0;
  return {
    CryptoDigestAlgorithm: { SHA256: "SHA256" },
    digestStringAsync: async (_algorithm: string, input: string) =>
      "digest-" + input,
    getRandomBytesAsync: async (size: number) =>
      new Uint8Array(size).fill(++sequence),
  };
});

const client = () =>
  new MessengerAPI("https://chat.test", undefined, refreshTokenStore);
const success = (token: string) =>
  Response.json({
    access_token: "access",
    refresh_token: token,
    user: { id: "account" },
  });

describe("mobile session rotation", () => {
  afterEach(() => {
    keychain.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("bounds a stalled refresh, retries with the same nonce and ignores a late response", async () => {
    vi.useFakeTimers();
    await refreshTokenStore.save("original");
    const api = client();
    const attempts: RequestInit[] = [];
    let finish!: (response: Response) => void;
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      attempts.push(init);
      // A transport that never reports the abort back to JS.
      if (attempts.length === 1)
        return new Promise<Response>((resolve) => {
          finish = resolve;
        });
      return Promise.resolve(success("new"));
    });
    const result = expect(api.refresh()).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
    expect(attempts[0]!.signal?.aborted).toBe(true);
    expect(await refreshTokenStore.load()).toBe("original");

    await api.refresh();
    const nonces = attempts.map((r) =>
      new Headers(r.headers).get("X-Lemma-Refresh-Nonce"),
    );
    expect(nonces[0]).toBeTruthy();
    expect(nonces).toEqual([nonces[0], nonces[0]]);
    finish(success("stale"));
    await vi.advanceTimersByTimeAsync(0);
    expect(await refreshTokenStore.load()).toBe("new");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("persists the attempt before sending, then retries it across a restart", async () => {
    keychain.set("coma.refresh_token", "original");
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const nonce = new Headers(init.headers).get("X-Lemma-Refresh-Nonce")!;
      expect(nonce).toMatch(/^[a-f0-9]{64}$/);
      expect(keychain.get("lemma.refresh_retry")).toContain(nonce);
      sent.push(nonce);
      if (sent.length === 1) throw new TypeError("connection lost");
      return success("new");
    });
    await expect(client().refresh()).rejects.toThrow("connection lost");
    expect(await refreshTokenStore.load()).toBe("original");
    await client().refresh();
    expect(await refreshTokenStore.load()).toBe("new");
    await client().refresh();
    expect(sent[1]).toBe(sent[0]);
    expect(sent[2]).not.toBe(sent[1]);
    await refreshTokenStore.save(null);
    expect(keychain.size).toBe(0);
  });

  it.each([429, 503, 401])(
    "keeps credentials on a proxy error (%i)",
    async (status) => {
      await refreshTokenStore.save("existing");
      vi.stubGlobal("fetch", async () => new Response("proxy", { status }));
      const error = await client()
        .refresh()
        .catch((e) => e);
      expect(error.status).toBe(status);
      expect(isRefreshRejected(error)).toBe(false);
      expect(await refreshTokenStore.load()).toBe("existing");
    },
  );

  it("does not erase a new login when a stale refresh fails", async () => {
    await refreshTokenStore.save("existing");
    vi.stubGlobal("fetch", async () => {
      await refreshTokenStore.save("another");
      return Response.json({ code: "invalid_refresh_token" }, { status: 401 });
    });
    await expect(client().refresh()).rejects.toThrow("Session changed");
    expect(await refreshTokenStore.load()).toBe("another");
  });

  it("does not restore an account signed out during a refresh", async () => {
    await refreshTokenStore.save("existing");
    vi.stubGlobal("fetch", async () => {
      await refreshTokenStore.save(null);
      return success("stale");
    });
    await expect(client().refresh()).rejects.toThrow("Session changed");
    expect(await refreshTokenStore.load()).toBeNull();
  });

  it("shares the retry nonce between concurrent clients", async () => {
    const [a, b] = await Promise.all([
      refreshTokenStore.nonce!("old"),
      refreshTokenStore.nonce!("old"),
    ]);
    expect(a).toBe(b);
  });

  it("retries a late 401 with the newly issued token without rotating again", async () => {
    await refreshTokenStore.save("existing");
    const api = client();
    api.useAccessToken("old");
    let rotations = 0;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith("/auth/refresh")) {
        rotations++;
        return success("next");
      }
      if (new Headers(init.headers).get("Authorization") === "Bearer old") {
        await api.refresh();
        return new Response(null, { status: 401 });
      }
      return Response.json({ id: "account" });
    });
    expect((await api.me()).id).toBe("account");
    expect(rotations).toBe(1);
  });
});
