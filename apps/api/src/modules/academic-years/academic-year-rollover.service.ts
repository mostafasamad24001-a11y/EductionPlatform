import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  academic_cohorts,
  academic_levels,
  academic_programs,
  academic_terms,
  academic_year_rollovers,
  academic_years,
  subjects,
  subject_offerings,
} from "@education-template/database/schema";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { getDb } from "../../lib/db/database.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import {
  AcademicYearNotFoundError,
  BadRequestError,
  ConflictError,
  RolloverAlreadyCompletedError,
  RolloverDestinationNotReadyError,
  RolloverInvalidSourceError,
} from "../../lib/errors/app-errors.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import { academicYearAuditMetadata } from "../audit-logs/audit-log.metadata.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

export interface RolloverPreview {
  sourceYear: {
    id: string;
    name: string;
    lifecycleStatus: string;
    startDate: string;
    endDate: string;
  };
  destinationYear: {
    id: string;
    name: string;
    lifecycleStatus: string;
    startDate: string;
    endDate: string;
  };
  cohortProgressions: CohortProgressionPreview[];
  offeringCarryForwards: OfferingCarryForwardPreview[];
  termMappings: TermMappingPreview[];
  summary: {
    cohortsToProgress: number;
    cohortsToGraduate: number;
    offeringsToCreate: number;
    offeringsToReuse: number;
  };
  warnings: string[];
  blockers: string[];
  previewHash: string;
}

export interface CohortProgressionPreview {
  sourceCohortId: string;
  sourceCohortName: string;
  sourceLevelName: string;
  sourceLevelSequence: number;
  destinationAction: "progress" | "graduate";
  destinationLevelName?: string;
  destinationLevelSequence?: number;
  destinationLevelId?: string;
  destinationCohortId?: string;
  programId?: string;
}

export interface OfferingCarryForwardPreview {
  sourceOfferingId: string;
  sourceSubjectName: string;
  sourceTermSequence: number;
  sourceCohortName: string;
  action: "create" | "reuse" | "conflict";
  destinationTermSequence: number;
  destinationCohortName?: string;
  destinationCohortId?: string;
  subjectId?: string;
  destinationTermId?: string;
  conflictReason?: string;
}

export interface TermMappingPreview {
  sourceTermId: string;
  sourceTermName: string;
  sourceTermSequence: number;
  destinationTermId: string;
  destinationTermName: string;
  destinationTermSequence: number;
  missing: boolean;
}

export interface RolloverExecutionResult {
  rolloverId: string;
  status: "completed" | "failed";
  summary: {
    cohortsProgressed: number;
    cohortsGraduated: number;
    offeringsCreated: number;
    offeringsReused: number;
  };
}

interface CohortWithLevel {
  id: string;
  name: string;
  status: string;
  academic_level_id: string | null;
  levelSequence: number | null;
  levelName: string | null;
  programId: string | null;
  programName: string | null;
}

interface LevelWithProgram {
  id: string;
  sequence: number;
  name: string;
  academic_program_id: string;
  programId: string;
  programName: string;
}

interface TermWithYear {
  id: string;
  name: string;
  sequence: number;
  academic_year_id: string;
  status: string;
  start_date: string;
  end_date: string;
}

export class AcademicYearRolloverService {
  constructor(private db: DbExecutor) {}

  async previewRollover(
    institutionId: string,
    sourceYearId: string,
    destinationYearId: string,
    _actor: ActorContext,
  ): Promise<RolloverPreview> {
    const { preview } = await this.buildPreview(
      institutionId,
      sourceYearId,
      destinationYearId,
      this.db,
      true,
    );
    return preview;
  }

