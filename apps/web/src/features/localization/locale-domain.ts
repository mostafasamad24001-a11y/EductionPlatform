import {
  DEFAULT_INSTITUTION_LOCALE,
  institutionLocaleSchema,
  type InstitutionDirection,
  type InstitutionLocale,
} from "@education-template/shared";

export type Locale = InstitutionLocale;

/** Keep the UI locale set anchored to the shared API/database contract. */
export const SUPPORTED_LOCALES = institutionLocaleSchema.options;

export function isSupportedLocale(value: unknown): value is Locale {
  return institutionLocaleSchema.safeParse(value).success;
}

export function resolveSupportedLocale(value: unknown): Locale {
  return isSupportedLocale(value) ? value : DEFAULT_INSTITUTION_LOCALE;
}

/** The only runtime mapping from a supported locale to document direction. */
export function getLocaleDirection(locale: Locale): InstitutionDirection {
  return locale === "ar" ? "rtl" : "ltr";
}
