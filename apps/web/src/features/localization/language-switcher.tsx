import { useState, useCallback, useEffect, useRef } from "react";
import { meKeys } from "@/features/auth/me-keys";
import { useTranslation } from "react-i18next";
import { isSupportedLocale } from "./locale-domain";
import { useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";
import { useLocalization } from "./use-localization";

const STORAGE_KEY = "education-template:locale";

interface PatchPreferencesResponse {
  preferredLanguage: string;
}

export function LanguageSwitcher({
  publicMode = false,
}: {
  /** Public auth screens persist the locale mirror without calling /me. */
  publicMode?: boolean;
}): React.JSX.Element | null {
  return publicMode ? <PublicLanguageSwitcher /> : <InstitutionLanguageSwitcher />;
}

function useIsMountedRef(): React.RefObject<boolean> {
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  return mountedRef;
}

function getApplicationUserId(value: unknown): string | null {
  if (
    !value ||
    typeof value !== "object" ||
    !("user" in value) ||
    !value.user ||
    typeof value.user !== "object" ||
    !("id" in value.user) ||
    typeof value.user.id !== "string" ||
    value.user.id.length === 0
  ) {
    return null;
  }
  return value.user.id;
}

function InstitutionLanguageSwitcher(): React.JSX.Element | null {
  const { t } = useTranslation("common");
  const { isArabic, locale, setLocale } = useLocalization();
  const { settings } = useInstitutionSettings();
  const queryClient = useQueryClient();
  const [isSaving, setIsSaving] = useState(false);
  const mountedRef = useIsMountedRef();

  // The tenant decides which languages it offers: the toggle may only move to
  // a locale in `supportedLocales`. The member's stored preference is never
  // rewritten here — an unsupported preference simply cannot be selected in
  // this institution and is restored unchanged in one that supports it.
  const targetLocale = isArabic ? "en" : "ar";
  const canSwitch = settings.supportedLocales.includes(targetLocale);

  const handleToggle = useCallback(async () => {
    if (isSaving || !mountedRef.current) return;
    const requestUserId = getApplicationUserId(
      queryClient.getQueryData(meKeys.self),
    );
    if (!requestUserId) return;
    const stillOwnedByRequestingUser = () =>
      mountedRef.current &&
      getApplicationUserId(queryClient.getQueryData(meKeys.self)) ===
        requestUserId;

    const newLocale = targetLocale;
    const previousLocale = locale;

    let previousMirror: string | null = null;
    try {
      previousMirror = localStorage.getItem(STORAGE_KEY);
    } catch {
      // localStorage unavailable
    }

    setIsSaving(true);

    try {
      // Switch the runtime locale and root direction through one shared path.
      await setLocale(newLocale);
      if (!stillOwnedByRequestingUser()) return;

      // 6. Send PATCH
      const response = await apiClient<PatchPreferencesResponse>(
        "/me/preferences",
        {
          method: "PATCH",
          body: { preferredLanguage: newLocale },
        },
      );
      if (!stillOwnedByRequestingUser()) return;

      // 8. ON SUCCESS
      // Accept returned preferredLanguage as canonical
      if (!isSupportedLocale(response.preferredLanguage)) {
        throw new Error("The server returned an unsupported preferred language.");
      }
      const canonical = response.preferredLanguage;
      if (canonical !== newLocale) await setLocale(canonical);
      if (!stillOwnedByRequestingUser()) return;

      // Synchronously update the canonical meKeys identity cache
      queryClient.setQueryData(meKeys.self, (old: unknown) => {
        if (
          old &&
          typeof old === "object" &&
          "user" in old &&
          typeof (old as Record<string, unknown>).user === "object" &&
          (old as { user: Record<string, unknown> }).user !== null
        ) {
          return {
            ...old,
            user: {
              ...(old as { user: Record<string, unknown> }).user,
              preferredLanguage: canonical,
            },
          };
        }
        return old;
      });

      // Only NOW write canonical locale to localStorage
      try {
        localStorage.setItem(STORAGE_KEY, canonical);
      } catch {
        // silently degrade
      }

      // Keep the canonical runtime locale selected above.
    } catch {
      // 9. ON FAILURE
      // Restore previous runtime locale
      if (!stillOwnedByRequestingUser()) return;
      await setLocale(previousLocale);
      if (!stillOwnedByRequestingUser()) return;

      // Do NOT write failed new locale to localStorage — preserve previous mirror
      try {
        if (previousMirror !== null) {
          localStorage.setItem(STORAGE_KEY, previousMirror);
        } else {
          localStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        // silently degrade
      }
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  }, [targetLocale, locale, isSaving, queryClient, setLocale, mountedRef]);

  if (!canSwitch) {
    // The institution offers no other language than the one in use — there is
    // nothing to switch to, so the control is not rendered at all rather than
    // left as a permanently disabled button.
    return null;
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={isSaving}
      className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
      aria-label={t("switchLanguage")}
    >
      {isArabic ? t("english") : t("arabic")}
    </button>
  );
}

function PublicLanguageSwitcher(): React.JSX.Element {
  const { t } = useTranslation("common");
  const { isArabic, setLocale } = useLocalization();
  const [isSaving, setIsSaving] = useState(false);
  const mountedRef = useIsMountedRef();

  const handleToggle = useCallback(async () => {
    if (isSaving) return;

    setIsSaving(true);
    try {
      const newLocale = isArabic ? "en" : "ar";
      await setLocale(newLocale);
      if (!mountedRef.current) return;
      try {
        localStorage.setItem(STORAGE_KEY, newLocale);
      } catch {
        // Runtime locale remains available even when storage is blocked.
      }
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  }, [isArabic, isSaving, setLocale, mountedRef]);

  return (
    <button
      type="button"
      onClick={() => void handleToggle()}
      disabled={isSaving}
      className="w-auto rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
      aria-label={t("switchLanguage")}
    >
      {isArabic ? t("english") : t("arabic")}
    </button>
  );
}