  private async buildPreview(
    institutionId: string,
    sourceYearId: string,
    destinationYearId: string,
    executor: DbExecutor,
    checkExistingRollover: boolean,
  ): Promise<{
    preview: RolloverPreview;
    sourceOfferingCohortIds: Map<string, string>;
  }> {
    const sourceYear = await this.getYearForInstitution(institutionId, sourceYearId, executor);
    const destinationYear = await this.getYearForInstitution(institutionId, destinationYearId, executor);

    if (checkExistingRollover) {
      const existing = await this.findExistingRollover(
        executor,
        institutionId,
        sourceYearId,
        destinationYearId,
      );
      if (existing?.status === "completed") throw new RolloverAlreadyCompletedError();
      if (existing?.status === "running") {
        throw new ConflictError("A rollover for these years is already in progress", "ROLLOVER_IN_PROGRESS");
      }
    }

    this.validateSourceYear(sourceYear);
    this.validateDestinationYear(destinationYear, sourceYear);

    const [sourceTerms, destinationTerms, sourceCohorts, levels, existingDestinationCohorts] = await Promise.all([
      this.getTermsForYear(institutionId, sourceYearId, executor),
      this.getTermsForYear(institutionId, destinationYearId, executor),
      this.getCohortsWithLevelForYear(institutionId, sourceYearId, executor),
      this.getLevelsWithPrograms(institutionId, executor),
      this.getCohortsForYear(institutionId, destinationYearId, executor),
    ]);

    const termMappings = this.mapTerms(sourceTerms, destinationTerms);
    const termBlockers = termMappings
      .filter((mapping) => mapping.missing)
      .map((mapping) => `Missing destination term for source term "${mapping.sourceTermName}" (sequence ${mapping.sourceTermSequence})`);
    const { progressions, blockers: cohortBlockers } = this.planCohortProgressions(sourceCohorts, levels);
    const destinationCohortBlockers = this.assignExistingDestinationCohorts(
      progressions,
      existingDestinationCohorts,
    );
    const { carryForwards, blockers: offeringBlockers, sourceOfferingCohortIds } =
      await this.planOfferingCarryForwards(
        institutionId,
        sourceCohorts,
        sourceTerms,
        destinationTerms,
        termMappings,
        progressions,
        executor,
      );

    const warnings: string[] = [];
    const blockers = [
      ...termBlockers,
      ...cohortBlockers,
      ...destinationCohortBlockers,
      ...offeringBlockers,
    ];
    const graduatingCount = progressions.filter((item) => item.destinationAction === "graduate").length;
    if (graduatingCount > 0) {
      warnings.push(`${graduatingCount} cohort(s) will graduate (no next level available)`);
    }
    const reuseCount = carryForwards.filter((item) => item.action === "reuse").length;
    if (reuseCount > 0) {
      warnings.push(`${reuseCount} offering(s) already exist in destination and will be reused`);
    }

    const summary = {
      cohortsToProgress: progressions.filter((item) => item.destinationAction === "progress").length,
      cohortsToGraduate: graduatingCount,
      offeringsToCreate: carryForwards.filter((item) => item.action === "create").length,
      offeringsToReuse: reuseCount,
    };

    const previewData = {
      sourceYear: {
        id: sourceYear.id,
        name: sourceYear.name,
        lifecycleStatus: sourceYear.lifecycle_status,
        startDate: sourceYear.start_date,
        endDate: sourceYear.end_date,
      },
      destinationYear: {
        id: destinationYear.id,
        name: destinationYear.name,
        lifecycleStatus: destinationYear.lifecycle_status,
        startDate: destinationYear.start_date,
        endDate: destinationYear.end_date,
      },
      cohortProgressions: progressions,
      offeringCarryForwards: carryForwards,
      termMappings,
      summary,
      warnings,
      blockers,
    };
    const previewHash = this.generatePreviewHash({
      institutionId,
      sourceYear,
      destinationYear,
      sourceTerms,
      destinationTerms,
      sourceCohorts,
      levels,
      existingDestinationCohorts,
      previewData,
    });

    return {
      preview: { ...previewData, previewHash },
      sourceOfferingCohortIds,
    };
  }

