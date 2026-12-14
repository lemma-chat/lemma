import { termsVersion } from "@/safety/SafetyGate";
import { SwitchRow } from "@/ui/Settings";
import { LegalLinks } from "@/safety/LegalLinks";
import { useState } from "react";
import { router } from "expo-router";
import { getCalendars } from "expo-localization";
import { useTranslation } from "react-i18next";
import { APIError } from "@comamessenger/core";
import { useSession } from "@/session/SessionProvider";
import { appName, publicWorkspaceName } from "@/lib/branding";
import { messageOf } from "@/lib/errors";
import { AuthScreen } from "@/ui/AuthScreen";
import { Button } from "@/ui/Button";
import { Notice } from "@/ui/Notice";
import { TextField } from "@/ui/TextField";

const passwordMinimum = 10;

export default function InviteScreen() {
  const { t } = useTranslation();
  const { phase, api, branding, authenticated, dismissInvite } = useSession();
  const token = phase.kind === "signed-out" ? phase.inviteToken : undefined;
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const username = handle.trim().replace(/^@/, "").toLowerCase();
  const validHandle = /^[a-z0-9][a-z0-9_.-]{1,31}$/.test(username);
  const [password, setPassword] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [invalid, setInvalid] = useState(!token);
  const [handleTaken, setHandleTaken] = useState(false);
  const [failure, setFailure] = useState("");
  const [touched, setTouched] = useState({
    name: false,
    handle: false,
    password: false,
  });
  const validName =
    Boolean(displayName.trim()) && Array.from(displayName.trim()).length <= 120;
  const passwordLong = new TextEncoder().encode(password).length > 1024;
  const validPassword = password.length >= passwordMinimum && !passwordLong;
  const workspace = publicWorkspaceName(branding) || appName;

  function toLogin() {
    dismissInvite();
    if (router.canGoBack()) router.back();
    else router.replace("/login");
  }

  async function submit() {
    if (
      !api ||
      !token ||
      !accepted ||
      !validName ||
      !validPassword ||
      pending ||
      handleTaken ||
      !validHandle
    )
      return;
    setPending(true);
    setFailure("");
    setHandleTaken(false);
    try {
      const tokens = await api.acceptInvitation(token, {
        display_name: displayName.trim(),
        handle: username,
        password,
        timezone: getCalendars()[0]?.timeZone ?? "UTC",
      });
      // If the write fails, SafetyGate requests acceptance again before mounting the messenger.
      await api
        .acceptSafety({ terms_version: termsVersion, ai_allowed: false })
        .catch(() => undefined);
      await authenticated(tokens);
    } catch (cause) {
      if (
        cause instanceof APIError &&
        (cause.code === "handle_taken" ||
          (cause.code === "validation_failed" &&
            cause.message === "handle is already in use"))
      )
        setHandleTaken(true);
      else if (
        cause instanceof APIError &&
        (cause.status === 404 || cause.status === 410)
      )
        setInvalid(true);
      else setFailure(messageOf(cause));
    } finally {
      setPending(false);
    }
  }

  if (invalid)
    return (
      <AuthScreen title={t("joinTitle")} markName={workspace}>
        <Notice
          title={t("invitationInvalidTitle")}
          hint={t("invitationInvalidText")}
        />
        <Button label={t("goToLogin")} onPress={toLogin} />
      </AuthScreen>
    );

  const ready = validName && validHandle && !handleTaken && validPassword;
  return (
    <AuthScreen title={t("joinTitle")} lead={workspace} markName={workspace}>
      <TextField
        label={t("displayName")}
        value={displayName}
        onChangeText={setDisplayName}
        onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
        error={
          (displayName || touched.name) && !validName
            ? t("joinDisplayNameInvalid")
            : undefined
        }
        autoComplete="name"
        textContentType="name"
        autoFocus
        editable={!pending}
      />
      <TextField
        label={t("handle")}
        value={handle}
        onBlur={() => setTouched((prev) => ({ ...prev, handle: true }))}
        onChangeText={(value) => {
          setHandle(value);
          setHandleTaken(false);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        editable={!pending}
        error={
          handleTaken
            ? t("joinHandleTaken")
            : (touched.handle || handle.length > 0) && !validHandle
              ? t("inviteHandleInvalid")
              : undefined
        }
        hint={t("inviteHandleHint")}
      />
      <TextField
        label={t("password")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        editable={!pending}
        onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
        error={
          passwordLong
            ? t("joinPasswordTooLong")
            : (password || touched.password) && !validPassword
              ? t("passwordMinimumHint", { minimum: passwordMinimum })
              : undefined
        }
        hint={t("passwordMinimumHint", { minimum: passwordMinimum })}
      />
      <LegalLinks />
      <SwitchRow
        label={t("safetyAgree")}
        value={accepted}
        disabled={pending}
        onChange={setAccepted}
        testID="invite-terms"
      />
      {failure ? <Notice title={failure} /> : null}
      <Button
        label={t("accept")}
        pending={pending}
        disabled={!ready || !accepted}
        onPress={() => void submit()}
      />
      <Button variant="ghost" label={t("goToLogin")} onPress={toLogin} />
    </AuthScreen>
  );
}
