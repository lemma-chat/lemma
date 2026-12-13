import type { PublicBranding } from "@comamessenger/core";

export const appName = "Lemma";
export const legacyAppName = "Coma";

export function publicWorkspaceName(
  branding: Pick<PublicBranding, "workspace_name" | "version"> | null,
): string | undefined {
  // Earlier servers report the default name with version 0 before setup.
  // A configured workspace starts at version 1 and can be named Coma.
  if (
    branding?.version === 0 &&
    (branding.workspace_name === legacyAppName ||
      branding.workspace_name === "Coma Messenger")
  )
    return appName;
  return branding?.workspace_name || undefined;
}