  async executeRollover(
    institutionId: string,
    sourceYearId: string,
    destinationYearId: string,
    actor: ActorContext,
    previewHash: string,
  ): Promise<RolloverExecutionResult> {
    const initial = await this.buildPreview(
      institutionId,
      sourceYearId,
      destinationYearId,
      this.db,
      true,
    );
    if (initial.preview.previewHash !== previewHash) {
      throw new BadRequestError("Stale preview: please refresh and try again", "ROLLOVER_PLAN_STALE");
    }
    if (initial.preview.blockers.length > 0) {
      throw new BadRequestError(
        `Cannot execute: ${initial.preview.blockers.join("; ")}`,
        "ROLLOVER_BLOCKED",
      );
    }

    try {
      return await this.db.transaction(async (tx) => {
      await this.lockYearsForRollover(tx, institutionId, sourceYearId, destinationYearId);
      await this.lockRolloverInputs(tx, institutionId, sourceYearId, destinationYearId);

      const existing = await this.findExistingRollover(
        tx,
        institutionId,
        sourceYearId,
        destinationYearId,
      );
      if (existing?.status === "completed") throw new RolloverAlreadyCompletedError();
      if (existing?.status === "running") {
        throw new ConflictError("A rollover for these years is already in progress", "ROLLOVER_IN_PROGRESS");
      }

      const current = await this.buildPreview(
        institutionId,
        sourceYearId,
        destinationYearId,
        tx,
        false,
      );
      if (current.preview.previewHash !== previewHash) {
        throw new BadRequestError("Stale preview: please refresh and try again", "ROLLOVER_PLAN_STALE");
      }
      if (current.preview.blockers.length > 0) {
        throw new BadRequestError(
          `Cannot execute: ${current.preview.blockers.join("; ")}`,
          "ROLLOVER_BLOCKED",
        );
      }

      const now = new Date();
      let rolloverId: string;
      if (existing?.status === "failed") {
        const [row] = await tx
          .update(academic_year_rollovers)
          .set({
            status: "running",
            initiated_by_user_id: actor.actorMembershipId,
            started_at: now,
            completed_at: null,
            summary: {},
            error: null,
          })
          .where(
            and(
              eq(academic_year_rollovers.id, existing.id),
              eq(academic_year_rollovers.institution_id, institutionId),
              eq(academic_year_rollovers.status, "failed"),
            ),
          )
          .returning({ id: academic_year_rollovers.id });
        if (!row) {
          throw new ConflictError(
            "Rollover state changed; refresh and try again",
            "ROLLOVER_STATE_CHANGED",
          );
        }
        rolloverId = row.id;
      } else {
        const [row] = await tx
          .insert(academic_year_rollovers)
          .values({
            institution_id: institutionId,
            source_academic_year_id: sourceYearId,
            destination_academic_year_id: destinationYearId,
            status: "running",
            initiated_by_user_id: actor.actorMembershipId,
          })
          .returning({ id: academic_year_rollovers.id });
        if (!row) throw new Error("Failed to create rollover record");
        rolloverId = row.id;
      }

      const destinationCohortIds = new Map<string, string>();
      let cohortsProgressed = 0;
      let cohortsGraduated = 0;
      let offeringsCreated = 0;
      let offeringsReused = 0;

      for (const progression of current.preview.cohortProgressions) {
        if (progression.destinationAction === "progress") {
          let destinationCohortId = progression.destinationCohortId;
          if (!destinationCohortId) {
            const [cohort] = await tx
              .insert(academic_cohorts)
              .values({
                institution_id: institutionId,
                academic_year_id: destinationYearId,
                academic_program_id: progression.programId!,
                academic_level_id: progression.destinationLevelId!,
                name: progression.sourceCohortName,
                status: "active",
              })
              .returning({ id: academic_cohorts.id });
            if (!cohort) throw new Error("Failed to create progressed cohort");
            destinationCohortId = cohort.id;
          }
          destinationCohortIds.set(progression.sourceCohortId, destinationCohortId);
          cohortsProgressed++;
        } else {
          await tx
            .update(academic_cohorts)
            .set({ status: "archived" })
            .where(
              and(
                eq(academic_cohorts.id, progression.sourceCohortId),
                eq(academic_cohorts.institution_id, institutionId),
              ),
            );
          cohortsGraduated++;
        }
      }

      for (const carry of current.preview.offeringCarryForwards) {
        if (carry.action === "create") {
          const sourceCohortId = current.sourceOfferingCohortIds.get(carry.sourceOfferingId);
          const destinationCohortId = sourceCohortId
            ? destinationCohortIds.get(sourceCohortId)
            : undefined;
          if (!destinationCohortId || !carry.subjectId || !carry.destinationTermId) {
            throw new ConflictError(
              "Rollover plan no longer has a valid offering destination",
              "ROLLOVER_PLAN_STALE",
            );
          }
          await tx.insert(subject_offerings).values({
            institution_id: institutionId,
            subject_id: carry.subjectId,
            academic_term_id: carry.destinationTermId,
            academic_cohort_id: destinationCohortId,
            status: "active",
          });
          offeringsCreated++;
        } else if (carry.action === "reuse") {
          offeringsReused++;
        }
      }

      await tx
        .update(academic_years)
        .set({ lifecycle_status: "closed", updated_at: now })
        .where(and(eq(academic_years.id, sourceYearId), eq(academic_years.institution_id, institutionId)));
      await tx
        .update(academic_years)
        .set({ lifecycle_status: "current", updated_at: now })
        .where(and(eq(academic_years.id, destinationYearId), eq(academic_years.institution_id, institutionId)));

      const summary = {
        cohortsProgressed,
        cohortsGraduated,
        offeringsCreated,
        offeringsReused,
      };
      await tx
        .update(academic_year_rollovers)
        .set({ status: "completed", completed_at: now, summary, error: null })
        .where(
          and(
            eq(academic_year_rollovers.id, rolloverId),
            eq(academic_year_rollovers.institution_id, institutionId),
          ),
        );

      await appendAuditEvent(tx, actor, {
        action: "academic_year.rollover.completed",
        targetEntity: "academic_year",
        targetEntityId: destinationYearId,
        metadata: academicYearAuditMetadata({
          sourceAcademicYearId: sourceYearId,
          destinationAcademicYearId: destinationYearId,
          ...summary,
        }),
      });

        return { rolloverId, status: "completed", summary };
      });
    } catch (error) {
      mapPgError(error);
    }
  }

