import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { LOCAL_PERSONAS } from "@education-template/shared";
import { useAuth } from "@/lib/auth-adapter";
import { userFacingErrorMessage } from "@/lib/user-facing-error";
import { isLocalAuthMode } from "@/lib/auth-mode";
import { LanguageSwitcher } from "@/features/localization/language-switcher";
import { CampusBrand } from "@/components/CampusBrand";

function AuthBrandLockup(): React.JSX.Element {
  const { t, i18n } = useTranslation("auth");

  return (
    <div className="auth-story-lockup">
      <CampusBrand
        variant="mark"
        inverse
        decorative
        className="auth-story-emblem"
      />
      <span className="auth-story-wordmark" dir={i18n.language.startsWith("ar") ? "rtl" : "ltr"}>{t("brandName")}</span>
      <span className="auth-story-caption" dir="ltr">{t("brandCaption")}</span>
    </div>
  );
}

/**
 * LoginPage — minimal login surface.
 *
 * Hosted auth (default): email/password form via Supabase Auth
 * (signInWithPassword). No user passwords are sent to Fastify.
 *
 * Local development auth (VITE_AUTH_MODE=local): persona picker — clicking a
 * published demo persona signs in through POST /api/v1/auth/local/login with
 * the shared dev password. There is no password field and no password
 * recovery (recovery is a hosted-provider feature).
 *
 * Requirements:
 * - accessible labels
 * - keyboard submit
 * - disabled state while submitting
 * - clear generic invalid-credentials message
 * - no password logging
 * - no token logging
 */
export function LoginPage(): React.JSX.Element {
  const { t } = useTranslation("auth");
  const { t: tc } = useTranslation("common");
  const { login } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordUpdated = Boolean(
    (location.state as Record<string, unknown> | null)?.passwordUpdated,
  );

  async function runLogin(loginEmail: string, loginPassword: string): Promise<void> {
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await login(loginEmail, loginPassword);
      if (result.error) {
        if (result.reason === "rateLimit") {
          setError(t("loginRateLimited"));
        } else if (result.reason === "network") {
          setError(t("loginNetworkError"));
        } else if (result.reason === "server") {
          setError(t("loginServerError"));
        } else {
          setError(t("invalidCredentials"));
        }
      }
    } catch (error) {
      setError(userFacingErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    await runLogin(email, password);
  }

  async function handlePersona(personaEmail: string): Promise<void> {
    await runLogin(personaEmail, "local-dev");
  }

  if (isLocalAuthMode) {
    return (
      <div className="auth-page">
        <div className="auth-layout">
        <div className="auth-story" aria-hidden="true">
          <AuthBrandLockup />
          <div className="auth-architecture"><img src="/campus-architecture.svg" alt="" /></div>
        </div>
        <section className="auth-card">
          <div className="mb-4 flex justify-end">
            <LanguageSwitcher publicMode />
          </div>
          <div className="auth-mobile-brand"><CampusBrand variant="mark" decorative className="app-brand-mark" /><span><strong>{tc("campusName")}</strong><small>{t("educationPlatform")}</small></span></div>
          <p className="auth-eyebrow">{t("educationPlatform")}</p>
          <h1 className="auth-title">
            {t("signIn")}
          </h1>
          <p className="auth-subtitle">{t("loginSubtitle")}</p>

          <div className="persona-grid">
            {LOCAL_PERSONAS.map((persona) => (
              <button
                key={persona.userId}
                type="button"
                onClick={() => void handlePersona(persona.email)}
                disabled={isSubmitting}
                className="persona-option text-sm focus-visible:outline"
              >
                <span className="persona-avatar" aria-hidden="true">
                  {persona.displayName.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toLocaleUpperCase()}
                </span>
                <span className="persona-copy">
                  <span className="persona-name">{persona.displayName}</span>
                  <span className="persona-email"><bdi dir="ltr">{persona.email}</bdi></span>
                </span>
                <span className="persona-role">{t(`role.${String(persona.role).toLowerCase()}` as "role.admin" | "role.teacher" | "role.student")}</span>
              </button>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="auth-notice auth-notice-error mt-4"
            >
              {error}
            </div>
          )}
        </section>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-layout">
      <div className="auth-story" aria-hidden="true">
        <AuthBrandLockup />
        <div className="auth-architecture"><img src="/campus-architecture.svg" alt="" /></div>
      </div>
      <section className="auth-card">
        <div className="mb-4 flex justify-end">
          <LanguageSwitcher publicMode />
        </div>
        <div className="auth-mobile-brand"><CampusBrand variant="mark" decorative className="app-brand-mark" /><span><strong>{tc("campusName")}</strong><small>{t("educationPlatform")}</small></span></div>
        <p className="auth-eyebrow">{t("educationPlatform")}</p>
        <h1 className="auth-title">
          {t("signIn")}
        </h1>
        <p className="auth-subtitle">{t("loginSubtitle")}</p>

        <form onSubmit={handleSubmit} className="auth-form">
          {passwordUpdated && (
            <div
              role="status"
              className="auth-notice auth-notice-success"
            >
              {t("passwordUpdated")}
            </div>
          )}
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
              disabled={isSubmitting}
              className="auth-input"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="auth-label"
            >
              {t("password")}
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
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
            disabled={isSubmitting}
            className="auth-submit"
          >
            {isSubmitting ? t("signingIn") : t("signIn")}
          </button>

          <div className="text-center">
            <a
              href="/forgot-password"
              className="auth-link"
            >
              {t("forgotPassword")}
            </a>
          </div>
        </form>
      </section>
      </div>
    </div>
  );
}
