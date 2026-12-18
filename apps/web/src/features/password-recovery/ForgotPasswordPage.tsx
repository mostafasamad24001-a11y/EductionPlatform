import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/lib/supabase";
import { LanguageSwitcher } from "@/features/localization/language-switcher";
import { getRecoveryErrorInfo } from "./recovery-errors";
import { resolvePasswordResetRedirect } from "./password-reset-redirect";

type ForgotPasswordState = "form" | "submitting" | "success" | "error";

/**
 * ForgotPasswordPage — request a password reset email.
 *
 * Pre-tenant: no InstitutionProvider, no X-Institution-Id, no /me.
 * Uses Supabase Auth directly via supabase.auth.resetPasswordForEmail.
 *
 * Anti-enumeration: success response is generic regardless of whether
 * the email is registered.
 */
export function ForgotPasswordPage(): React.JSX.Element {
  const { t } = useTranslation("auth");
  const { t: tc } = useTranslation("common");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<ForgotPasswordState>("form");
  const [errorTitle, setErrorTitle] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setState("submitting");

    const redirectTo = resolvePasswordResetRedirect(
      import.meta.env.PROD,
      window.location.origin,
    );

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        ...(redirectTo ? { redirectTo } : {}),
      });

      if (error) {
        const errorInfo = getRecoveryErrorInfo("RECOVERY_REQUEST_FAILED");
        setErrorTitle(errorInfo.titleKey);
        setErrorMessage(t(errorInfo.messageKey));
        setState("error");
        return;
      }

      setState("success");
    } catch {
      const errorInfo = getRecoveryErrorInfo("RECOVERY_REQUEST_FAILED");
      setErrorTitle(errorInfo.titleKey);
      setErrorMessage(t(errorInfo.messageKey));
      setState("error");
    }
  }

  if (state === "success") {
    return (
      <div className="auth-page">
        <section className="auth-card text-center">
          <div className="mb-4 flex justify-end">
            <LanguageSwitcher publicMode />
          </div>
          <p className="auth-eyebrow">{tc("appTitle")}</p>
          <h1 className="auth-title">{t("forgot.checkEmailTitle")}</h1>
          <p className="auth-subtitle mt-4">
            {t("forgot.checkEmailMessage")}
          </p>
          <a
            href="/login"
            className="auth-link mt-6 inline-block"
          >
            {t("forgot.backToSignIn")}
          </a>
        </section>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <section className="auth-card">
        <div className="mb-4 flex justify-end">
          <LanguageSwitcher publicMode />
        </div>
        <p className="auth-eyebrow text-center">{tc("appTitle")}</p>
        <h1 className="auth-title text-center">
          {t("forgot.title")}
        </h1>
        <p className="auth-subtitle text-center">
          {t("forgot.description")}
        </p>

        <form onSubmit={handleSubmit} className="auth-form">
          <div>
            <label
              htmlFor="email"
              className="auth-label"
            >
              {t("email")}
            </label>
            <input
              id="email"
              type="email"
              dir="ltr"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={state === "submitting"}
              className="auth-input"
            />
          </div>

          {state === "error" && errorTitle && errorMessage && (
            <div
              role="alert"
              className="auth-notice auth-notice-error"
            >
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={state === "submitting"}
            className="auth-submit"
          >
            {state === "submitting"
              ? t("forgot.sending")
              : t("forgot.sendLink")}
          </button>
        </form>

        <div className="mt-4 text-center">
          <a
            href="/login"
            className="auth-link"
          >
            {t("forgot.backToSignIn")}
          </a>
        </div>
      </section>
    </div>
  );
}
