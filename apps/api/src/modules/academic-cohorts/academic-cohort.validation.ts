import {
  academicCohortRepository,
  type AcademicCohortRecord,
  type DbExecutor,
} from "./academic-cohort.repository.js";
import { academicYearRepository } from "../academic-years/academic-year.repository.js";
import { academicProgramRepository } from "../academic-programs/academic-program.repository.js";
import { academicLevelRepository } from "../academic-levels/academic-level.repository.js";
import {
  AcademicCohortNotFoundError,
  AcademicYearNotFoundError,
  AcademicProgramNotFoundError,
  AcademicLevelNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";

/**
 * Cohort reference validation — parent existence, scope consistency,
 * hierarchy cycle checks, and archived-parent policy. Shared by
 * create and update. No persistence, no audit.
 */

/**
 * Validate parent scope consistency between child and parent cohort.
 * Child effective fields must match parent exactly. NULL == NULL matches.
 */
function validateParentScope(
  childYearId: string,
  childProgramId: string | null,
  childLevelId: string | null,
  parent: AcademicCohortRecord,
): void {
  if (childYearId !== parent.academicYearId) {
    throw new ConflictError(
      "Cohort academic year must match parent cohort year",
      "ACADEMIC_COHORT_PARENT_MISMATCH",
    );
  }

  if (childProgramId !== parent.academicProgramId) {
    throw new ConflictError(
      "Cohort program must match parent cohort program",
      "ACADEMIC_COHORT_PARENT_MISMATCH",
    );
  }

  if (childLevelId !== parent.academicLevelId) {
    throw new ConflictError(
      "Cohort level must match parent cohort level",
      "ACADEMIC_COHORT_PARENT_MISMATCH",
    );
  }
}

/**
 * Validate archived-parent policy for an active cohort.
 */
function validateActiveParentStatuses(
  yearStatus: string,
  programStatus: string | null | undefined,
  levelStatus: string | null | undefined,
  parentStatus: string | null | undefined,
  hasProgram: boolean,
  hasLevel: boolean,
  hasParent: boolean,
): void {
  if (yearStatus === "archived") {
    throw new ConflictError(
      "Active cohort cannot reference an archived academic year",
      "ACADEMIC_ARCHIVED_PARENT",
    );
  }

  if (hasProgram && programStatus === "archived") {
    throw new ConflictError(
      "Active cohort cannot reference an archived program",
      "ACADEMIC_ARCHIVED_PARENT",
    );
  }

  if (hasLevel && levelStatus === "archived") {
    throw new ConflictError(
      "Active cohort cannot reference an archived level",
      "ACADEMIC_ARCHIVED_PARENT",
    );
  }

  if (hasParent && parentStatus === "archived") {
    throw new ConflictError(
      "Active cohort cannot reference an archived parent cohort",
      "ACADEMIC_ARCHIVED_PARENT",
    );
  }
}

/**
 * Load and validate every parent reference for a cohort write, in
 * contract order: year existence -> program existence -> level
 * existence -> parent existence, scope match, hierarchy cycle ->
 * archived-parent policy against the effective status.
 *
 * When `currentCohortId` is supplied (update path), additionally runs
 * the self-parent check before scope validation and the
 * "ancestor chain would cycle back" check after cycle detection.
 */
export async function loadAndValidateCohortParents(
  tx: DbExecutor,
  ids: {
    yearId: string;
    programId: string | null | undefined;
    levelId: string | null | undefined;
    parentId: string | null | undefined;
  },
  institutionId: string,
  options: { status: string; currentCohortId?: string },
): Promise<void> {
  // Validate year exists
  const year = await academicYearRepository.findByIdForInstitution(
    tx,
    ids.yearId,
    institutionId,
  );
  if (!year) {
    throw new AcademicYearNotFoundError();
  }

  // Validate program exists (if provided)
  let programStatus: string | undefined;
  const hasProgram = ids.programId != null;
  if (hasProgram) {
    const program = await academicProgramRepository.findByIdForInstitution(
      tx,
      ids.programId!,
      institutionId,
    );
    if (!program) {
      throw new AcademicProgramNotFoundError();
    }
    programStatus = program.status;
  }

  // Validate level exists (if provided)
  let levelStatus: string | undefined;
  const hasLevel = ids.levelId != null;
  if (hasLevel) {
    const level = await academicLevelRepository.findByIdForInstitution(
      tx,
      ids.levelId!,
      institutionId,
    );
    if (!level) {
      throw new AcademicLevelNotFoundError();
    }
    if (ids.programId !== level.academicProgramId) {
      throw new ConflictError(
        "Cohort level must belong to the selected program",
        "ACADEMIC_LEVEL_PROGRAM_MISMATCH",
      );
    }
    levelStatus = level.status;
  }

  // Validate parent exists and check scope/cycle (if provided)
  let parentStatus: string | undefined;
  const hasParent = ids.parentId != null;
  if (hasParent) {
    const parent = await academicCohortRepository.findByIdForInstitution(
      tx,
      ids.parentId!,
      institutionId,
    );
    if (!parent) {
      throw new AcademicCohortNotFoundError();
    }

    parentStatus = parent.status;

    // Self-parent check (update path only — create has no id yet)
    if (options.currentCohortId !== undefined && ids.parentId === options.currentCohortId) {
      throw new ConflictError(
        "Cohort cannot be its own parent",
        "ACADEMIC_COHORT_CYCLE_DETECTED",
      );
    }

    // Scope validation
    validateParentScope(
      ids.yearId,
      ids.programId ?? null,
      ids.levelId ?? null,
      parent,
    );

    // Cycle detection — walk parent's ancestry
    const ancestry = await academicCohortRepository.findAncestorsForInstitution(
      tx,
      ids.parentId!,
      institutionId,
    );
    if (ancestry.cycleDetected) {
      throw new ConflictError(
        "Parent cohort belongs to a cycle in the hierarchy",
        "ACADEMIC_COHORT_CYCLE_DETECTED",
      );
    }

    // Check if current cohort appears in parent's ancestor chain
    // (update path only — would reverse the hierarchy edge)
    if (
      options.currentCohortId !== undefined &&
      ancestry.ancestorIds.includes(options.currentCohortId)
    ) {
      throw new ConflictError(
        "Updating parent would create a cycle in the hierarchy",
        "ACADEMIC_COHORT_CYCLE_DETECTED",
      );
    }
  }

  // Archived-parent policy — only when effective status is active
  if (options.status === "active") {
    validateActiveParentStatuses(
      year.status,
      programStatus,
      levelStatus,
      parentStatus,
      hasProgram,
      hasLevel,
      hasParent,
    );
  }
}
