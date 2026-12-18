import type { InstitutionLocale } from "@education-template/shared";
import { getCurrentLocale } from "./locale-runtime";

/**
 * Locale-aware number formatting. Values are displayed as supplied; this
 * helper does not convert units or change the value's meaning.
 */
export function formatNumber(
  value: number | null | undefined,
  locale: InstitutionLocale = getCurrentLocale(),
  options: Intl.NumberFormatOptions = {},
): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat(locale, options).format(value);
}

/**
 * Percentages in this application are stored in percentage points:
 * 82.5 renders as 82.5%, never as 8,250%.
 */
export function formatPercentage(
  value: number | null | undefined,
  locale: InstitutionLocale = getCurrentLocale(),
  options: Intl.NumberFormatOptions = { maximumFractionDigits: 2 },
): string {
  if (value === null || value === undefined) return "—";
  return `${formatNumber(value, locale, options)}%`;
}

export function formatDate(
  value: Date | number | null | undefined,
  locale: InstitutionLocale = getCurrentLocale(),
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
): string {
  if (value === null || value === undefined) return "—";
  return new Intl.DateTimeFormat(locale, options).format(value);
}

export function formatDateTime(
  value: Date | number | null | undefined,
  locale: InstitutionLocale = getCurrentLocale(),
  options: Intl.DateTimeFormatOptions = {
    dateStyle: "medium",
    timeStyle: "short",
  },
): string {
  if (value === null || value === undefined) return "—";
  return new Intl.DateTimeFormat(locale, options).format(value);
}

/**
 * Formats a stored civil date without converting it through a viewer timezone.
 */
export function formatCivilDate(
  value: string | null | undefined,
  locale: InstitutionLocale = getCurrentLocale(),
): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return value;
  }
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Formats a stored civil date with its weekday without applying a viewer timezone.
 */
export function formatCivilDateWithWeekday(
  value: string | null | undefined,
  locale: InstitutionLocale = getCurrentLocale(),
): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return value;
  }
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Formats a stored civil time using locale digits without applying a timezone.
 */
export function formatCivilTime(
  value: string | null | undefined,
  locale: InstitutionLocale = getCurrentLocale(),
): string {
  if (!value) return "—";
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? "0");
  if (hour > 23 || minute > 59 || second > 59) return value;
  const time = new Date(Date.UTC(2000, 0, 1, hour, minute, second));
  return new Intl.DateTimeFormat(locale, {
    timeStyle: "short",
    timeZone: "UTC",
  }).format(time);
}

export function formatRelativeTime(
  value: number,
  unit: Intl.RelativeTimeFormatUnit,
  locale: InstitutionLocale = getCurrentLocale(),
  options: Intl.RelativeTimeFormatOptions = { numeric: "auto" },
): string {
  return new Intl.RelativeTimeFormat(locale, options).format(value, unit);
}

export function formatFileSize(
  bytes: number | null | undefined,
  locale: InstitutionLocale = getCurrentLocale(),
  options: Pick<Intl.NumberFormatOptions, "maximumFractionDigits" | "unitDisplay"> = {
    maximumFractionDigits: 1,
    unitDisplay: "short",
  },
): string {
  if (bytes === null || bytes === undefined) return "—";
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: "byte",
    ...options,
  }).format(bytes);
}
