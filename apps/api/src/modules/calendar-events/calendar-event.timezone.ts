import {
  CalendarEventLocalTimeInvalidError,
  CalendarEventLocalTimeAmbiguousError,
  CalendarEventRangeTooLargeError,
  CalendarEventTemporalInvalidError,
} from "../../lib/errors/app-errors.js";
import { CALENDAR_EVENT_MAX_RANGE_DAYS } from "@education-template/shared";

/**
 * Institution-local wall time <-> canonical UTC instant conversion for
 * calendar events (Phase 4 Prompt 4).
 *
 * Implemented with `Intl.DateTimeFormat` only — no Moment, no second
 * calendar/timezone library. The institution IANA timezone is
 * authoritative; the browser timezone is never consulted here.
 *
 * Two DST edge cases are rejected deterministically rather than silently
 * shifted:
 * - spring-forward gaps -> CalendarEventLocalTimeInvalidError
 * - fall-back overlaps  -> CalendarEventLocalTimeAmbiguousError
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

interface CivilParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });
    } catch {
      throw new CalendarEventTemporalInvalidError(
        "Institution timezone is not a valid IANA timezone",
      );
    }
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall-clock parts of `instantMs` as observed in `timeZone`. */
function civilPartsOf(instantMs: number, timeZone: string): CivilParts {
  const parts = formatterFor(timeZone).formatToParts(new Date(instantMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((p) => p.type === type);
    return part ? Number(part.value) : 0;
  };
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
  };
}

/**
 * UTC offset (ms) of `timeZone` at instant `instantMs`.
 * Positive east of Greenwich (Date#getTimezoneOffset() negated).
 */
function offsetAt(instantMs: number, timeZone: string): number {
  const p = civilPartsOf(instantMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0);
  return asUtc - instantMs;
}

/** Parse YYYY-MM-DD into finite civil parts, or null when malformed. */
function parseCivilDateParts(civilDate: string): CivilParts | null {
  // Number(undefined) is NaN, so Integer.isFinite covers missing segments.
  const [y, mo, d] = civilDate.split("-").map(Number) as [number, number, number];
  if (!Number.isInteger(y) || !Number.isInteger(mo) || !Number.isInteger(d)) {
    return null;
  }
  return { year: y, month: mo, day: d, hour: 0, minute: 0 };
}

function sameCivil(a: CivilParts, b: CivilParts): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute
  );
}

/**
 * All UTC offsets (ms) under which `requested` wall clock exists in
 * `timeZone`. Sampling instants around the wall-clock-as-UTC guess
 * (midnight-adjacent and ±1 day) captures every adjacent offset across a
 * transition.
 */
function candidateOffsets(
  requested: CivilParts,
  timeZone: string,
): number[] {
  const wallAsUtc = Date.UTC(
    requested.year,
    requested.month - 1,
    requested.day,
    requested.hour,
    requested.minute,
    0,
  );
  const samples = [
    wallAsUtc - DAY_MS,
    wallAsUtc - HOUR_MS,
    wallAsUtc,
    wallAsUtc + HOUR_MS,
    wallAsUtc + DAY_MS,
  ];
  const offsets = new Set<number>();
  for (const sample of samples) {
    offsets.add(offsetAt(sample, timeZone));
  }

  // Keep only offsets whose round-trip reproduces the requested wall clock.
  const valid: number[] = [];
  for (const offset of offsets) {
    const instant = wallAsUtc - offset;
    if (sameCivil(civilPartsOf(instant, timeZone), requested)) {
      valid.push(instant);
    }
  }
  return valid;
}

/**
 * Convert institution-local wall time to the canonical UTC instant.
 *
 * `civilDate` is YYYY-MM-DD and `civilTime` is HH:MM (24-hour), both in the
 * institution timezone. Throws instead of guessing when the wall time does
 * not exist (DST gap) or maps to two instants (DST overlap).
 */
export function civilToInstant(
  civilDate: string,
  civilTime: string,
  timeZone: string,
): Date {
  formatterFor(timeZone);

  const civil = parseCivilDateParts(civilDate);
  const [h, mi] = civilTime.split(":").map(Number) as [number, number];
  if (!civil || !Number.isInteger(h) || !Number.isInteger(mi)) {
    throw new CalendarEventTemporalInvalidError(
      "Malformed institution-local date or time",
    );
  }

  const matches = candidateOffsets(
    { ...civil, hour: h, minute: mi },
    timeZone,
  );

  if (matches.length === 0) {
    throw new CalendarEventLocalTimeInvalidError();
  }
  if (matches.length > 1) {
    throw new CalendarEventLocalTimeAmbiguousError();
  }
  return new Date(matches[0]!);
}

/**
 * Earliest canonical instant of the institution-local day `civilDate`,
 * used to resolve half-open list ranges [from, to) into instants.
 *
 * Midnight does not exist on DST spring-forward days in zones that
 * transition at 00:00. In that case the first instant of the local day is
 * returned (deterministic, never a silently shifted calendar day).
 */
export function startOfDayInstant(civilDate: string, timeZone: string): Date {
  formatterFor(timeZone);

  const parts = parseCivilDateParts(civilDate);
  if (!parts) {
    throw new CalendarEventTemporalInvalidError(
      "Malformed institution-local date",
    );
  }
  const { year: y, month: mo, day: d } = parts;

  // Try exact midnight; fall back to the first existing minute of the day.
  for (let minute = 0; minute <= 120; minute += 1) {
    const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
    try {
      const instant = civilToInstant(civilDate, time, timeZone);
      const observed = civilPartsOf(instant.getTime(), timeZone);
      if (observed.year === y && observed.month === mo && observed.day === d) {
        return instant;
      }
    } catch {
      // Gap minute — keep probing forward within the bound.
    }
  }

  throw new CalendarEventTemporalInvalidError(
    "Unable to resolve institution-local day boundary",
  );
}

/** Institution-local civil date (YYYY-MM-DD) of a canonical instant. */
export function instantToCivilDate(instant: Date, timeZone: string): string {
  const p = civilPartsOf(instant.getTime(), timeZone);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${String(p.year).padStart(4, "0")}-${pad(p.month)}-${pad(p.day)}`;
}

/** Guard against a timed event whose instants are not strictly ordered. */
export function assertTimedOrdering(startsAt: Date, endsAt: Date): void {
  if (startsAt.getTime() >= endsAt.getTime()) {
    throw new CalendarEventTemporalInvalidError(
      "Timed event must end after it starts",
    );
  }
}

/**
 * Defense-in-depth clamp behind the Zod list contract: [from, to) must be
 * positive and within the shared bounded window (366 days).
 */
export function assertRangeWithinBounds(from: string, to: string): void {
  const fromParts = parseCivilDateParts(from);
  const toParts = parseCivilDateParts(to);
  if (!fromParts || !toParts) {
    throw new CalendarEventTemporalInvalidError("Malformed date range");
  }
  const diffDays = Math.round(
    (Date.UTC(toParts.year, toParts.month - 1, toParts.day) -
      Date.UTC(fromParts.year, fromParts.month - 1, fromParts.day)) /
      DAY_MS,
  );
  if (diffDays <= 0) {
    throw new CalendarEventTemporalInvalidError(
      "Date range must be positive (from before to)",
    );
  }
  if (diffDays > CALENDAR_EVENT_MAX_RANGE_DAYS) {
    throw new CalendarEventRangeTooLargeError();
  }
}
