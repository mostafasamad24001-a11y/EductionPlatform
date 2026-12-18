import i18n from "./i18n";
import {
  DEFAULT_INSTITUTION_LOCALE,
  type InstitutionLocale,
} from "@education-template/shared";
import { getLocaleDirection, isSupportedLocale } from "./locale-domain";

let localeTransitionQueue: Promise<void> = Promise.resolve();

export function getCurrentLocale(): InstitutionLocale {
  const activeLocale = i18n.resolvedLanguage ?? i18n.language;
  return isSupportedLocale(activeLocale)
    ? activeLocale
    : DEFAULT_INSTITUTION_LOCALE;
}

export function syncDocumentLocale(locale: InstitutionLocale): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
  document.documentElement.dir = getLocaleDirection(locale);
}

/**
 * Apply one supported locale through the shared i18next instance and keep the
 * root document attributes synchronized. Persistence belongs to the caller:
 * authenticated changes must wait for the profile PATCH before writing the
 * local-storage bootstrap mirror.
 */
export function setLocale(locale: InstitutionLocale): Promise<void> {
  if (!isSupportedLocale(locale)) {
    return Promise.reject(
      new RangeError(`Unsupported application locale: ${String(locale)}`),
    );
  }

  const transition = localeTransitionQueue
    .catch(() => undefined)
    .then(async () => {
      // Serialize changes so callers observe deterministic, last-request-wins
      // behavior even when a profile save or tenant reconciliation overlaps.
      if (i18n.language !== locale) await i18n.changeLanguage(locale);
      syncDocumentLocale(locale);
    });

  localeTransitionQueue = transition;
  return transition;
}
