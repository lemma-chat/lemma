import { useEffect, useState } from "react";
import { connectionNoticeDelayMs } from "@comamessenger/core";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { cx } from "../ui";
import { useMessenger } from "./MessengerContext";

export function ConnectionPill({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { store } = useMessenger();
  const realtime = useStore(store, (state) => state.realtime);
  const connected = realtime === "live" || realtime === "backlog";
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (connected) {
      setOffline(false);
      return;
    }
    const timer = window.setTimeout(
      () => setOffline(true),
      connectionNoticeDelayMs,
    );
    return () => window.clearTimeout(timer);
  }, [connected]);
  const live = connected || !offline;
  return (
    <div
      className={cx(
        "connection-pill",
        live ? "connection-pill--live" : "connection-pill--offline",
        className,
      )}
      role="status"
    >
      <i aria-hidden="true" />
      {live ? t("live") : t("offlineReconnecting")}
    </div>
  );
}
