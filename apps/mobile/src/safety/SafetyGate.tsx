import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ActivityIndicator } from "react-native";
import { useTranslation } from "react-i18next";
import { APIError } from "@comamessenger/core";
import { cacheStorage } from "@/lib/database";
import { displayServer } from "@/lib/server";
import { messageOf } from "@/lib/errors";
import { useSession, useSignedIn } from "@/session/SessionProvider";
import { AuthScreen } from "@/ui/AuthScreen";
import { Button } from "@/ui/Button";
import { Notice } from "@/ui/Notice";
import { Text } from "@/ui/Text";
import { LegalLinks } from "./LegalLinks";
import {
  safetyKey,
  startupSafety,
  termsVersion,
  type SafetyState as State,
} from "./startup";

export { termsVersion };
type Value = {
  state: State;
  refresh(): Promise<void>;
  allowAI(next: boolean): Promise<void>;
};
const SafetyContext = createContext<Value | null>(null);
export function useSafety() {
  const value = useContext(SafetyContext);
  if (!value) throw Error("Missing SafetyGate");
  return value;
}

// Mount the messenger (including outbox delivery) only after accepting the rules.
export function SafetyGate({ children }: { children: ReactNode }) {
  const { api, user } = useSignedIn();
  const { signOut, phase } = useSession();
  const offlineStart = phase.kind === "signed-in" && phase.offlineStart;
  const { t } = useTranslation();
  const [state, setState] = useState<State | null>(null);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  const key = safetyKey(api.apiURL, user.id);
  function apply(next: State) {
    setState(next);
    void cacheStorage.set(key, next).catch(() => undefined);
  }
  async function refresh() {
    apply(await api.safety());
  }
  useEffect(() => {
    let active = true;
    setFailure("");
    void startupSafety(api, !!offlineStart && attempt === 0, () =>
      cacheStorage.get<State>(key),
    )
      .then(({ source, state }) => {
        if (!active) return;
        if (!state)
          setFailure(t("offlineText", { server: displayServer(api.apiURL) }));
        else if (source === "cache") setState(state);
        else apply(state);
      })
      .catch((cause) => {
        if (!active) return;
        setFailure(
          cause instanceof APIError && cause.status === 404
            ? t("safetyUpgrade")
            : messageOf(cause),
        );
      });
    return () => {
      active = false;
    };
  }, [api, key, attempt, offlineStart]);
  async function allowAI(next: boolean) {
    await api.acceptSafety({ terms_version: termsVersion, ai_allowed: next });
    if (state) apply({ ...state, accepted: true, ai_allowed: next });
  }
  async function accept() {
    setBusy(true);
    setFailure("");
    try {
      await allowAI(false);
    } catch (e) {
      setFailure(messageOf(e));
    } finally {
      setBusy(false);
    }
  }
  if (state?.accepted)
    return (
      <SafetyContext.Provider value={{ state, refresh, allowAI }}>
        {children}
      </SafetyContext.Provider>
    );
  return (
    <AuthScreen
      title={t("safetyTerms")}
      markName={user.organization_name}
      lead={t("safetyWelcome")}
    >
      <Text size={15}>{t("safetyIntro")}</Text>
      <LegalLinks />
      {!state && !failure ? <ActivityIndicator /> : null}
      {failure ? (
        <Notice
          title={failure}
          actionLabel={!state ? t("retry") : undefined}
          onAction={() => retry((i) => i + 1)}
        />
      ) : null}
      {state ? (
        <Button
          label={t("safetyAccept")}
          testID="accept-terms"
          pending={busy}
          onPress={() => void accept()}
        />
      ) : null}
      <Button
        label={t("signOut")}
        variant="ghost"
        disabled={busy}
        onPress={() => void signOut()}
      />
    </AuthScreen>
  );
}
