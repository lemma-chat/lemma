import { useState } from "react";
import { Bell, BellOff, Info } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, InlineError } from "../ui";
import { messageOf } from "../errors";
import { enableBrowserPush, supportsBrowserPush } from "../lib/browserPush";
import { useMessenger } from "../shell/MessengerContext";

const browserHelpURL =
  "https://support.google.com/chrome/answer/3220216?hl=ru";

export function NotificationDialog({ onClose }: { onClose(): void }) {
  const { t } = useTranslation();
  const { api } = useMessenger();
  const supported = supportsBrowserPush();
  const [permission, setPermission] = useState<NotificationPermission>(
    supported ? Notification.permission : "denied",
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function enable() {
    setPending(true);
    setError("");
    try {
      const result = await enableBrowserPush(api,t("notificationUnavailable"));
      setPermission(result);
      if (result !== "granted") return;
      onClose();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setPending(false);
    }
  }
  const variant = !supported
    ? "unsupported"
    : permission === "denied"
      ? "denied"
      : "default";
  return (
    <Dialog
      title={t("notificationEnable")}
      onClose={onClose}
      size="sm"
      sheet
      plain
      hideClose
      className={`notify-dialog notify-dialog--${variant}`}
      footer={
        variant === "unsupported" ? (
          <>
            <Button variant="primary" disabled>
              {t("enable")}
            </Button>
            <Button onClick={onClose}>{t("understood")}</Button>
          </>
        ) : variant === "denied" ? (
          <>
            <Button variant="primary" disabled>
              {t("enable")}
            </Button>
            <a className="ui-button ui-button--ghost ui-button--md" href={browserHelpURL} target="_blank" rel="noreferrer">
              {t("howToAllow")}
            </a>
          </>
        ) : (
          <>
            <Button onClick={onClose} disabled={pending}>
              {t("skip")}
            </Button>
            <Button variant="primary" pending={pending} onClick={() => void enable()}>
              {t("enable")}
            </Button>
          </>
        )
      }
    >
      <span className="notify-dialog__icon" aria-hidden="true">
        {variant === "denied" ? <BellOff /> : variant === "unsupported" ? <Info /> : <Bell />}
      </span>
      <h3 className="notify-dialog__title">
        {variant === "denied"
          ? t("notificationDenied")
          : variant === "unsupported"
            ? t("pushUnsupportedTitle")
            : t("enableNotificationsTitle")}
      </h3>
      <p className="notify-dialog__text">
        {variant === "denied"
          ? t("notificationDeniedHint")
          : variant === "unsupported"
            ? t("pushUnsupportedHint")
            : t("enableNotificationsHint")}
      </p>
      {error && <InlineError title={error} />}
    </Dialog>
  );
}
