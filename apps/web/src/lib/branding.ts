import type { PublicBranding } from "@comamessenger/core";

export const productName = "Lemma";

export function publicWorkspaceName(
  branding: Pick<PublicBranding, "workspace_name" | "version">,
) {
  const { workspace_name: name, version } = branding;
  // Version zero means setup has not created a workspace yet.
  return version === 0 && (name === "Coma" || name === "Coma Messenger")
    ? productName
    : name;
}

declare global {
  interface Window {
    /** Written at container start by /config.js (apps/web/docker). */
    __COMA_CONFIG__?: { apiURL?: string };
  }
}

/**
 * Core API origin. The production image sets it at start from COMA_API_URL,
 * so one image serves every installation; empty means the page's own origin
 * (Core behind the same reverse proxy). VITE_API_URL is for `vite dev`.
 */
export const apiURL =
  window.__COMA_CONFIG__?.apiURL ||
  import.meta.env.VITE_API_URL ||
  window.location.origin;

export function brandingLogoURL() {
  return `${apiURL}/api/v1/branding/logo?v=${Date.now()}`;
}

/** Browser tab icon used when the workspace has not uploaded its own. */
export const comaFavicon = `${import.meta.env.BASE_URL}favicon.svg`;

export function applyPublicBranding(branding: PublicBranding, baseURL: string) {
  if (/^#[0-9A-Fa-f]{6}$/.test(branding.accent_color)) {
    // The accent lands in a separate variable: theme.css derives --coma-primary
    // from it per theme, so a dark workspace colour stays readable in dark mode.
    const root = document.documentElement;
    root.style.setProperty("--coma-accent", branding.accent_color);
    root.dataset.branded = "true";
  }
  const name = publicWorkspaceName(branding);
  document.title =
    name && name !== productName ? `${name} — ${productName}` : productName;
  let favicon = document.querySelector<HTMLLinkElement>(
    "link[rel='icon'][data-coma-branding]",
  );
  if (!favicon) {
    favicon = document.createElement("link");
    favicon.rel = "icon";
    favicon.dataset.comaBranding = "true";
    document.head.append(favicon);
  }
  favicon.href = branding.favicon_url
    ? `${baseURL}${branding.favicon_url}`
    : comaFavicon;
}
