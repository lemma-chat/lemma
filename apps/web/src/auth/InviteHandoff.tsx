import { useTranslation } from "react-i18next";
import { apiURL } from "../lib/branding";
import { Button, Dialog } from "../ui";

export function InviteHandoff({ onClose }: { onClose(): void }) {
  const { t } = useTranslation();
  // The redeemed invitation, session and profile never leave this origin.
  const server = new URL(apiURL || "/", window.location.origin).origin;
  const android = /Android/i.test(navigator.userAgent);
  return (
    <Dialog title={t("browserJoined")} onClose={onClose} sheet size="sm">
      <div className="invite-handoff">
        <p>{t("browserVoice")}</p>
        <strong dir="ltr">{server}</strong>
        <Button
          variant="primary"
          block
          onClick={() =>
            window.location.assign(
              `coma://workspace?server=${encodeURIComponent(server)}`,
            )
          }
        >
          {t("openLemma")}
        </Button>
        <Button block onClick={onClose}>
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
