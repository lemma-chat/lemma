import { describe, expect, it, vi } from "vitest";
import { APIError } from "@comamessenger/core";
import { safetyKey, startupSafety, termsVersion } from "./startup";

const accepted = {
  accepted: true,
  ai_allowed: false,
  ai_providers: [],
  blocked: [],
  can_moderate: false,
};

describe("offline startup", () => {
  it("does not wait for a second network request after a refresh timeout", async () => {
    const api = { safety: vi.fn() };
    const key = safetyKey("https://chat.test", "me");
    expect(JSON.parse(key)).toEqual([
      "safety",
      termsVersion,
      "https://chat.test",
      "me",
    ]);
    const cache = new Map([[key, accepted]]);
    const read = (server: string, user: string) =>
      startupSafety(
        api,
        true,
        async () => cache.get(safetyKey(server, user)) ?? null,
      );
    expect((await read("https://chat.test", "me")).state).toBe(accepted);
    expect((await read("https://other.test", "me")).state).toBeNull();
    expect((await read("https://chat.test", "another")).state).toBeNull();
    cache.set(key, { ...accepted, accepted: false });
    expect((await read("https://chat.test", "me")).state).toBeNull();
    expect(api.safety).not.toHaveBeenCalled();
  });

  it("uses the server on retry and never overrides its response with cached acceptance", async () => {
    const api = {
      safety: vi
        .fn()
        .mockResolvedValueOnce({ ...accepted, accepted: false })
        .mockRejectedValueOnce(new APIError(403, "forbidden", "Forbidden")),
    };
    const read = vi.fn().mockResolvedValue(accepted);
    expect((await startupSafety(api, false, read)).state?.accepted).toBe(false);
    await expect(startupSafety(api, false, read)).rejects.toMatchObject({
      status: 403,
    });
    expect(read).not.toHaveBeenCalled();
  });
});
