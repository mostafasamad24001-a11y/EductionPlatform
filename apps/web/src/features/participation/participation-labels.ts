import type { SubjectOfferingResponse } from "@education-template/shared";

/**
 * Compose a rich human-readable cohort label.
 * Format: "Cohort Name — Year — Program / Level"
 * Nullable fragments are omitted.
 */
export function composeCohortLabel(
  cohort: { name: string; academicYearId: string; academicProgramId?: string | null; academicLevelId?: string | null },
  yearMap: Map<string, string>,
  programMap: Map<string, string>,
  levelMap: Map<string, string>,
): string {
  const parts = [cohort.name];
  const year = yearMap.get(cohort.academicYearId);
  if (year) parts.push(year);
  const program = cohort.academicProgramId ? programMap.get(cohort.academicProgramId) : undefined;
  const level = cohort.academicLevelId ? levelMap.get(cohort.academicLevelId) : undefined;
  if (program && level) parts.push(`${program} / ${level}`);
  else if (program) parts.push(program);
  else if (level) parts.push(level);
  return parts.join(" — ");
}

/**
 * Compose a human-readable offering label.
 * Format: "Subject — Term — Cohort Name — Year"
 */
export function composeOfferingLabel(
  offering: SubjectOfferingResponse,
  subjectMap: Map<string, string>,
  termMap: Map<string, string>,
  cohortMap: Map<string, string>,
): string {
  const subject = subjectMap.get(offering.subjectId) ?? "Unknown subject";
  const term = termMap.get(offering.academicTermId) ?? "Unknown term";
  const cohort = cohortMap.get(offering.academicCohortId) ?? "Unknown cohort";
  return `${subject} — ${term} — ${cohort}`;
}

/**
 * Safe label lookup with neutral fallback.
 * Never returns a UUID.
 */
export function safeLabel(map: Map<string, string>, id: string | null | undefined, fallback = "—"): string {
  if (!id) return fallback;
  return map.get(id) ?? fallback;
}
