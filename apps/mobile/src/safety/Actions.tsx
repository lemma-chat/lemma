import { useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useSignedIn } from "@/session/SessionProvider";
import { messageOf } from "@/lib/errors";
import { SettingsGroup, ActionRow, Divider } from "@/ui/Settings";
import { useSafety } from "./SafetyGate";

export function useSafetyActions() {
  const { t } = useTranslation();
  const { api } = useSignedIn();
  const queries = useQueryClient();
  const { state, refresh } = useSafety();
  const blocked = (id: string) => state.blocked.some((p) => p.id === id);
  function report(target_id: string, message_id?: string) {
    async function submit(reason: "abuse" | "spam" | "other") {
      try {
        await api.reportAbuse({ target_id, message_id, reason });
        Alert.alert(t("safetyReported"));
      } catch (error) {
        Alert.alert(messageOf(error));
      }
    }
    // Android supports up to three buttons. The final confirmation explains who sees the report.
    function confirm(reason: "abuse" | "spam" | "other") {
      Alert.alert(
        t("safetyReport"),
        t(message_id ? "safetyDisclosure" : "safetyProfileDisclosure"),
        [
          { text: t("cancel"), style: "cancel" },
          { text: t("safetySend"), onPress: () => void submit(reason) },
        ],
      );
    }
    Alert.alert(
      t("safetyReason"),
      undefined,
      [
        { text: t("safetyAbuse"), onPress: () => confirm("abuse") },
        { text: t("safetySpam"), onPress: () => confirm("spam") },
        { text: t("cancel"), style: "cancel" },
      ],
      { cancelable: true },
    );
  }
  function toggle(id: string) {
    const next = !blocked(id);
    async function commit() {
      try {
        await api.blockActor(id, next);
        void queries.invalidateQueries({ queryKey: ["chat-directory"] });
        await refresh();
      } catch (error) {
        Alert.alert(messageOf(error));
      }
    }
    const label = t(next ? "safetyBlock" : "safetyUnblock");
    Alert.alert(label, t(next ? "safetyBlockHint" : "safetyUnblockHint"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: label,
        style: next ? "destructive" : "default",
        onPress: () => void commit(),
      },
    ]);
  }
  return { report, toggle, blocked };
}

export function PersonSafety({ actorID }: { actorID: string }) {
  const { t } = useTranslation();
  const { blocked, toggle, report } = useSafetyActions();
  return (
    <SettingsGroup>
      <ActionRow label={t("safetyReport")} onPress={() => report(actorID)} />
      <Divider />
      <ActionRow
        label={t(blocked(actorID) ? "safetyUnblock" : "safetyBlock")}
        tone="danger"
        onPress={() => toggle(actorID)}
      />
    </SettingsGroup>
  );
}
