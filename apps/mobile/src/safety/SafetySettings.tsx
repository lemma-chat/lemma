import { Fragment, useState } from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { APIError } from "@comamessenger/core";
import { useSession, useSignedIn } from "@/session/SessionProvider";
import { removeDeletedAccountPush } from "@/push/registration";
import { messageOf } from "@/lib/errors";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";
import { Button } from "@/ui/Button";
import { Notice } from "@/ui/Notice";
import { ActionRow, SettingsGroup, SwitchRow, Divider } from "@/ui/Settings";
import { LegalLinks } from "./LegalLinks";
import { useSafety } from "./SafetyGate";
import { useSafetyActions } from "./Actions";

function DeleteAccount() {
  const { t } = useTranslation();
  const { api, user } = useSignedIn();
  const { forgetServer } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [failure, setFailure] = useState("");
  const owner = user.role === "owner";
  function close() {
    setPassword("");
    setFailure("");
    setOpen(false);
  }
  async function submit() {
    setBusy(true);
    setFailure("");
    try {
      await api.deleteAccount(password);
    } catch (error) {
      setPassword("");
      setFailure(
        error instanceof APIError &&
          error.code === "ownership_transfer_required"
          ? t("safetyTransfer")
          : messageOf(error),
      );
      setBusy(false);
      return;
    }
    setPassword("");
    try {
      api.clearToken();
      const [local, push] = await Promise.allSettled([
        forgetServer(),
        removeDeletedAccountPush(api),
      ]);
      if (local.status === "rejected" || push.status === "rejected")
        throw Error("local account cleanup failed");
      Alert.alert(
        t("safetyDeleted"),
        push.value ? undefined : t("safetyRelayRetry"),
      );
    } catch {
      Alert.alert(t("safetyLocalClear"));
    }
  }
  function confirm() {
    Alert.alert(t("safetyDelete"), t("safetyDeleteLast"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("safetyDeleteForever"),
        style: "destructive",
        onPress: () => void submit(),
      },
    ]);
  }
  return (
    <SettingsGroup title={t("safetyAccount")}>
      {!open ? (
        <ActionRow
          testID="delete-account"
          label={t("safetyDelete")}
          tone="danger"
          onPress={() => setOpen(true)}
        />
      ) : (
        <View style={{ gap: 12, padding: 16 }}>
          <Text weight="semibold">
            {user.organization_name} · {user.email}
          </Text>
          {owner ? (
            <>
              <Text>{t("safetyTransfer")}</Text>
              <Button
                label={t("transferOwnership")}
                onPress={() => router.push("/settings/workspace/transfer")}
              />
            </>
          ) : (
            <>
              <Text size={15}>{t("safetyDeleteHint")}</Text>
              <TextField
                testID="delete-account-password"
                label={t("currentPassword")}
                secureTextEntry
                autoComplete="current-password"
                autoCapitalize="none"
                value={password}
                editable={!busy}
                onChangeText={setPassword}
              />
              {failure ? <Notice title={failure} /> : null}
              <ActionRow
                label={t("safetyDeleteForever")}
                tone="danger"
                pending={busy}
                disabled={!password || busy}
                onPress={confirm}
              />
            </>
          )}
          <Button
            variant="ghost"
            label={t("cancel")}
            disabled={busy}
            onPress={close}
          />
        </View>
      )}
    </SettingsGroup>
  );
}

function Reports() {
  const { api } = useSignedIn();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["safety-reports"],
    queryFn: () => api.safetyReports(),
    refetchOnMount: "always",
  });
  async function resolve(id: string, message?: string) {
    setBusy(true);
    try {
      if (message) await api.deleteMessage(message);
      await api.resolveReport(id);
      await q.refetch();
    } catch (err) {
      Alert.alert(messageOf(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <SettingsGroup title={t("safetyQueue")} hint={t("safetyQueueHint")}>
      {q.isError ? (
        <Notice
          title={messageOf(q.error)}
          actionLabel={t("retry")}
          onAction={() => void q.refetch()}
        />
      ) : null}
      {q.data?.length === 0 ? (
        <ActionRow label={t("safetyEmpty")} onPress={() => void q.refetch()} />
      ) : null}
      {q.data?.map((item) => (
        <View key={item.id} style={{ padding: 14, gap: 8 }}>
          <Text weight="semibold">
            {item.name} ·{" "}
            {t(
              item.reason === "spam"
                ? "safetySpam"
                : item.reason === "abuse"
                  ? "safetyAbuse"
                  : "safetyOther",
            )}
          </Text>
          <Text size={13} tone="muted">
            {new Date(item.created_at).toLocaleString()}
          </Text>
          {item.excerpt ? <Text>{item.excerpt}</Text> : null}
          <ActionRow
            label={t("safetyProfile")}
            onPress={() => router.push(`/people/${item.target_id}`)}
          />
          {item.message_id ? (
            <ActionRow
              label={t("deleteMessage")}
              disabled={busy}
              tone="danger"
              onPress={() =>
                Alert.alert(t("deleteMessage"), t("safetyRemoveHint"), [
                  { text: t("cancel"), style: "cancel" },
                  {
                    text: t("delete"),
                    style: "destructive",
                    onPress: () => void resolve(item.id, item.message_id),
                  },
                ])
              }
            />
          ) : null}
          <ActionRow
            label={t("safetyResolve")}
            disabled={busy}
            onPress={() => void resolve(item.id)}
          />
          <Divider />
        </View>
      ))}
    </SettingsGroup>
  );
}
export function SafetySettings() {
  const { t } = useTranslation();
  const { state, allowAI } = useSafety();
  const { toggle } = useSafetyActions();
  const [pending, setPending] = useState(false);
  async function save(value: boolean) {
    setPending(true);
    try {
      await allowAI(value);
    } catch (error) {
      Alert.alert(messageOf(error));
    } finally {
      setPending(false);
    }
  }
  const disclosure = [state.ai_providers.join(", "), t("safetyAIExplain")]
    .filter(Boolean)
    .join("\n\n");
  function change(value: boolean) {
    if (!value) {
      void save(false);
      return;
    }
    Alert.alert(t("safetyAI"), disclosure, [
      { text: t("cancel"), style: "cancel" },
      { text: t("safetyAllow"), onPress: () => void save(true) },
    ]);
  }
  return (
    <>
      <SettingsGroup title={t("safetyAITitle")} hint={disclosure}>
        <SwitchRow
          testID="allow-ai"
          label={t("safetyAI")}
          value={state.ai_allowed}
          disabled={pending}
          onChange={change}
        />
      </SettingsGroup>
      {state.blocked.length ? (
        <SettingsGroup title={t("safetyBlocked")}>
          {state.blocked.map((p, i) => (
            <Fragment key={p.id}>
              {i ? <Divider /> : null}
              <ActionRow
                label={p.name}
                hint={t("safetyUnblock")}
                onPress={() => toggle(p.id)}
              />
            </Fragment>
          ))}
        </SettingsGroup>
      ) : null}
      {state.can_moderate ? <Reports /> : null}
      <SettingsGroup>
        <LegalLinks />
      </SettingsGroup>
      <DeleteAccount />
    </>
  );
}