  // ============ Validation Methods ============

  private async getYearForInstitution(
    institutionId: string,
    yearId: string,
    executor: DbExecutor = this.db,
  ) {
    const [year] = await executor
      .select()
      .from(academic_years)
      .where(and(eq(academic_years.id, yearId), eq(academic_years.institution_id, institutionId)))
      .limit(1);
    if (!year) throw new AcademicYearNotFoundError();
    return year;
  }

  private async findExistingRollover(
    executor: DbExecutor,
    institutionId: string,
    sourceYearId: string,
    destinationYearId: string,
  ) {
    const [rollover] = await executor
      .select({
        id: academic_year_rollovers.id,
        status: academic_year_rollovers.status,
      })
      .from(academic_year_rollovers)
      .where(and(
        eq(academic_year_rollovers.institution_id, institutionId),
        eq(academic_year_rollovers.source_academic_year_id, sourceYearId),
        eq(academic_year_rollovers.destination_academic_year_id, destinationYearId),
      ))
      .limit(1);
    return rollover ?? null;
  }

  private validateSourceYear(year: typeof academic_years.$inferSelect) {
    if (year.lifecycle_status !== "current") {
      throw new RolloverInvalidSourceError("Source year must have lifecycle_status = 'current'");
    }
    if (year.status !== "active") {
      throw new RolloverInvalidSourceError("Source year must be active");
    }
  }

