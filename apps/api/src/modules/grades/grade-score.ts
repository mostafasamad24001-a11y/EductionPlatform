import type { ManagerGradeEntry, ManagerGradeItem } from "@education-template/shared";
import { GradeValueInvalidError } from "./grade-errors.js";

type ManagerEntryRow = Record<string, unknown> & {
  id: string;
  grade_item_id: string;
  offering_enrollment_id: string;
  points: string | null;
  source_attempt_id: string | null;
  feedback: string | null;
  updated_at: Date;
};

type ManagerItemRow = Record<string, unknown> & {
  id: string;
  name: string;
  source_type: "manual" | "assessment";
  source_assessment_id: string | null;
  max_points: string;
  status: "draft" | "released" | "archived";
  created_at: Date;
  updated_at: Date;
};

const MAX_HUNDREDTHS = 9999999999n; // 99,999,999.99

/**
 * Canonical numeric(10,2) grade-value handling.
 *
 * Every grade value crosses the service boundary as a NUMBER (wire), is stored
 * as a fixed two-decimal string (DB), and is aggregated with BigInt hundredths
 * — never accumulated as JS Numbers (avoids floating-point drift).
 */

/** Expand exponential notation into a plain decimal string, or null if invalid. */
export function expandExponent(input: string): string | null {
  let str = input.trim();
  let negative = false;
  if (str.startsWith("-")) { negative = true; str = str.slice(1); }
  const eIndex = str.search(/[eE]/);
  let exponent = 0;
  if (eIndex >= 0) {
    const mantissa = str.slice(0, eIndex);
    const expPart = str.slice(eIndex + 1);
    if (!mantissa || !/^[+-]?\d+$/.test(expPart)) return null;
    exponent = Number(expPart);
    if (!Number.isInteger(exponent)) return null;
    str = mantissa;
  }
  const dot = str.indexOf(".");
  let intPart = str;
  let fracPart = "";
  if (dot >= 0) {
    intPart = str.slice(0, dot);
    fracPart = str.slice(dot + 1);
  }
  if (!/^\d+$/.test(intPart) || !/^\d*$/.test(fracPart)) return null;
  const digits = intPart + fracPart;
  const pointPos = intPart.length + exponent;
  let result: string;
  if (pointPos <= 0) {
    result = `0.${"0".repeat(-pointPos)}${digits}`;
  } else if (pointPos >= digits.length) {
    result = `${digits}${"0".repeat(pointPos - digits.length)}`;
  } else {
    result = `${digits.slice(0, pointPos)}.${digits.slice(pointPos)}`;
  }
  return negative ? `-${result}` : result;
}

/** Parse a fixed two-decimal DB numeric string into BigInt hundredths. */
export function parseHundredths(dbValue: string): bigint {
  const normalized = (dbValue ?? "").trim();
  const sign = normalized.startsWith("-") ? -1n : 1n;
  const abs = normalized.startsWith("-") ? normalized.slice(1) : normalized;
  const [intPart = "", fracPart = ""] = abs.split(".");
  if (!/^\d+$/.test(intPart) || fracPart.length > 2) {
    throw new GradeValueInvalidError();
  }
  return sign * (BigInt(intPart) * 100n + BigInt(fracPart.padEnd(2, "0")));
}

/** Format BigInt hundredths back into a fixed two-decimal string. */
export function formatHundredths(hundredths: bigint): string {
  const negative = hundredths < 0n;
  const abs = negative ? -hundredths : hundredths;
  const intPart = abs / 100n;
  const fracPart = abs % 100n;
  return `${negative ? "-" : ""}${intPart.toString()}.${fracPart.toString().padStart(2, "0")}`;
}

/**
 * Canonical ingestion chain for a wire NUMBER → fixed two-decimal DB string.
 * Accepts 0.1 / 1.23 / 99999999.99; rejects 1.234, Infinity, NaN.
 */
export function toDbGradeString(input: number, opts: { min: number; max: number }): string {
  if (typeof input !== "number" || !Number.isFinite(input)) {
    throw new GradeValueInvalidError();
  }
  const expanded = expandExponent(input.toString());
  if (!expanded) throw new GradeValueInvalidError();
  const [intPart = "", fracPart = ""] = expanded.split(".");
  if (!/^\d+$/.test(intPart) || fracPart.length > 2) {
    throw new GradeValueInvalidError();
  }
  let hundredths: bigint;
  try {
    hundredths = BigInt(intPart) * 100n + BigInt(fracPart.padEnd(2, "0"));
  } catch {
    throw new GradeValueInvalidError();
  }
  const minHundredths = Math.round(opts.min * 100);
  const maxHundredths = Math.round(opts.max * 100);
  if (hundredths < BigInt(minHundredths) || hundredths > BigInt(maxHundredths)) {
    throw new GradeValueInvalidError();
  }
  return formatHundredths(hundredths);
}

export interface MinMax100 {
  min: bigint;
  max: bigint;
}

/** Convert a nullable DB points string into a min/max hundredths pair. */
export function hundredthsOf(dbValue: string | null): MinMax100 | null {
  if (dbValue === null || dbValue === undefined) return null;
  const h = parseHundredths(dbValue);
  return { min: 0n, max: h };
}

