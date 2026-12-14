import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { apiURL } from "../lib/branding";
import { Button, Dialog } from "../ui";

export function InviteHandoff({
  workspaceName,
  onClose,
}: {
  workspaceName: string;
  onClose(): void;
}) {
  const { t } = useTranslation();
  // The redeemed invitation, session and profile never leave this origin.
  const server = new URL(apiURL || "/", window.location.origin).origin;
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(server);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }

  // Older apps route "server" to the connection screen and ignore the
  // parameter. New apps also use it to prefill the same HTTPS link.
  const appLink = `coma://server?server=${encodeURIComponent(server)}`;
  const android = /Android/i.test(navigator.userAgent);
  return (
    <Dialog
      title={t("browserJoined")}
      description={workspaceName}
      onClose={onClose}
      sheet
      size="sm"
      className="invite-handoff-dialog"
    >
      <div className="invite-handoff">
        <a
          className="ui-button ui-button--primary ui-button--block"
          href={appLink}
          aria-describedby="handoff-copy-hint"
          // Start the fallback copy in the tap itself. Awaiting it first can
          // lose the browser gesture required to open a native app.
          onClick={() => {
            void copyLink();
          }}
        >
          {t("openLemma")}
        </a>
        <p className="invite-handoff__login">{t("handoffLogin")}</p>
        <div className="invite-handoff__link">
          <p id="handoff-copy-hint">{t("handoffInstructions")}</p>
          <strong dir="ltr">{server}</strong>
          <Button block onClick={copyLink}>
            {copy === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
            <span aria-live="polite">
              {copy === "copied" ? t("linkCopied") : t("handoffCopy")}
            </span>
          </Button>
        </div>
        {copy === "manual" && <p role="status">{t("handoffManual")}</p>}
        <Button variant="ghost" block onClick={onClose}>
          {t("stayInBrowser")}
        </Button>
        {android ? (
          <a href="https://lemma.chat/beta/" target="_blank" rel="noreferrer">
            {t("installAndroid")}
          </a>
        ) : (
          <p>
            {t("installIOS")}{" "}
            <a
              href="https://apps.apple.com/app/id899247664"
              target="_blank"
              rel="noreferrer"
            >
              TestFlight
            </a>
          </p>
        )}
      </div>
    </Dialog>
  );
}