  private validateDestinationYear(
    dest: typeof academic_years.$inferSelect,
    source: typeof academic_years.$inferSelect,
  ) {
    if (dest.lifecycle_status !== "upcoming") {
      throw new RolloverDestinationNotReadyError("Destination year must have lifecycle_status = 'upcoming'");
    }
    if (dest.status !== "active") {
      throw new RolloverDestinationNotReadyError("Destination year must be active");
    }
    if (dest.institution_id !== source.institution_id) {
      throw new RolloverDestinationNotReadyError("Destination must belong to same institution");
    }
    if (dest.start_date <= source.end_date) {
      throw new RolloverDestinationNotReadyError("Destination year must start after source year ends");
    }
  }

  // ============ Data Fetching Methods ============

  private async getTermsForYear(
    institutionId: string,
    yearId: string,
    executor: DbExecutor = this.db,
  ): Promise<TermWithYear[]> {
    const terms = await executor
      .select({
        id: academic_terms.id,
        name: academic_terms.name,
        sequence: academic_terms.sequence,
        academic_year_id: academic_terms.academic_year_id,
        status: academic_terms.status,
        start_date: academic_terms.start_date,
        end_date: academic_terms.end_date,
      })
      .from(academic_terms)
      .where(
        and(
          eq(academic_terms.institution_id, institutionId),
          eq(academic_terms.academic_year_id, yearId),
        ),
      )
      .orderBy(academic_terms.sequence, academic_terms.id);
    return terms;
  }

