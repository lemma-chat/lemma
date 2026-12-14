import { useState, type FormEvent } from "react";
import { Clock3 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { APIError, type AcceptInvitationRequest } from "@comamessenger/core";
import { Button, Field, InlineError, PasswordField } from "../ui";
import { messageOf } from "../errors";
import { productName } from "../lib/branding";
import { formValue, handlePattern } from "../lib/forms";
import { Logo } from "../shell/Logo";
import { AuthLayout } from "./AuthLayout";
import { passwordMinimum, type AuthProps } from "./types";

export function InviteScreen({
  api,
  error,
  onError,
  onAuthenticated,
  token,
  workspaceName,
}: AuthProps & { token: string; workspaceName: string }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);
  const [invalid, setInvalid] = useState(!token);
  const [fieldErrors, setFieldErrors] = useState<{
    display_name?: string;
    handle?: string;
    password?: string;
  }>({});

  function clearError(field: keyof typeof fieldErrors) {
    if (fieldErrors[field])
      setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
    if (error) onError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onError("");
    const data = new FormData(event.currentTarget);
    const input: AcceptInvitationRequest = {
      display_name: formValue(data, "display_name"),
      handle: formValue(data, "handle").replace(/^@/, "").toLowerCase(),
      password: String(data.get("password") ?? ""),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    };
    const errors: typeof fieldErrors = {};
    if (!input.display_name || Array.from(input.display_name).length > 120)
      errors.display_name = t("joinDisplayNameInvalid");
    if (!handlePattern.test(input.handle))
      errors.handle = t("joinHandleInvalid");
    if (input.password.length < passwordMinimum)
      errors.password = t("passwordMinimumHint", { minimum: passwordMinimum });
    else if (new TextEncoder().encode(input.password).length > 1024)
      errors.password = t("joinPasswordTooLong");
    setFieldErrors(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      event.currentTarget
        .querySelector<HTMLInputElement>(`[name="${first}"]`)
        ?.focus();
      return;
    }
    setPending(true);
    try {
      await onAuthenticated(await api.acceptInvitation(token, input));
    } catch (cause) {
      if (
        cause instanceof APIError &&
        (cause.status === 404 ||
          cause.status === 410 ||
          cause.code === "invitation_invalid")
      )
        setInvalid(true);
      // Older versions of Core report a duplicate handle as a validation error (422).
      else if (
        cause instanceof APIError &&
        (cause.code === "handle_taken" ||
          (cause.code === "validation_failed" &&
            cause.message === "handle is already in use"))
      )
        setFieldErrors({ handle: t("joinHandleTaken") });
      else onError(messageOf(cause));
    } finally {
      setPending(false);
    }
  }

  if (invalid)
    return (
      <AuthLayout
        title={t("joinTitle")}
        header={
          <>
            <Logo size="lg" className="auth-card__logo" />
            <h1 id="auth-title" className="auth-card__title">
              {t("joinTitle")}
            </h1>
            <div className="auth-result">
              <span className="auth-result__icon">
                <Clock3 aria-hidden="true" />
              </span>
              <strong>{t("invitationInvalidTitle")}</strong>
              <p>{t("invitationInvalidText")}</p>
            </div>
          </>
        }
      >
        <div className="auth-form__actions">
          <Button
            variant="primary"
            size="md"
            block
            onClick={() => window.location.assign("/")}
          >
            {t("goToLogin")}
          </Button>
        </div>
      </AuthLayout>
    );

  return (
    <AuthLayout title={t("joinTitle")} lead={workspaceName || productName}>
      <form
        className="auth-form"
        noValidate
        onSubmit={submit}
        aria-busy={pending}
      >
        <Field
          label={t("displayName")}
          name="display_name"
          autoComplete="name"
          autoFocus
          disabled={pending}
          error={fieldErrors.display_name}
          onChange={() => clearError("display_name")}
        />
        <Field
          label={t("handle")}
          name="handle"
          prefix="@"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          disabled={pending}
          onChange={() => clearError("handle")}
          error={fieldErrors.handle}
          hint={t("joinHandleHint")}
        />
        <PasswordField
          label={t("password")}
          name="password"
          autoComplete="new-password"
          minLength={passwordMinimum}
          disabled={pending}
          error={fieldErrors.password}
          onChange={() => clearError("password")}
          hint={t("passwordMinimumHint", { minimum: passwordMinimum })}
          showLabel={t("showPassword")}
          hideLabel={t("hidePassword")}
        />
        {error && <InlineError title={error} />}
        <div className="auth-form__actions">
          <Button
            type="submit"
            variant="primary"
            size="md"
            block
            pending={pending}
          >
            {t("accept")}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
