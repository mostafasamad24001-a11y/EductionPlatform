/**
 * Pure civil-date helpers for the Timetable feature.
 *
 * IMPORTANT (timezone safety):
 * - These helpers operate on CIVIL dates (YYYY-MM-DD) only.
 * - They NEVER use `new Date("YYYY-MM-DD")` (which parses as UTC and can
 *   shift a displayed date) and NEVER use `toISOString()`/`getTimezoneOffset`
 *   to derive timetable dates.
 * - When the built-in Date is needed for arithmetic, it is constructed from
 *   numeric year/month/day locally (`new Date(year, month - 1, day)`), which
 *   cannot shift a civil date across the browser timezone.
 *
 * Institution "today" boundary (Phase 3, Prompt 8):
 * `todayCivil(timeZone?)` resolves the civil date in the institution's
 * configured IANA timezone when one is supplied, and falls back to the
 * browser-local civil date when it is not. The timetable passes the tenant's
 * timezone, so two members of the same institution always agree on "today"
 * regardless of where they are.
 */

import { todayCivilInTimeZone } from "@/lib/timezone";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * True if the string is `YYYY-MM-DD` AND a real calendar date
 * (e.g. 2026-02-30 is invalid, 2028-02-29 is valid).
 */
export function isValidCivilDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  const daysInMonth = new Date(year, month, 0).getDate();
  return day >= 1 && day <= daysInMonth;
}

/**
 * Split a `YYYY-MM-DD` civil date into numeric parts, or null if invalid.
 * Never UTC-parses: returns the literal numeric components.
 */
export function parseCivilDateParts(
  value: string,
): { year: number; month: number; day: number } | null {
  if (!isValidCivilDate(value)) return null;
  const match = ISO_DATE_RE.exec(value);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/**
 * Format numeric year/month/day as a zero-padded `YYYY-MM-DD` string.
 */
export function formatCivilDate(
  year: number,
  month: number,
  day: number,
): string {
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Add `n` civil days to a valid `YYYY-MM-DD` civil date.
 * Uses local-numeric Date construction so it never shifts across the
 * browser timezone. Returns the resulting `YYYY-MM-DD`.
 */
export function addDays(value: string, n: number): string {
  const parts = parseCivilDateParts(value);
  if (!parts) {
    throw new Error(`addDays: invalid civil date "${value}"`);
  }
  const date = new Date(parts.year, parts.month - 1, parts.day);
  const shifted = new Date(date.getTime() + n * MS_PER_DAY);
  return formatCivilDate(
    shifted.getFullYear(),
    shifted.getMonth() + 1,
    shifted.getDate(),
  );
}

/**
 * Home-grown day-of-week calculation for the WEEKDATES_OF_THE_YEAR reference.
 * Deterministic and independent of the browser timezone: builds a local
 * numeric Date and reads its local weekday (0 = Sunday .. 6 = Saturday).
 */
function localDayOfWeek(value: string): number {
  const parts = parseCivilDateParts(value);
  if (!parts) {
    throw new Error(`localDayOfWeek: invalid civil date "${value}"`);
  }
  return new Date(parts.year, parts.month - 1, parts.day).getDay();
}

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/**
 * `YYYY-MM-DD`, `'short'` => "Mon", `'long'` => "Monday".
 * Explicit English locale �?" localization-friendly, deterministic for the
 * given civil date regardless of the browser timezone.
 */
export function weekdayLabel(
  value: string,
  length: "short" | "long" = "short",
): string {
  const dow = localDayOfWeek(value);
  const name = WEEKDAY_NAMES[dow] ?? "Unknown";
  return length === "short" ? name.slice(0, 3) : name;
}

/**
 * Browser-local civil "today" as `YYYY-MM-DD`.
 * Reads local getFullYear/getMonth/getDate �?" never UTC.
 *
 * Pass the institution's IANA timezone to get the INSTITUTION's civil "today"
 * instead (Phase 3, Prompt 8). The optional argument keeps every existing
 * browser-local call site working unchanged.
 */
export function todayCivil(timeZone?: string): string {
  if (timeZone) return todayCivilInTimeZone(timeZone);
  const now = new Date();
  return formatCivilDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * First day of the civil week CONTAINING `value`, honouring the institution's
 * configured week start (0 = Sunday … 6 = Saturday). Pure civil arithmetic on
 * numeric components, so it never shifts across the browser timezone.
 */
export function startOfWeek(value: string, weekStartDay: number): string {
  const target = ((Math.trunc(weekStartDay) % 7) + 7) % 7;
  const delta = (localDayOfWeek(value) - target + 7) % 7;
  return delta === 0 ? value : addDays(value, -delta);
}

/** Last day of the civil week containing `value` (start + 6). */
export function endOfWeek(value: string, weekStartDay: number): string {
  return addDays(startOfWeek(value, weekStartDay), 6);
}