  private async getCohortsWithLevelForYear(
    institutionId: string,
    yearId: string,
    executor: DbExecutor = this.db,
  ): Promise<CohortWithLevel[]> {
    const cohorts = await executor
      .select({
        id: academic_cohorts.id,
        name: academic_cohorts.name,
        status: academic_cohorts.status,
        academic_level_id: academic_cohorts.academic_level_id,
        academic_program_id: academic_cohorts.academic_program_id,
      })
      .from(academic_cohorts)
      .where(
        and(
          eq(academic_cohorts.institution_id, institutionId),
          eq(academic_cohorts.academic_year_id, yearId),
        ),
      )
      .orderBy(academic_cohorts.id);

    // Enrich with level and program info
    const levelIds = [...new Set(
      cohorts.map((cohort) => cohort.academic_level_id).filter((id): id is string => id !== null),
    )];
    const levelsMap = new Map<string, { sequence: number; name: string; programId: string }>();
    if (levelIds.length > 0) {
      const levels = await executor
        .select({
          id: academic_levels.id,
          sequence: academic_levels.sequence,
          name: academic_levels.name,
          academic_program_id: academic_levels.academic_program_id,
          programId: academic_levels.academic_program_id,
        })
        .from(academic_levels)
        .where(and(
          eq(academic_levels.institution_id, institutionId),
          inArray(academic_levels.id, levelIds),
        ));
      for (const l of levels) levelsMap.set(l.id, l);
    }

    const programIds = [...new Set(
      cohorts.map((cohort) => cohort.academic_program_id).filter((id): id is string => id !== null),
    )];
    const programsMap = new Map<string, string>();
    if (programIds.length > 0) {
      const programs = await executor
        .select({ id: academic_programs.id, name: academic_programs.name })
        .from(academic_programs)
        .where(and(
          eq(academic_programs.institution_id, institutionId),
          inArray(academic_programs.id, programIds),
        ));
      for (const p of programs) programsMap.set(p.id, p.name);
    }

    return cohorts.map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      academic_level_id: c.academic_level_id,
      levelSequence: c.academic_level_id ? levelsMap.get(c.academic_level_id)?.sequence ?? null : null,
      levelName: c.academic_level_id ? levelsMap.get(c.academic_level_id)?.name ?? null : null,
      programId: c.academic_program_id,
      programName: c.academic_program_id ? programsMap.get(c.academic_program_id) ?? null : null,
    }));
  }

  private async getLevelsWithPrograms(institutionId: string, executor: DbExecutor = this.db) {
    return executor
      .select({
        id: academic_levels.id,
        sequence: academic_levels.sequence,
        name: academic_levels.name,
        academic_program_id: academic_levels.academic_program_id,
        programId: academic_levels.academic_program_id,
        programName: academic_programs.name,
      })
      .from(academic_levels)
      .innerJoin(
        academic_programs,
        and(
          eq(academic_levels.institution_id, academic_programs.institution_id),
          eq(academic_levels.academic_program_id, academic_programs.id),
        ),
      )
      .where(
        and(
          eq(academic_levels.institution_id, institutionId),
          eq(academic_programs.institution_id, institutionId),
          eq(academic_levels.status, "active"),
          eq(academic_programs.status, "active"),
        ),
      )
      .orderBy(academic_levels.academic_program_id, academic_levels.sequence);
  }

  private async getCohortsForYear(
    institutionId: string,
    yearId: string,
    executor: DbExecutor,
  ) {
    return executor
      .select({
        id: academic_cohorts.id,
        name: academic_cohorts.name,
        status: academic_cohorts.status,
        academic_program_id: academic_cohorts.academic_program_id,
        academic_level_id: academic_cohorts.academic_level_id,
      })
      .from(academic_cohorts)
      .where(and(
        eq(academic_cohorts.institution_id, institutionId),
        eq(academic_cohorts.academic_year_id, yearId),
      ))
      .orderBy(academic_cohorts.id);
  }

  private assignExistingDestinationCohorts(
    progressions: CohortProgressionPreview[],
    destinationCohorts: Awaited<ReturnType<AcademicYearRolloverService["getCohortsForYear"]>>,
  ): string[] {
    const blockers: string[] = [];
    for (const progression of progressions) {
      if (progression.destinationAction !== "progress") continue;
      const target = destinationCohorts.find((cohort) =>
        cohort.academic_program_id === progression.programId &&
        cohort.academic_level_id === progression.destinationLevelId &&
        cohort.name === progression.sourceCohortName,
      );
      if (!target) continue;
      if (target.status !== "active") {
        blockers.push(`Destination cohort "${target.name}" exists but is archived`);
        continue;
      }
      progression.destinationCohortId = target.id;
    }
    return blockers;
  }

  private mapTerms(sourceTerms: TermWithYear[], destinationTerms: TermWithYear[]): TermMappingPreview[] {
    return sourceTerms.map((sourceTerm) => {
      const destTerm = destinationTerms.find((t) => t.sequence === sourceTerm.sequence);
      return {
        sourceTermId: sourceTerm.id,
        sourceTermName: sourceTerm.name,
        sourceTermSequence: sourceTerm.sequence,
        destinationTermId: destTerm?.id ?? "",
        destinationTermName: destTerm?.name ?? "",
        destinationTermSequence: destTerm?.sequence ?? 0,
        missing: !destTerm,
      };
    });
  }

  private planCohortProgressions(
    sourceCohorts: CohortWithLevel[],
    levels: LevelWithProgram[],
  ): { progressions: CohortProgressionPreview[]; blockers: string[] } {
    const progressions: CohortProgressionPreview[] = [];
    const blockers: string[] = [];

    const levelsByProgram = new Map<string, LevelWithProgram[]>();
    for (const l of levels) {
      const arr = levelsByProgram.get(l.programId) ?? [];
      arr.push(l);
      arr.sort((left, right) => left.sequence - right.sequence || left.id.localeCompare(right.id));
      levelsByProgram.set(l.programId, arr);
    }

    for (const cohort of sourceCohorts) {
      if (cohort.status !== "active") continue;
      const base: CohortProgressionPreview = {
        sourceCohortId: cohort.id,
        sourceCohortName: cohort.name,
        sourceLevelName: cohort.levelName ?? "No Level",
        sourceLevelSequence: cohort.levelSequence ?? 0,
        destinationAction: "graduate",
      };

      if (!cohort.academic_level_id || !cohort.programId) {
        blockers.push(`Cohort "${cohort.name}" has no program or level and cannot be progressed safely`);
        progressions.push(base);
        continue;
      }

      const programLevels = levelsByProgram.get(cohort.programId) ?? [];
      const currentLevelIndex = programLevels.findIndex((l) => l.id === cohort.academic_level_id);
      if (currentLevelIndex === -1) {
        blockers.push(`Cohort "${cohort.name}" references a level that is not active in its program`);
        progressions.push(base);
        continue;
      }

      const nextLevel = programLevels[currentLevelIndex + 1];
      if (!nextLevel) {
        progressions.push({
          ...base,
          destinationAction: "graduate",
        });
        continue;
      }

      progressions.push({
        ...base,
        destinationAction: "progress",
        destinationLevelName: nextLevel.name,
        destinationLevelSequence: nextLevel.sequence,
        destinationLevelId: nextLevel.id,
        programId: cohort.programId,
      });
    }

    return { progressions, blockers };
  }

  private async planOfferingCarryForwards(
    institutionId: string,
    sourceCohorts: CohortWithLevel[],
    sourceTerms: TermWithYear[],
    destinationTerms: TermWithYear[],
    termMappings: TermMappingPreview[],
    progressions: CohortProgressionPreview[],
    executor: DbExecutor,
  ): Promise<{
    carryForwards: OfferingCarryForwardPreview[];
    blockers: string[];
    sourceOfferingCohortIds: Map<string, string>;
  }> {
    const blockers: string[] = [];
    const carryForwards: OfferingCarryForwardPreview[] = [];
    const sourceOfferingCohortIds = new Map<string, string>();
    if (sourceTerms.length === 0) return { carryForwards, blockers, sourceOfferingCohortIds };

    const sourceOfferings = await executor
      .select({
        id: subject_offerings.id,
        subject_id: subject_offerings.subject_id,
        subject_name: subjects.name,
        academic_term_id: subject_offerings.academic_term_id,
        academic_cohort_id: subject_offerings.academic_cohort_id,
      })
      .from(subject_offerings)
      .innerJoin(
        subjects,
        and(
          eq(subjects.institution_id, subject_offerings.institution_id),
          eq(subjects.id, subject_offerings.subject_id),
        ),
      )
      .where(and(
        eq(subject_offerings.institution_id, institutionId),
        inArray(subject_offerings.academic_term_id, sourceTerms.map((term) => term.id)),
      ))
      .orderBy(subject_offerings.id);

    const termMap = new Map(sourceTerms.map((t) => [t.id, t]));
    const destTermMap = new Map(destinationTerms.map((t) => [t.sequence, t]));
    const termMappingMap = new Map(termMappings.map((m) => [m.sourceTermSequence, m]));
    const cohortMap = new Map(sourceCohorts.map((c) => [c.id, c]));
    const progressionBySourceCohort = new Map(progressions.map((item) => [item.sourceCohortId, item]));

    for (const offering of sourceOfferings) {
      sourceOfferingCohortIds.set(offering.id, offering.academic_cohort_id);
      const sourceTerm = termMap.get(offering.academic_term_id);
      const sourceCohort = cohortMap.get(offering.academic_cohort_id);

      if (!sourceTerm || !sourceCohort) {
        blockers.push(`Offering ${offering.id} references missing term or cohort`);
        continue;
      }
      if (sourceCohort.status !== "active") continue;

      const termMapping = termMappingMap.get(sourceTerm.sequence);
      if (!termMapping || termMapping.missing) {
        blockers.push(`Missing destination term for offering ${offering.id} (source term sequence ${sourceTerm.sequence})`);
        continue;
      }

      const progression = progressionBySourceCohort.get(sourceCohort.id);
      if (!progression || progression.destinationAction !== "progress") continue;

      const destTerm = destTermMap.get(sourceTerm.sequence);
      if (!destTerm) {
        blockers.push(`Missing destination term for sequence ${sourceTerm.sequence}`);
        continue;
      }

      let action: "create" | "reuse" = "create";
      if (progression.destinationCohortId) {
        const [existingOffering] = await executor
          .select({ id: subject_offerings.id })
          .from(subject_offerings)
          .where(and(
            eq(subject_offerings.institution_id, institutionId),
            eq(subject_offerings.subject_id, offering.subject_id),
            eq(subject_offerings.academic_term_id, destTerm.id),
            eq(subject_offerings.academic_cohort_id, progression.destinationCohortId),
          ))
          .limit(1);
        if (existingOffering) action = "reuse";
      }

      carryForwards.push({
        sourceOfferingId: offering.id,
        sourceSubjectName: offering.subject_name,
        sourceTermSequence: sourceTerm.sequence,
        sourceCohortName: sourceCohort.name,
        action,
        destinationTermSequence: destTerm.sequence,
        destinationCohortId: progression.destinationCohortId,
        destinationCohortName: progression.sourceCohortName,
        subjectId: offering.subject_id,
        destinationTermId: destTerm.id,
      });
    }

    return { carryForwards, blockers, sourceOfferingCohortIds };
  }

  // ============ Helpers ============

  private generatePreviewHash(data: unknown): string {
    return createHash("sha256").update(JSON.stringify(data)).digest("hex");
  }

  private async lockYearsForRollover(
    tx: DbExecutor,
    institutionId: string,
    sourceYearId: string,
    destinationYearId: string,
  ) {
    const yearIds = [sourceYearId, destinationYearId].sort();
    await tx
      .select({ id: academic_years.id })
      .from(academic_years)
      .where(and(
        eq(academic_years.institution_id, institutionId),
        inArray(academic_years.id, yearIds),
      ))
      .orderBy(academic_years.id)
      .for("update");
  }

  private async lockRolloverInputs(
    tx: DbExecutor,
    institutionId: string,
    sourceYearId: string,
    destinationYearId: string,
  ) {
    const yearIds = [sourceYearId, destinationYearId];
    const terms = await tx
      .select({ id: academic_terms.id })
      .from(academic_terms)
      .where(and(
        eq(academic_terms.institution_id, institutionId),
        inArray(academic_terms.academic_year_id, yearIds),
      ))
      .orderBy(academic_terms.id)
      .for("update");
    await tx
      .select({ id: academic_cohorts.id })
      .from(academic_cohorts)
      .where(and(
        eq(academic_cohorts.institution_id, institutionId),
        inArray(academic_cohorts.academic_year_id, yearIds),
      ))
      .orderBy(academic_cohorts.id)
      .for("update");

    // Freeze the tenant's level ordering and program lifecycle while it is
    // used to calculate cohort progression.
    await tx
      .select({ id: academic_programs.id })
      .from(academic_programs)
      .where(eq(academic_programs.institution_id, institutionId))
      .orderBy(academic_programs.id)
      .for("update");
    await tx
      .select({ id: academic_levels.id })
      .from(academic_levels)
      .where(eq(academic_levels.institution_id, institutionId))
      .orderBy(academic_levels.id)
      .for("update");

    const termIds = terms.map((term) => term.id);
    if (termIds.length === 0) return;
    const offerings = await tx
      .select({
        id: subject_offerings.id,
        subjectId: subject_offerings.subject_id,
      })
      .from(subject_offerings)
      .where(and(
        eq(subject_offerings.institution_id, institutionId),
        inArray(subject_offerings.academic_term_id, termIds),
      ))
      .orderBy(subject_offerings.id)
      .for("update");
    const subjectIds = [...new Set(offerings.map((offering) => offering.subjectId))];
    if (subjectIds.length > 0) {
      await tx
        .select({ id: subjects.id })
        .from(subjects)
        .where(and(
          eq(subjects.institution_id, institutionId),
          inArray(subjects.id, subjectIds),
        ))
        .orderBy(subjects.id)
        .for("update");
    }
  }

  async getRolloverHistory(institutionId: string) {
    return this.db
      .select()
      .from(academic_year_rollovers)
      .where(eq(academic_year_rollovers.institution_id, institutionId))
      .orderBy(sql`${academic_year_rollovers.started_at} DESC`);
  }
}

export const academicYearRolloverService = new AcademicYearRolloverService(getDb());