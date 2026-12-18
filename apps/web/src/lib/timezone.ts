const partsFormatter = (timeZone: string, offset = false) => new Intl.DateTimeFormat("en-US", {
  timeZone, calendar: "gregory", numberingSystem: "latn", hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  ...(offset ? { timeZoneName: "longOffset" as const } : {}),
});
function parseLocal(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error("Invalid local date/time");
  const [year, month, day] = date.split("-").map(Number); const [hour, minute] = time.split(":").map(Number);
  const naive = Date.UTC(year!, month! - 1, day!, hour!, minute!);
  const check = new Date(naive);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day ||
    hour! > 23 || minute! > 59) throw new Error("Invalid local date/time");
  return { year: year!, month: month!, day: day!, hour: hour!, minute: minute!, naive };
}
function offsetMinutes(label: string): number {
  if (label === "GMT" || label === "UTC") return 0;
  const match = /(?:GMT|UTC)([+-])(\d{2}):?(\d{2})/.exec(label);
  if (!match) throw new Error("Timezone offset could not be resolved");
  const value = Number(match[2]) * 60 + Number(match[3]); return match[1] === "-" ? -value : value;
}
function wallParts(value: Date, zone: string) {
  const map = Object.fromEntries(partsFormatter(zone).formatToParts(value).map((part) => [part.type, part.value]));
  return [Number(map.year), Number(map.month), Number(map.day), Number(map.hour), Number(map.minute)];
}
export function resolveInstitutionLocalDateTime(localDate: string, localTime: string, institutionTimezone: string): string {
  const wanted = parseLocal(localDate, localTime); const formatter = partsFormatter(institutionTimezone, true);
  const offsets = new Set<number>();
  for (let delta = -48 * 60; delta <= 48 * 60; delta += 30) {
    const map = Object.fromEntries(formatter.formatToParts(new Date(wanted.naive + delta * 60_000))
      .map((part) => [part.type, part.value])); offsets.add(offsetMinutes(map.timeZoneName!));
  }
  const candidates = [...offsets].map((offset) => new Date(wanted.naive - offset * 60_000)).filter((candidate) => {
    const actual = wallParts(candidate, institutionTimezone);
    return actual[0] === wanted.year && actual[1] === wanted.month && actual[2] === wanted.day &&
      actual[3] === wanted.hour && actual[4] === wanted.minute;
  });
  if (candidates.length === 0) throw new Error("This local time does not exist in the institution timezone");
  if (candidates.length > 1) throw new Error("This local time is ambiguous in the institution timezone");
  return candidates[0]!.toISOString();
}
export function formatInstitutionDateTime(iso: string | null, timezone: string): string {
  return iso ? new Intl.DateTimeFormat(undefined, { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "—";
}

/**
 * Canonical institution-plane DATE formatting (Phase 3, Prompt 8).
 *
 * Feature code must not call `new Date(x).toLocaleDateString()` directly: the
 * browser zone is the wrong "day" for institution data (a session at 23:30 in
 * Asia/Baghdad is tomorrow in America/Los_Angeles). Passing only `timeZone`
 * keeps the locale's default component selection, so the rendered shape is
 * byte-identical to the call it replaces — only the zone changes.
 *
 * An unusable zone degrades to the browser zone instead of throwing, because
 * a formatting helper must never blank a page.
 */
export function formatInstitutionDate(
  value: string | number | Date | null | undefined,
  timeZone: string,
): string {
  const date = toDateOrNull(value);
  if (!date) return "";
  try {
    return date.toLocaleDateString(undefined, { timeZone });
  } catch {
    return date.toLocaleDateString();
  }
}

/** Canonical institution-plane DATE+TIME formatting — see `formatInstitutionDate`. */
export function formatInstitutionStamp(
  value: string | number | Date | null | undefined,
  timeZone: string,
): string {
  const date = toDateOrNull(value);
  if (!date) return "";
  try {
    return date.toLocaleString(undefined, { timeZone });
  } catch {
    return date.toLocaleString();
  }
}

function toDateOrNull(
  value: string | number | Date | null | undefined,
): Date | null {
  if (value === null || value === undefined || value === "") return null;
  return value instanceof Date ? value : new Date(value);
}

/** Institution-zone civil `YYYY-MM-DD` for "now". Falls back to browser-local. */
export function todayCivilInTimeZone(timeZone: string): string {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const part = (type: string): string =>
      parts.find((p) => p.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  } catch {
    const pad = (v: number): string => String(v).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }
}
export function localInputParts(iso: string | null, timezone: string) {
  if (!iso) return { date: "", time: "" }; const p = wallParts(new Date(iso), timezone);
  const pad = (v: number) => String(v).padStart(2, "0");
  return { date: `${p[0]}-${pad(p[1]!)}-${pad(p[2]!)}`, time: `${pad(p[3]!)}:${pad(p[4]!)}` };
}