/** Convert a nullable DB numeric string into a wire NUMBER. */
export function dbGradeToNumber(dbValue: string | null): number | null {
  if (dbValue === null || dbValue === undefined) return null;
  return Number(parseHundredths(dbValue)) / 100;
}

export interface WiredOverall {
  earnedPoints: number;
  maxPoints: number;
  percentage: number;
}

/**
 * Overall for a student offering.
 *
 * Per-item eligible points = (max_points, points) pair for RELEASED items with
 * a PERSISTED entry that has a NON-NULL points. Archived items never contribute.
 * Percentage = (earnedHundredths*10000 + maxHundredths/2) / maxHundredths (bips),
 * wired as Number(bips)/100. Returns null when no eligible denominator exists.
 */
export function computeOverall(
  entries: ReadonlyArray<{ max_points: string | null; points: string | null }>,
): WiredOverall | null {
  let earned = 0n;
  let denominator = 0n;
  for (const entry of entries) {
    if (entry.max_points === null || entry.max_points === undefined) continue;
    if (entry.points === null || entry.points === undefined) continue;
    const maxH = parseHundredths(entry.max_points);
    const earnedH = parseHundredths(entry.points);
    earned += earnedH;
    denominator += maxH;
  }
  if (denominator <= 0n) return null;
  const bips = (earned * 10000n + denominator / 2n) / denominator;
  return {
    earnedPoints: Number(earned) / 100,
    maxPoints: Number(denominator) / 100,
    percentage: Number(bips) / 100,
  };
}

export { MAX_HUNDREDTHS };

/** Wire-mapper for a manager grade entry row (sparse, never a map). */
export function mapGradeEntryWire(row: ManagerEntryRow): ManagerGradeEntry {
  return {
    gradeEntryId: row.id,
    gradeItemId: row.grade_item_id,
    offeringEnrollmentId: row.offering_enrollment_id,
    points: dbGradeToNumber(row.points),
    sourceAttemptId: row.source_attempt_id ?? null,
    feedback: row.feedback ?? null,
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

/** Wire-mapper for a manager grade item row. */
export function mapGradeItemWire(
  row: ManagerItemRow,
  sourceAssessmentTitle: string | null,
): ManagerGradeItem {
  return {
    gradeItemId: row.id,
    name: row.name,
    sourceType: row.source_type,
    status: row.status,
    maxPoints: Number(dbGradeToNumber(row.max_points)),
    sourceAssessment:
      row.source_type === "assessment" && row.source_assessment_id
        ? { id: row.source_assessment_id, title: sourceAssessmentTitle ?? "" }
        : null,
    createdAt: toIsoTimestamp(row.created_at),
    updatedAt: toIsoTimestamp(row.updated_at),
  };
}

/**
 * Normalize a raw DB timestamp (Date or ISO string) to a wire ISO string.
 * Raw `db.execute` rows may carry timestamps as strings, so we never
 * assume a Date instance.
 */
export function toIsoTimestamp(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/** Rounded 0..100 percentage from DB hundredths pair (bips math). */
export function percentageOf(points: string | null, maxPoints: string): number | null {
  if (points === null) return null;
  const p = parseHundredths(points);
  const m = parseHundredths(maxPoints);
  if (m <= 0n) return null;
  const bips = (p * 10000n + m / 2n) / m;
  const value = Number(bips) / 100;
  return value > 100 ? 100 : value;
}

/** Equality in DB hundredths precision (fixed-2 strings). */
export function sameGradeValue(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return parseHundredths(a) === parseHundredths(b);
}

// ── Released student summary (canonical single-source-of-truth) ──────────────

export interface GradeStudentSummary {
  gradeItems: Array<{
    gradeItemId: string;
    gradeItemName: string;
    maxPoints: string;
    points: string | null;
    percentage: number | null;
    feedback: string | null;
  }>;
  overall: WiredOverall | null;
}

/**
 * Canonical released-item summary for a single student in an offering.
 * Owns: released-item filtering, entry matching, null semantics,
 * per-item percentage (via percentageOf), overall (via computeOverall).
 * Used by both Grades (roster) and Reports (grade report).
 */
export function computeReleasedStudentSummary(
  items: ReadonlyArray<{ id: string; name: string; status: string; max_points: string }>,
  entries: ReadonlyArray<{
    grade_item_id: string;
    offering_enrollment_id: string;
    points: string | null;
    feedback?: string | null;
  }>,
  offeringEnrollmentId: string,
): GradeStudentSummary {
  const ownEntries = entries.filter((e) => e.offering_enrollment_id === offeringEnrollmentId);
  const byEntry = new Map(ownEntries.map((e) => [e.grade_item_id, e]));
  const releasedItems = items.filter((i) => i.status === "released");

  const gradeItems = releasedItems.map((item) => {
    const entry = byEntry.get(item.id);
    const points = entry?.points ?? null;
    const feedback = entry?.feedback ?? null;
    return {
      gradeItemId: item.id,
      gradeItemName: item.name,
      maxPoints: item.max_points,
      points,
      percentage: percentageOf(points, item.max_points),
      feedback,
    };
  });

  const pairs = releasedItems.map((item) => ({
    max_points: item.max_points,
    points: byEntry.get(item.id)?.points ?? null,
  }));

  return { gradeItems, overall: computeOverall(pairs) };
}