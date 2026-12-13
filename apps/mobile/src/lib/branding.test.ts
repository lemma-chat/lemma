import { describe, expect, it } from "vitest";
import { publicWorkspaceName } from "./branding";

describe("publicWorkspaceName", () => {
  it("uses the new app name for the default from an earlier server", () => {
    expect(publicWorkspaceName({ workspace_name: "Coma", version: 0 })).toBe(
      "Lemma",
    );
    expect(
      publicWorkspaceName({ workspace_name: "Coma Messenger", version: 0 }),
    ).toBe("Lemma");
  });

  it("preserves a configured organization's name", () => {
    expect(publicWorkspaceName({ workspace_name: "Coma", version: 1 })).toBe(
      "Coma",
    );
    expect(publicWorkspaceName({ workspace_name: "Опора", version: 3 })).toBe(
      "Опора",
    );
  });

  it("leaves the workspace name unset while branding is unavailable", () => {
    expect(publicWorkspaceName(null)).toBeUndefined();
  });
});
