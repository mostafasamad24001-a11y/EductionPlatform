import type { QueryKey } from "@tanstack/react-query";

/**
 * Academic query key factory.
 *
 * Canonical key structure:
 * ["academics", institutionId, resource, ...scope]
 *
 * Rules:
 * - EVERY institution-scoped key includes institutionId (tenant dimension).
 * - List keys and detail keys are distinct scopes ("detail" segment + id).
 * - Filtered list keys include a "filtered" segment so they never collide
 *   with unfiltered list keys.
 * - Future mutations (Build 2.2B) can invalidate by prefix, e.g.
 *   academicKeys.years(inst) invalidates years list AND year details.
 */
export const academicKeys = {
  all: ["academics"] as const,
  institution: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
  ],
  rolloverHistory: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "rollover-history",
  ],

  // Years
  years: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "years",
  ],
  year: (institutionId: string, yearId: string): QueryKey => [
    "academics",
    institutionId,
    "years",
    "detail",
    yearId,
  ],

  // Terms
  terms: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "terms",
  ],
  termsByYear: (institutionId: string, academicYearId: string): QueryKey => [
    "academics",
    institutionId,
    "terms",
    "filtered",
    academicYearId,
  ],
  term: (institutionId: string, termId: string): QueryKey => [
    "academics",
    institutionId,
    "terms",
    "detail",
    termId,
  ],

  // Programs
  programs: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "programs",
  ],
  program: (institutionId: string, programId: string): QueryKey => [
    "academics",
    institutionId,
    "programs",
    "detail",
    programId,
  ],

  // Levels
  levels: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "levels",
  ],
  levelsByProgram: (
    institutionId: string,
    academicProgramId: string,
  ): QueryKey => [
    "academics",
    institutionId,
    "levels",
    "filtered",
    academicProgramId,
  ],
  level: (institutionId: string, levelId: string): QueryKey => [
    "academics",
    institutionId,
    "levels",
    "detail",
    levelId,
  ],

  // Cohorts
  cohorts: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "cohorts",
  ],
  cohort: (institutionId: string, cohortId: string): QueryKey => [
    "academics",
    institutionId,
    "cohorts",
    "detail",
    cohortId,
  ],

  // Subjects
  subjects: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "subjects",
  ],
  subject: (institutionId: string, subjectId: string): QueryKey => [
    "academics",
    institutionId,
    "subjects",
    "detail",
    subjectId,
  ],

  // Subject offerings
  offerings: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "offerings",
  ],
  offering: (institutionId: string, offeringId: string): QueryKey => [
    "academics",
    institutionId,
    "offerings",
    "detail",
    offeringId,
  ],

  // Current academic context (lifecycle-based, not user-selected)
  currentYear: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "years",
    "current",
  ],
  currentTerm: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "terms",
    "current",
  ],

  // Viewed academic context (user-selected filters, separate from current)
  viewedYear: (institutionId: string): QueryKey => [
    "academics",
    institutionId,
    "years",
    "viewed",
  ],
  viewedTerms: (institutionId: string, viewedYearId?: string): QueryKey => [
    "academics",
    institutionId,
    "terms",
    "viewed",
    viewedYearId ?? "all",
  ],
};
