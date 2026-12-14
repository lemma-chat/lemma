import { afterEach, describe, expect, it, vi } from "vitest";
import { MessengerAPI } from "./api";
describe("account safety", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("sends separate decisions and exposes no password in the path", async () => {
    const send = vi.fn(
      async (_url: string, _options: RequestInit) =>
        new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", send);
    const api = new MessengerAPI("https://team.example.test", undefined, {
      load: async () => null,
      save: async () => {},
    });
    api.useAccessToken("test");
    await api.acceptSafety({ terms_version: "2026-12-14", ai_allowed: false });
    await api.acceptSafety({ terms_version: "2026-12-14", ai_allowed: true });
    await api.blockActor("user/1", true);
    await api.blockActor("user/1", false);
    await api.reportAbuse({
      target_id: "member",
      message_id: "message",
      reason: "spam",
    });
    await api.resolveReport("report");
    await api.deleteAccount("test-only password");
    expect(
      send.mock.calls.map(([url, init]) => [
        init.method,
        new URL(url).pathname,
      ]),
    ).toEqual([
      ["PUT", "/api/v1/me/safety"],
      ["PUT", "/api/v1/me/safety"],
      ["PUT", "/api/v1/me/blocks/user%2F1"],
      ["DELETE", "/api/v1/me/blocks/user%2F1"],
      ["POST", "/api/v1/safety/reports"],
      ["POST", "/api/v1/safety/reports/report/resolve"],
      ["POST", "/api/v1/me/delete"],
    ]);
    expect(
      send.mock.calls.map(
        ([, init]) => init.body && JSON.parse(String(init.body)),
      ),
    ).toEqual([
      { terms_version: "2026-12-14", ai_allowed: false },
      { terms_version: "2026-12-14", ai_allowed: true },
      undefined,
      undefined,
      { target_id: "member", message_id: "message", reason: "spam" },
      undefined,
      { current_password: "test-only password" },
    ]);
    for (const [, init] of send.mock.calls)
      expect(new Headers(init.headers).get("X-Coma-Client")).toBe("native");
  });
});
