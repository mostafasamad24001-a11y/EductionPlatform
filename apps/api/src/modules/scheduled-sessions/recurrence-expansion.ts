import type { CanonicalRecurrenceDefinition } from "./recurrence-canonical.js";

interface Civil { year: number; month: number; day: number }

function parseCivil(value: string): Civil {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) throw new Error("Invalid civil date");
  return { year, month, day };
}

// Proleptic Gregorian conversion based on era/400-year cycles; no Date/UTC use.
function toOrdinal({ year, month, day }: Civil): number {
  let y = year;
  y -= month <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = month + (month > 2 ? -3 : 9);
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
}

function fromOrdinal(value: number): Civil {
  const era = Math.floor(value / 146097);
  const doe = value - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  let year = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  year += month <= 2 ? 1 : 0;
  return { year, month, day };
}

function formatCivil(value: Civil): string {
  return `${String(value.year).padStart(4, "0")}-${String(value.month).padStart(2, "0")}-${String(value.day).padStart(2, "0")}`;
}

function isoWeekday(ordinal: number): number {
  // 0000-03-01 was Wednesday (ISO 3).
  return ((ordinal + 2) % 7 + 7) % 7 + 1;
}

export class RecurrenceLimitError extends Error {}

export function expandRecurrence(definition: CanonicalRecurrenceDefinition): string[] {
  const start = toOrdinal(parseCivil(definition.startsOn));
  const hardEnd = start + 365;
  const requestedEnd = definition.termination.type === "endsOn"
    ? toOrdinal(parseCivil(definition.termination.endsOn))
    : hardEnd;
  if (requestedEnd < start || requestedEnd > hardEnd) throw new RecurrenceLimitError();

  const selected = new Set(definition.weekdays);
  const anchorMonday = start - (isoWeekday(start) - 1);
  const dates: string[] = [];
  for (let day = start; day <= requestedEnd; day += 1) {
    const week = Math.floor((day - anchorMonday) / 7);
    if (week % definition.intervalWeeks !== 0 || !selected.has(isoWeekday(day))) continue;
    dates.push(formatCivil(fromOrdinal(day)));
    if (dates.length > 64) throw new RecurrenceLimitError();
    if (definition.termination.type === "occurrenceCount" && dates.length === definition.termination.occurrenceCount) break;
  }
  if (dates.length === 0) throw new RecurrenceLimitError();
  if (definition.termination.type === "occurrenceCount" && dates.length !== definition.termination.occurrenceCount) {
    throw new RecurrenceLimitError();
  }
  return dates;
}
