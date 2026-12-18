import { useTranslation } from "react-i18next";
import { useCallback } from "react";
import { getLocaleDirection } from "./locale-domain";
import { getCurrentLocale, setLocale } from "./locale-runtime";

export function useLocalization() {
  useTranslation();

  const locale = getCurrentLocale();
  const direction = getLocaleDirection(locale);

  const toggleLocale = useCallback(() => {
    const next = locale === "en" ? "ar" : "en";
    setLocale(next);
  }, [locale, setLocale]);

  return {
    locale,
    direction,
    setLocale,
    toggleLocale,
    isArabic: locale === "ar",
  };
}
