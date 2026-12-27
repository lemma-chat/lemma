import { it, expect, vi, beforeEach } from "vitest";
import { MessengerAPI, APIError, type Draft } from "@comamessenger/core";
import {
  claimDrafts,
  getLocalDraft,
  setLocalDraft,
  refreshDrafts,
  hydrateDrafts,
  syncDraft,
} from "./drafts";

const remote = { chat_id: "room", body: "server", version: 4 } as Draft;
beforeEach(() => {
  localStorage.clear();
  claimDrafts("user");
});
function client() {
  const api = new MessengerAPI("");
  vi.spyOn(api, "tokenOwnerID").mockReturnValue("user");
  return api;
}
it("preserves the last keystroke and an offline deletion on re-entry", async () => {
  const api = client();
  setLocalDraft("room", null, "offline");
  hydrateDrafts([remote]);
  expect(getLocalDraft("room", null)).toBe("offline");
  setLocalDraft("room", null, "");
  vi.spyOn(api, "deleteDraft").mockRejectedValueOnce(new Error("offline"));
  await syncDraft(api, "room", null);
  hydrateDrafts([remote]);
  expect(getLocalDraft("room", null)).toBe("");
});
it("orders a newer edit after the in-flight mirror and keeps its body", async () => {
  const api = client();
  let finish!: (value: Draft) => void;
  const put = vi
    .spyOn(api, "putDraft")
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ ...remote, version: 2 });
  setLocalDraft("room", null, "first");
  const first = syncDraft(api, "room", null);
  await vi.waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  setLocalDraft("room", null, "second");
  const second = syncDraft(api, "room", null);
  finish({ ...remote, version: 1 });
  await Promise.all([first, second]);
  expect(put).toHaveBeenLastCalledWith("room", "second", 1, undefined);
  expect(getLocalDraft("room", null)).toBe("second");
});
it("does not automatically overwrite a conflicting draft on another device", async () => {
  const api = client();
  const put = vi
    .spyOn(api, "putDraft")
    .mockRejectedValueOnce(new APIError(409, "validation_failed", "conflict"));
  vi.spyOn(api, "drafts").mockResolvedValue([remote]);
  setLocalDraft("room", null, "local");
  await syncDraft(api, "room", null);
  await syncDraft(api, "room", null);
  hydrateDrafts([remote]);
  expect(put).toHaveBeenCalledTimes(1);
  expect(getLocalDraft("room", null)).toBe("local");
});

it("drops a synchronized copy sent on another device while keeping outstanding edits", () => {
  hydrateDrafts([remote, { ...remote, chat_id: "another" }]);
  setLocalDraft("another", null, "untouched");
  hydrateDrafts([]);
  expect(getLocalDraft("room", null)).toBe("");
  expect(getLocalDraft("another", null)).toBe("untouched");
});
it("does not resurrect a sent message when an older list finally arrives", async () => {
  const api = client();
  hydrateDrafts([remote]);
  let release!: (rows: Draft[]) => void;
  vi.spyOn(api, "drafts").mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const snapshot = refreshDrafts(api);
  setLocalDraft("room", null, "");
  const del = vi.spyOn(api, "deleteDraft").mockResolvedValue(undefined);
  await syncDraft(api, "room", null);
  expect(del).toHaveBeenCalledWith("room", undefined, 4);
  release([remote]);
  await snapshot;
  expect(getLocalDraft("room", null)).toBe("");
});

it("mirrors a reply without persisting its author's text", async () => {
  const api = client();
  const put = vi
    .spyOn(api, "putDraft")
    .mockResolvedValue({ ...remote, version: 1 });
  const target = {
    id: "msg",
    body: "original private text",
    selection: { version: 2, start: 1, end: 3 },
  };
  setLocalDraft("room", null, "answer", target);
  await syncDraft(api, "room", null);
  expect(put).toHaveBeenCalledWith("room", "answer", 0, undefined, {
    id: "msg",
    selection: target.selection,
  });
  expect(JSON.stringify(localStorage)).not.toContain(target.body);
});
