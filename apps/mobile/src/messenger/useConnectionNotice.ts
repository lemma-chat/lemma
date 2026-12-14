import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useStore } from "zustand";
import { connectionNoticeDelayMs } from "@comamessenger/core";
import { useMessenger } from "./MessengerProvider";

/** Occupies the existing header line, never a row above the scroll view. */
export function useConnectionNotice() {
  const { t } = useTranslation();
  const { store, stale } = useMessenger();
  const realtime = useStore(store, (state) => state.realtime);
  const connecting =
    realtime === "connecting" ||
    realtime === "authenticating" ||
    realtime === "reconnecting" ||
    realtime === "resync_required";
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (!connecting) {
      setDelayed(false);
      return;
    }
    const timer = setTimeout(() => setDelayed(true), connectionNoticeDelayMs);
    return () => clearTimeout(timer);
  }, [connecting]);

  if (stale) return t("offlineShort");
  if (!connecting || !delayed) return null;
  return realtime === "reconnecting"
    ? t("reconnectingShort")
    : t("realtimeConnecting");
}
