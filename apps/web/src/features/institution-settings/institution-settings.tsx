import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  institutionEffectiveSettingsDefaults,
  institutionEffectiveSettingsResponseSchema,
  resolveInstitutionLocale,
  type InstitutionEffectiveSettings,
  type InstitutionLocale,
} from "@education-template/shared";
import {
  setLocale,
  syncDocumentLocale,
} from "@/features/localization/locale-runtime";
import { tenantApiClient } from "@/lib/tenant-request";
import {
  formatInstitutionDate,
  formatInstitutionStamp,
} from "@/lib/timezone";
import { useAuth } from "@/lib/auth-adapter";
import { useInstitution } from "@/features/institutions/InstitutionProvider";
import { institutionConfigKeys } from "@/features/institution-config/institution-config-keys";
import { QUERY_POLICIES } from "@/lib/query-client";

/**
 * Effective institution settings — the ONE place the authenticated app reads
 * the tenant's operational configuration (Phase 3, Prompt 8).
 *
 * Design:
 * - a single query, mounted once by `InstitutionSettingsProvider` above the
 *   locale boundary, so every consumer shares one cache entry per tenant and
 *   no feature fires its own copy;
 * - a context with canonical FALLBACK values as its default, so a component
 *   rendered outside the provider (isolated unit tests, platform pages) keeps
 *   working and gets the same values a freshly provisioned tenant would;
 * - the response is parsed through the shared wire schema before use: an
 *   unparsable or partial payload can never half-configure the UI;
 * - the settings are never persisted locally — they are server state, kept
 *   in memory only, and re-read after a settings write invalidates the key.
 */
export interface EffectiveInstitutionSettings {
  institutionId: string | null;
  timezone: string;
  defaultLocale: InstitutionLocale;
  supportedLocales: InstitutionLocale[];
  weekStartDay: number;
  defaultAcademicYearId: string | null;
  supportEmail: string | null;
  supportUrl: string | null;
}

/**
 * What the app renders with until (or unless) the tenant's settings resolve.
 * Identical to the database column defaults, so "not loaded" and
 * "not configured" are the same state.
 */
export const FALLBACK_INSTITUTION_SETTINGS: EffectiveInstitutionSettings =
  Object.freeze({
    institutionId: null,
    timezone: institutionEffectiveSettingsDefaults.timezone,
    defaultLocale: institutionEffectiveSettingsDefaults.defaultLocale,
    supportedLocales: [...institutionEffectiveSettingsDefaults.supportedLocales],
    weekStartDay: institutionEffectiveSettingsDefaults.weekStartDay,
    defaultAcademicYearId: null,
    supportEmail: null,
    supportUrl: null,
  });

interface InstitutionSettingsContextValue {
  settings: EffectiveInstitutionSettings;
  /** True only while the ACTIVE tenant's settings are still in flight. */
  isPending: boolean;
}

const InstitutionSettingsContext = createContext<InstitutionSettingsContextValue>(
  {
    settings: FALLBACK_INSTITUTION_SETTINGS,
    isPending: false,
  },
);

export function InstitutionSettingsProvider({
  preferredLanguage,
  children,
}: {
  /** The member's canonical locale, from the resolved /me bootstrap. */
  preferredLanguage: string | null;
  children: React.ReactNode;
}): React.JSX.Element {
  const { isAuthenticated } = useAuth();
  const { selectedInstitutionId, isReady } = useInstitution();
  const { i18n } = useTranslation();

  const enabled = isAuthenticated && isReady && Boolean(selectedInstitutionId);

  const query = useQuery<InstitutionEffectiveSettings>({
    queryKey: selectedInstitutionId
      ? institutionConfigKeys.effective(selectedInstitutionId)
      : institutionConfigKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<InstitutionEffectiveSettings>(
        "/institution-config/effective",
        selectedInstitutionId as string,
        { signal },
      ),
    enabled,
    // Settings are non-critical: a failure degrades to the canonical defaults
    // and still renders, so a retry loop would only delay the shell.
    retry: false,
    staleTime: QUERY_POLICIES.staticReference.staleTime,
  });

  const settings = useMemo<EffectiveInstitutionSettings>(() => {
    const parsed = query.data
      ? institutionEffectiveSettingsResponseSchema.safeParse(query.data)
      : null;
    if (!parsed?.success) return FALLBACK_INSTITUTION_SETTINGS;
    return parsed.data;
  }, [query.data]);

  const isPending = enabled && query.isPending;

  const effectiveLocale = resolveInstitutionLocale(
    preferredLanguage,
    settings.supportedLocales,
    settings.defaultLocale,
  );
  const language = i18n.language;

  /**
   * Enforce the tenant's language constraint WITHOUT touching the device
   * locale mirror: the mirror is the bootstrap copy of the member's own
   * preference (PLATFORM-LOCALIZATION-PLAN §7) and overwriting it here would
   * destroy the preference the moment a tenant does not support it.
   *
   * This provider is an ancestor of AuthenticatedLocaleBoundary, so this
   * layout effect runs after the boundary's in the same commit — the
   * constraint always wins the paint. Re-running on `language` re-asserts it
   * if the boundary later switches back to an unsupported preference.
   */
  useLayoutEffect(() => {
    if (language === effectiveLocale) {
      syncDocumentLocale(effectiveLocale);
      return;
    }
    let cancelled = false;
    void setLocale(effectiveLocale).then(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveLocale, language, i18n]);

  const value = useMemo(
    () => ({ settings, isPending }),
    [settings, isPending],
  );

  return (
    <InstitutionSettingsContext.Provider value={value}>
      {children}
    </InstitutionSettingsContext.Provider>
  );
}

/**
 * Read the active tenant's effective settings. Safe anywhere: outside the
 * provider it returns the canonical fallback values rather than throwing.
 */
export function useInstitutionSettings(): InstitutionSettingsContextValue {
  return useContext(InstitutionSettingsContext);
}

/**
 * Date/time formatters pre-bound to the institution's timezone (Phase 3,
 * Prompt 8).
 *
 * Every tenant-plane surface that used to call `new Date(x).toLocaleDateString()`
 * / `.toLocaleString()` — which renders in the MEMBER'S device zone — goes
 * through this hook instead, so "which day was this?" is answered in the
 * tenant's zone, not the browser's. Returns stable identities that only change
 * when the zone changes.
 */
export function useInstitutionDateFormatters(): {
  formatDate: (value: string | number | Date | null | undefined) => string;
  formatStamp: (value: string | number | Date | null | undefined) => string;
} {
  const { settings } = useInstitutionSettings();
  const timeZone = settings.timezone;
  return useMemo(
    () => ({
      formatDate: (value: string | number | Date | null | undefined): string =>
        formatInstitutionDate(value, timeZone),
      formatStamp: (value: string | number | Date | null | undefined): string =>
        formatInstitutionStamp(value, timeZone),
    }),
    [timeZone],
  );
}
