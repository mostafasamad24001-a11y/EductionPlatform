import { useState, useEffect, useCallback, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "@/lib/auth-adapter";
import { supabase } from "@/lib/supabase";
import { LanguageSwitcher } from "@/features/localization/language-switcher";
import { getRecoveryErrorInfo } from "./recovery-errors";

const RECOVERY_MARKER_KEY = "education-template:recovery-pending";

type RecoveryStatus =
  | "idle"
  | "updating"
  | "password-updated-cleaning-session"
  | "completed"
  | "cleanup-warning";

export function ResetPasswordPage(): React.JSX.Element {
  const { t } = useTranslation("auth");
  const { t: tc } = useTranslation("common");
  const navigate = useNavigate();
  const { session, isPasswordRecovery } = useAuth();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<RecoveryStatus>("idle");

  // URL cleanup: only after SDK confirms active recovery
  useEffect(() => {
    if (isPasswordRecovery) {
      const cleanUrl = "/reset-password";
      if (window.location.hash) {
        window.history.replaceState({}, "", cleanUrl);
      }
    }
  }, [isPasswordRecovery]);

  const performCleanup = useCallback(async (): Promise<boolean> => {
    try {
      await supabase.auth.signOut({ scope: "global" });
      return true;
    } catch {
      try {
        await supabase.auth.signOut({ scope: "local" });
        return true;
      } catch {
        return false;
      }
    }
  }, []);

  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);

    if (!newPassword) {
      setError(t(getRecoveryErrorInfo("PASSWORD_REQUIRED").messageKey));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(
        t(getRecoveryErrorInfo("PASSWORD_CONFIRMATION_MISMATCH").messageKey),
      );
      return;
    }

    // Pre-submit authority check
    if (!session || !isPasswordRecovery) {
      setError(t(getRecoveryErrorInfo("RECOVERY_LINK_INVALID").messageKey));
      return;
    }

    const hasMarker = sessionStorage.getItem(RECOVERY_MARKER_KEY) === "1";
    if (!hasMarker) {
      setError(t(getRecoveryErrorInfo("RECOVERY_LINK_INVALID").messageKey));
      return;
    }

    setStatus("updating");

    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      setStatus("idle");
      if (
        updateError.message.toLowerCase().includes("password") &&
        updateError.message.toLowerCase().includes("weak")
      ) {
        setError(t(getRecoveryErrorInfo("PASSWORD_TOO_WEAK").messageKey));
      } else {
        setError(t(getRecoveryErrorInfo("PASSWORD_UPDATE_FAILED").messageKey));
      }
      return;
    }

    // Password update succeeded — clear fields immediately
    setNewPassword("");
    setConfirmPassword("");
    setStatus("password-updated-cleaning-session");

    const cleanupSucceeded = await performCleanup();

    if (!cleanupSucceeded) {
      setStatus("cleanup-warning");
      return;
    }

    setStatus("completed");
    navigate("/login", {
      replace: true,
      state: { passwordUpdated: true },
    });
  }

  // Completed — navigating away
  if (status === "completed") {
    return (
      <div className="state-page" role="status" aria-live="polite">
        <div className="state-panel">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <div className="mb-4 flex justify-end">
            <LanguageSwitcher publicMode />
          </div>
          <p className="mt-4 text-sm text-gray-600">{t("reset.redirecting")}</p>
        </div>
      </div>
    );
  }

  // Cleanup warning — password updated but sign-out failed
  if (status === "cleanup-warning") {
    return (
      <div className="auth-page">
        <section className="auth-card text-center">
          <div className="mb-4 flex justify-end">
            <LanguageSwitcher publicMode />
          </div>
          <p className="auth-eyebrow">{tc("appTitle")}</p>
          <h1 className="auth-title">
            {t("reset.completeTitle")}
          </h1>
          <div
            role="alert"
            className="auth-notice auth-notice-warning mt-4"
          >
            {t(getRecoveryErrorInfo("RECOVERY_SIGNOUT_INCOMPLETE").messageKey)}
          </div>
          <a
            href="/login"
            className="auth-link mt-6 inline-block"
          >
            {t("reset.goToSignIn")}
          </a>
        </section>
      </div>
    );
  }

  // Invalid recovery context — no session or no recovery
  if (!session || !isPasswordRecovery) {
    return (
      <div className="auth-page">
        <section className="auth-card text-center">
          <div className="mb-4 flex justify-end">
            <LanguageSwitcher publicMode />
          </div>
          <p className="auth-eyebrow">{tc("appTitle")}</p>
          <h1 className="auth-title">
            {t("reset.invalidLinkTitle")}
          </h1>
          <p className="auth-subtitle mt-4">
            {t(getRecoveryErrorInfo("RECOVERY_LINK_INVALID").messageKey)}
          </p>
          <a
            href="/forgot-password"
            className="auth-link mt-6 inline-block"
          >
            {t("reset.requestNewLink")}
          </a>
        </section>
      </div>
    );
  }

  const isDisabled = status === "updating";

  return (
    <div className="auth-page">
      <section className="auth-card">
        <div className="mb-4 flex justify-end">
          <LanguageSwitcher publicMode />
        </div>
        <p className="auth-eyebrow text-center">{tc("appTitle")}</p>
        <h1 className="auth-title text-center">
          {t("reset.title")}
        </h1>
        <p className="auth-subtitle text-center">
          {t("reset.description")}
        </p>

        <form onSubmit={(e) => void handleSubmit(e)} className="auth-form">
          <div>
            <label
              htmlFor="new-password"
              className="auth-label"
            >
              {t("reset.newPassword")}
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={isDisabled}
              className="auth-input"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="auth-label"
            >
              {t("reset.confirmPassword")}
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isDisabled}
              className="auth-input"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="auth-notice auth-notice-error"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isDisabled}
            className="auth-submit"
          >
            {status === "updating" ? t("reset.updating") : t("reset.update")}
          </button>
        </form>
      </section>
    </div>
  );
}
