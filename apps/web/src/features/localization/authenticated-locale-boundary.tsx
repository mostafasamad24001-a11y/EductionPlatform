import { useLayoutEffect, useState } from "react";
import { resolveInstitutionLocale } from "@education-template/shared";
import i18n from "./i18n";
import { isSupportedLocale } from "./locale-domain";
import { setLocale, syncDocumentLocale } from "./locale-runtime";
import { useTranslation } from "react-i18next";
import type { ApplicationUser } from "@/features/auth/useMeBootstrap";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";

const STORAGE_KEY = "education-template:locale";

interface AuthenticatedLocaleBoundaryProps {
  applicationUser: ApplicationUser;
  children: React.ReactNode;
}

/**
 * AuthenticatedLocaleBoundary — reconciles the canonical server locale
 * after /me resolves and BEFORE any downstream authenticated UI renders.
 *
 * Uses useLayoutEffect to apply locale changes after React commit but
 * before browser paint. No wrong-language frame is painted.
 *
 * Phase 3 (Prompt 8): the locale to paint is no longer just the member's
 * preference — it is the preference constrained by the institution's
 * `supportedLocales`/`defaultLanguage`, resolved by the SAME helper the
 * settings provider uses so the two can never disagree. While the tenant's
 * settings are still in flight the boundary holds the loading shell rather
 * than painting a language the institution may not support.
 *
 * The device mirror always stores the MEMBER'S OWN preference, never the
 * tenant-coerced locale: an institution that only offers English must not
 * erase an Arabic preference that the next institution will honour.
 *
 * While reconciliation is pending, renders the existing loading shell.
 */
export function AuthenticatedLocaleBoundary({
  applicationUser,
  children,
}: AuthenticatedLocaleBoundaryProps): React.JSX.Element {
  const { t } = useTranslation("common");
  const { settings, isPending: settingsPending } = useInstitutionSettings();
  const desiredLocale = resolveInstitutionLocale(
    applicationUser.preferredLanguage,
    settings.supportedLocales,
    settings.defaultLocale,
  );
  const storedPreference = isSupportedLocale(applicationUser.preferredLanguage)
    ? applicationUser.preferredLanguage
    : null;
  const [isReconciled, setIsReconciled] = useState(
    () => i18n.language === desiredLocale,
  );

  useLayoutEffect(() => {
    const persistPreference = (): void => {
      if (!storedPreference) return;
      try {
        localStorage.setItem(STORAGE_KEY, storedPreference);
      } catch {
        // silently degrade
      }
    };

    // Already matching — verify html attributes and mirror, mark ready
    if (i18n.language === desiredLocale) {
      syncDocumentLocale(desiredLocale);
      persistPreference();
      setIsReconciled(true);
      return;
    }

    // Mismatch — reconcile before paint
    let cancelled = false;
    setIsReconciled(false);

    setLocale(desiredLocale).then(() => {
      if (cancelled) return;
      persistPreference();
      setIsReconciled(true);
    });

    return () => {
      cancelled = true;
    };
  }, [desiredLocale, storedPreference]);

  // While not reconciled (or the tenant's language rules are not yet known),
  // render the existing loading shell
  if (!isReconciled || settingsPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-gray-600">{t("loading")}</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
