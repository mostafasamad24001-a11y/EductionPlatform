import { useEffect, useState, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "@/lib/auth-adapter";
import { LanguageSwitcher } from "@/features/localization/language-switcher";
import { parseActivationToken } from "./activation-token";
import { useActivateAccount } from "./useActivateAccount";
import { getActivationErrorInfo } from "./activation-errors";
import type authResources from "../localization/resources/en/auth.json";

type AuthCopyKey = keyof typeof authResources;

/**
 * Activation page state machine.
 *
 * States:
 * - "capturing": reading URL fragment, parsing token
 * - "ready": token parsed, ready to submit
 * - "submitting": activation request in progress
 * - "success": activation completed, redirecting
 * - "error": terminal error state
 * - "no_token": no token found in URL fragment
 */
type ActivationState =
  | "capturing"
  | "ready"
  | "submitting"
  | "success"
  | "error"
  | "no_token";

/**
 * ActivationPage — handles end-user account activation via invitation token.
 *
 * Flow:
 * 1. Read token from URL fragment (#token=...)
 * 2. Immediately remove fragment from visible URL
 * 3. POST /api/v1/account/activate with token
 * 4. On success: invalidate /me queries, allow normal app flow
 *
 * Requires: valid Supabase session (AuthGuard boundary)
 * Does NOT require: successful /me bootstrap
 * Does NOT require: institution selection (pre-tenant)
 */
export function ActivationPage(): React.JSX.Element {
  const { t } = useTranslation("auth");
  const { t: tc } = useTranslation("common");
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState<ActivationState>("capturing");
  const [errorInfo, setErrorInfo] = useState<{
    titleKey: AuthCopyKey;
    messageKey: AuthCopyKey;
  } | null>(null);
  const [capturedToken, setCapturedToken] = useState<string | null>(null);

  const activateMutation = useActivateAccount();

  // Capture token from URL fragment on mount
  useEffect(() => {
    const hash = window.location.hash;
    const result = parseActivationToken(hash);

    // Immediately clean up URL fragment
    if (hash) {
      const cleanUrl = window.location.pathname + window.location.search;
      window.history.replaceState({}, "", cleanUrl);
    }

    if (result.valid) {
      setCapturedToken(result.token);
      setState("ready");
    } else {
      setState("no_token");
    }
  }, []);

  // Handle activation submission
  const handleActivate = useCallback(async () => {
    if (!capturedToken) return;

    setState("submitting");

    try {
      await activateMutation.mutateAsync({ token: capturedToken });
      setState("success");
      // Navigate to / after brief success display
      setTimeout(() => {
        navigate("/", { replace: true });
      }, 1500);
    } catch (error) {
      const code = (error as { code?: string }).code;
      setErrorInfo(getActivationErrorInfo(code));
      setState("error");
    }
  }, [capturedToken, activateMutation, navigate]);

  // Redirect unauthenticated users
  if (!isAuthenticated) {
    return (
      <div className="state-page" role="status" aria-live="polite">
        <div className="state-panel">
          <p className="text-sm text-gray-600">{t("activation.redirecting")}</p>
        </div>
      </div>
    );
  }

  // No token found
  if (state === "no_token") {
    return (
      <div className="auth-page">
        <section className="auth-card text-center">
          <div className="mb-4 flex justify-end">
            <LanguageSwitcher publicMode />
          </div>
          <p className="auth-eyebrow">{tc("appTitle")}</p>
          <h1 className="auth-title">
            {t("activation.title")}
          </h1>
          <p className="auth-subtitle">
            {t("activation.noToken")}
          </p>
          <button
            onClick={() => void navigate("/")}
            className="auth-submit px-5"
          >
            {t("activation.goToApp")}
          </button>
        </section>
      </div>
    );
  }

  // Success state
  if (state === "success") {
    return (
      <div className="auth-page">
        <section className="auth-card text-center">
          <div className="mx-auto h-12 w-12 rounded-full bg-green-100 flex items-center justify-center">
            <svg
              className="h-6 w-6 text-green-600"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M4.5 12.75l6 6 9-13.5"
              />
            </svg>
          </div>
          <div className="mb-4 flex justify-end">
            <LanguageSwitcher publicMode />
          </div>
          <p className="auth-eyebrow">{tc("appTitle")}</p>
          <h1 className="auth-title">
            {t("activation.successTitle")}
          </h1>
          <p className="auth-subtitle">
            {t("activation.successMessage")}
          </p>
        </section>
      </div>
    );
  }

  // Error state
  if (state === "error" && errorInfo) {
    return (
      <div className="auth-page">
        <section className="auth-card text-center">
          <div className="mx-auto h-12 w-12 rounded-full bg-red-100 flex items-center justify-center">
            <svg
              className="h-6 w-6 text-red-600"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </div>
          <div className="mb-4 flex justify-end">
            <LanguageSwitcher publicMode />
          </div>
          <p className="auth-eyebrow">{tc("appTitle")}</p>
          <h1 className="auth-title">
            {t(errorInfo.titleKey)}
          </h1>
          <p className="auth-subtitle">{t(errorInfo.messageKey)}</p>
          <button
            onClick={() => void navigate("/")}
            className="auth-submit px-5"
          >
            {t("activation.goToApp")}
          </button>
        </section>
      </div>
    );
  }

  // Ready or submitting state
  return (
    <div className="auth-page">
      <section className="auth-card text-center">
        <div className="mb-4 flex justify-end">
          <LanguageSwitcher publicMode />
        </div>
        <p className="auth-eyebrow">{tc("appTitle")}</p>
        <h1 className="auth-title">
          {t("activation.title")}
        </h1>
        <p className="auth-subtitle">
          {t("activation.description")}
        </p>
        <button
          onClick={() => void handleActivate()}
          disabled={state === "submitting"}
          className="auth-submit px-6 disabled:cursor-not-allowed"
          aria-label={t("activation.ariaAction")}
        >
          {state === "submitting" ? (
            <span className="flex items-center gap-2">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              {t("activation.submitting")}
            </span>
          ) : (
            t("activation.action")
          )}
        </button>
      </section>
    </div>
  );
}
