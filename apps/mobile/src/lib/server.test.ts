import { afterEach, describe, expect, it, vi } from "vitest";
import { parseInviteDeepLink, pendingInvite } from "./inviteLinks";
import { redirectSystemPath } from "../app/+native-intent";
import { displayServer, normalizeServerURL, parseServerInput } from "./server";

afterEach(() => vi.unstubAllGlobals());

describe("normalizeServerURL", () => {
  it("defaults to HTTPS and strips trailing slashes and default ports", () => {
    expect(normalizeServerURL("  Chat.Acme.ru ")).toBe("https://chat.acme.ru");
    expect(normalizeServerURL("https://acme.ru:443/coma/")).toBe(
      "https://acme.ru/coma",
    );
    expect(normalizeServerURL("https://acme.ru:8443")).toBe(
      "https://acme.ru:8443",
    );
  });

  it("allows plain HTTP only for local development hosts", () => {
    vi.stubGlobal("__DEV__", true);
    expect(normalizeServerURL("http://localhost:8080")).toBe(
      "http://localhost:8080",
    );
    expect(normalizeServerURL("http://10.0.2.2:8080/")).toBe(
      "http://10.0.2.2:8080",
    );
    expect(normalizeServerURL("http://chat.acme.ru")).toBeNull();
  });

  it("blocks HTTP in release builds, including invitations and saved development addresses", () => {
    vi.stubGlobal("__DEV__", false);
    for (const host of [
      "localhost",
      "127.0.0.1",
      "[::1]",
      "10.0.2.2",
      "chat.acme.ru",
    ]) {
      const server = `http://${host}:8080`;
      expect(normalizeServerURL(server)).toBeNull();
      expect(parseServerInput(`${server}/invite/test`)).toBeNull();
      expect(
        parseInviteDeepLink(
          `coma://invite?server=${encodeURIComponent(server)}&token=test`,
        ),
      ).toBeNull();
      expect(normalizeServerURL(`https://${host}:8080`)).toBe(
        `https://${host}:8080`,
      );
    }
  });

  it("rejects values that are not an instance address", () => {
    for (const value of [
      "",
      "ftp://acme.ru",
      "https://user@acme.ru",
      "https://acme.ru?next=/",
      "https://acme.ru:70000",
      "acme ru",
    ])
      expect(normalizeServerURL(value)).toBeNull();
  });
});

describe("parseServerInput", () => {
  it("extracts the server and token from an invitation link", () => {
    vi.stubGlobal("__DEV__", false);
    expect(parseServerInput("https://chat.acme.ru/invite/AbC_12-x")).toEqual({
      serverURL: "https://chat.acme.ru",
      inviteToken: "AbC_12-x",
    });
    expect(parseServerInput("chat.acme.ru")).toEqual({
      serverURL: "https://chat.acme.ru",
    });
    expect(parseServerInput("http://chat.acme.ru/invite/x")).toBeNull();
  });

  it("shows the server without the scheme", () => {
    expect(displayServer("https://acme.ru/coma")).toBe("acme.ru/coma");
  });
});

describe("parseInviteDeepLink", () => {
  it("reads the server and token from the app scheme", () => {
    expect(
      parseInviteDeepLink("coma://invite?server=chat.acme.ru&token=t0k-en"),
    ).toEqual({ serverURL: "https://chat.acme.ru", inviteToken: "t0k-en" });
    expect(parseInviteDeepLink("coma://invite?server=chat.acme.ru")).toBeNull();
    expect(parseInviteDeepLink("https://chat.acme.ru/invite/x")).toBeNull();
  });
});

it("opens only the HTTPS workspace after the browser redeemed the invite", () => {
  vi.stubGlobal("__DEV__", false);
  expect(
    parseInviteDeepLink("coma://workspace?server=https%3A%2F%2Fchat.test"),
  ).toEqual({ serverURL: "https://chat.test" });
  expect(
    parseInviteDeepLink("coma://workspace?server=https://chat.test&token=old"),
  ).toBeNull();
  expect(
    parseInviteDeepLink("coma://workspace?server=http://chat.test"),
  ).toBeNull();
});

describe("handoff after registering in the browser", () => {
  it.each([true, false])(
    "handles cold and warm links exactly once (initial=%s)",
    (initial) => {
      const path = "coma://server?server=https%3A%2F%2Fchat.test%3A8443";
      const target = { serverURL: "https://chat.test:8443" };
      expect(redirectSystemPath({ path, initial })).toBe("/");
      expect(pendingInvite.take()).toEqual(target);
      expect(pendingInvite.take()).toBeNull();
      expect(parseServerInput(path)).toEqual(target);
      expect(parseServerInput(target.serverURL)).toEqual(target);
    },
  );

  it("also handles the previous, decoded iOS link", () => {
    const path = "coma://workspace?server=https://chat.test";
    expect(redirectSystemPath({ path, initial: false })).toBe("/");
    expect(pendingInvite.take()).toEqual({ serverURL: "https://chat.test" });
  });

  it.each([
    "coma://server?server=https://chat.test&token=used",
    "coma://workspace?server=https://chat.test&server=https://other.test",
    "coma://server?server=https://chat.test/invite/used",
    "coma://server?server=http://localhost",
    "coma://server?server=https://login@chat.test",
    "coma://server?server=https://chat.test%3Ftoken%3Dused",
    "coma://workspace?server=%",
  ])(
    "discards invalid targets without opening an unmatched route: %s",
    (path) => {
      expect(redirectSystemPath({ path, initial: true })).toBe("/");
      expect(pendingInvite.take()).toBeNull();
      expect(parseServerInput(path)).toBeNull();
    },
  );

  it("leaves unrelated routes and unredeemed invitations intact", () => {
    const path = "coma://chat/123";
    expect(redirectSystemPath({ path, initial: false })).toBe(path);
    expect(
      redirectSystemPath({
        path: "coma://invite?server=chat.test&token=abc",
        initial: true,
      }),
    ).toBe("/");
    expect(pendingInvite.take()).toEqual({
      serverURL: "https://chat.test",
      inviteToken: "abc",
    });
  });
});
