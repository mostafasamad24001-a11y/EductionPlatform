import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  assignments,
  academic_cohorts,
  academic_enrollments,
  academic_levels,
  academic_programs,
  academic_terms,
  academic_year_rollovers,
  academic_years,
  application_users,
  audit_logs,
  institution_memberships,
  institutions,
  offering_enrollments,
  subject_offerings,
  subjects,
  teaching_assignments,
} from "@education-template/database/schema";
import { closeTestDb, getTestDb, randomUuid } from "@education-template/database/tests/helpers";
import { createTestActor } from "../../test/helpers/transaction-mock.js";
import {
  AcademicLevelNotFoundError,
  InstitutionMembershipNotFoundError,
  SubjectNotFoundError,
} from "../../lib/errors/app-errors.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
vi.mock("../audit-logs/audit-log.service.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../audit-logs/audit-log.service.js")>();
  return {
    ...actual,
    appendAuditEvent: vi.fn((...args: Parameters<typeof actual.appendAuditEvent>) =>
      actual.appendAuditEvent(...args),
    ),
  };
});

import { appendAuditEvent } from "../audit-logs/audit-log.service.js";

const institutionIds: string[] = [];
let rolloverService: InstanceType<
  (typeof import("./academic-year-rollover.service.js"))["AcademicYearRolloverService"]
>;
let cohortService: (typeof import("../academic-cohorts/academic-cohort.service.js"))["academicCohortService"];
let offeringService: (typeof import("../subject-offerings/subject-offering.service.js"))["subjectOfferingService"];
let academicEnrollmentService: (typeof import("../academic-enrollments/academic-enrollment.service.js"))["academicEnrollmentService"];
let teachingAssignmentService: (typeof import("../teaching-assignments/teaching-assignment.service.js"))["teachingAssignmentService"];
let academicYearService: (typeof import("./academic-year.service.js"))["academicYearService"];
let academicTermService: (typeof import("../academic-terms/academic-term.service.js"))["academicTermService"];

async function createContext(label: string) {
  const institutionId = randomUuid();
  institutionIds.push(institutionId);
  await db.insert(institutions).values({
    id: institutionId,
    name: label,
    slug: `rollover-${randomUuid()}`,
    timezone: "UTC",
  });

  const userId = randomUuid();
  await db.insert(application_users).values({
    id: userId,
    email: `${randomUuid()}@rollover.test`,
    display_name: "Rollover Actor",
    status: "active",
  });
  const [membership] = await db
    .insert(institution_memberships)
    .values({ institution_id: institutionId, user_id: userId, status: "active" })
    .returning();

  const [sourceYear] = await db
    .insert(academic_years)
    .values({
      institution_id: institutionId,
      name: `${label} 2025-2026`,
      start_date: "2025-09-01",
      end_date: "2026-06-30",
      lifecycle_status: "current",
    })
    .returning();
  const [destinationYear] = await db
    .insert(academic_years)
    .values({
      institution_id: institutionId,
      name: `${label} 2026-2027`,
      start_date: "2026-09-01",
      end_date: "2027-06-30",
      lifecycle_status: "upcoming",
    })
    .returning();

  const [sourceTerm] = await db
    .insert(academic_terms)
    .values({
      institution_id: institutionId,
      academic_year_id: sourceYear!.id,
      sequence: 1,
      name: "Term One",
      start_date: "2025-09-01",
      end_date: "2026-01-20",
    })
    .returning();
  const [destinationTerm] = await db
    .insert(academic_terms)
    .values({
      institution_id: institutionId,
      academic_year_id: destinationYear!.id,
      sequence: 1,
      name: "Term One",
      start_date: "2026-09-01",
      end_date: "2027-01-20",
    })
    .returning();

  const [program] = await db
    .insert(academic_programs)
    .values({ institution_id: institutionId, code: "SCI", name: `${label} Sciences` })
    .returning();
  const [levelOne] = await db
    .insert(academic_levels)
    .values({
      institution_id: institutionId,
      academic_program_id: program!.id,
      sequence: 1,
      name: "Level One",
    })
    .returning();
  const [levelTwo] = await db
    .insert(academic_levels)
    .values({
      institution_id: institutionId,
      academic_program_id: program!.id,
      sequence: 2,
      name: "Level Two",
    })
    .returning();
  const [sourceCohort] = await db
    .insert(academic_cohorts)
    .values({
      institution_id: institutionId,
      academic_year_id: sourceYear!.id,
      academic_program_id: program!.id,
      academic_level_id: levelOne!.id,
      name: `${label} Cohort`,
    })
    .returning();
  const [subject] = await db
    .insert(subjects)
    .values({ institution_id: institutionId, code: "BIO101", name: `${label} Biology` })
    .returning();
  const [sourceOffering] = await db
    .insert(subject_offerings)
    .values({
      institution_id: institutionId,
      subject_id: subject!.id,
      academic_term_id: sourceTerm!.id,
      academic_cohort_id: sourceCohort!.id,
    })
    .returning();

  const actor = createTestActor({
    institutionId,
    actorMembershipId: membership!.id,
  });
  return {
    institutionId,
    actor,
    sourceYear: sourceYear!,
    destinationYear: destinationYear!,
    sourceTerm: sourceTerm!,
    destinationTerm: destinationTerm!,
    program: program!,
    levelOne: levelOne!,
    levelTwo: levelTwo!,
    sourceCohort: sourceCohort!,
    subject: subject!,
    sourceOffering: sourceOffering!,
  };
}

beforeAll(async () => {
  db = getTestDb();
  const { AcademicYearRolloverService } = await import("./academic-year-rollover.service.js");
  cohortService = (await import("../academic-cohorts/academic-cohort.service.js")).academicCohortService;
  offeringService = (await import("../subject-offerings/subject-offering.service.js")).subjectOfferingService;
  academicEnrollmentService = (await import("../academic-enrollments/academic-enrollment.service.js")).academicEnrollmentService;
  teachingAssignmentService = (await import("../teaching-assignments/teaching-assignment.service.js")).teachingAssignmentService;
  academicYearService = (await import("./academic-year.service.js")).academicYearService;
  academicTermService = (await import("../academic-terms/academic-term.service.js")).academicTermService;
  rolloverService = new AcademicYearRolloverService(db);
});

afterAll(async () => {
  if (institutionIds.length > 0) {
    await db.delete(academic_year_rollovers)
      .where(inArray(academic_year_rollovers.institution_id, institutionIds));
    await db.delete(assignments)
      .where(inArray(assignments.institution_id, institutionIds));
    await db.delete(teaching_assignments)
      .where(inArray(teaching_assignments.institution_id, institutionIds));
    await db.delete(offering_enrollments)
      .where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments)
      .where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(subject_offerings)
      .where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts)
      .where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms)
      .where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_levels)
      .where(inArray(academic_levels.institution_id, institutionIds));
    await db.delete(academic_programs)
      .where(inArray(academic_programs.institution_id, institutionIds));
    await db.delete(academic_years)
      .where(inArray(academic_years.institution_id, institutionIds));
    await db.transaction(async (tx) => {
      await tx.delete(audit_logs).where(inArray(audit_logs.institution_id, institutionIds));
    });
    const memberships = await db
      .select({ id: institution_memberships.id, userId: institution_memberships.user_id })
      .from(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    await db.delete(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    if (memberships.length > 0) {
      await db.delete(application_users)
        .where(inArray(application_users.id, memberships.map((membership) => membership.userId)));
    }
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  await closeTestDb();
});

describe("academic year rollover live PostgreSQL regression", () => {
  it("prevents archiving the current year and shrinking it past existing terms", async () => {
    const context = await createContext("Year boundaries");

    await expect(academicYearService.updateAcademicYear(
      context.sourceYear.id,
      context.institutionId,
      { status: "archived" },
      context.actor,
    )).rejects.toMatchObject({ code: "ACADEMIC_YEAR_CURRENT_CANNOT_ARCHIVE" });
    await expect(academicYearService.updateAcademicYear(
      context.sourceYear.id,
      context.institutionId,
      { end_date: "2025-12-31" },
      context.actor,
    )).rejects.toMatchObject({ code: "ACADEMIC_YEAR_TERM_DATE_CONFLICT" });

    const [year] = await db.select().from(academic_years)
      .where(eq(academic_years.id, context.sourceYear.id));
    expect(year).toMatchObject({
      end_date: "2026-06-30",
      status: "active",
      lifecycle_status: "current",
    });
  });

  it("prevents moving a term after an offering is linked", async () => {
    const context = await createContext("Historical term");

    await expect(academicTermService.updateAcademicTerm(
      context.sourceTerm.id,
      context.institutionId,
      { academicYearId: context.destinationYear.id },
      context.actor,
    )).rejects.toMatchObject({ code: "ACADEMIC_TERM_YEAR_IN_USE" });
    const [term] = await db.select().from(academic_terms)
      .where(eq(academic_terms.id, context.sourceTerm.id));
    expect(term!.academic_year_id).toBe(context.sourceYear.id);
  });

  it("serializes overlapping active term creation within one academic year", async () => {
    const context = await createContext("Term concurrency");
    const [year] = await db.insert(academic_years).values({
      institution_id: context.institutionId,
      name: "2027-2028",
      start_date: "2027-09-01",
      end_date: "2028-06-30",
      status: "active",
      lifecycle_status: "upcoming",
    }).returning();

    const attempts = await Promise.allSettled([
      academicTermService.createAcademicTerm({
        academicYearId: year!.id,
        sequence: 1,
        name: "First overlapping term",
        startDate: "2027-09-01",
        endDate: "2027-12-20",
      }, context.institutionId, context.actor),
      academicTermService.createAcademicTerm({
        academicYearId: year!.id,
        sequence: 2,
        name: "Second overlapping term",
        startDate: "2027-10-01",
        endDate: "2028-01-20",
      }, context.institutionId, context.actor),
    ]);

    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    const rejected = attempts.find((attempt) => attempt.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      expect(rejected.reason).toMatchObject({ code: "ACADEMIC_TERM_OVERLAP" });
    }
    expect(await db.select().from(academic_terms)
      .where(eq(academic_terms.academic_year_id, year!.id))).toHaveLength(1);
  });

  it("prevents changing offering cohort after assignments exist", async () => {
    const context = await createContext("Historical offering");
    const [otherCohort] = await db.insert(academic_cohorts).values({
      institution_id: context.institutionId,
      academic_year_id: context.sourceYear.id,
      academic_program_id: context.program.id,
      academic_level_id: context.levelOne.id,
      name: "Other delivery cohort",
    }).returning();
    await db.insert(assignments).values({
      institution_id: context.institutionId,
      subject_offering_id: context.sourceOffering.id,
      title: "Existing assignment",
      created_by_membership_id: context.actor.actorMembershipId!,
      updated_by_membership_id: context.actor.actorMembershipId!,
    });

    await expect(offeringService.update(
      context.sourceOffering.id,
      context.institutionId,
      { academic_cohort_id: otherCohort!.id },
      context.actor,
    )).rejects.toMatchObject({ code: "SUBJECT_OFFERING_HISTORY_IN_USE" });
    const [offering] = await db.select().from(subject_offerings)
      .where(eq(subject_offerings.id, context.sourceOffering.id));
    expect(offering!.academic_cohort_id).toBe(context.sourceCohort.id);
  });

  it("rejects tenant A program with tenant B level", async () => {
    const contextA = await createContext("Parent A");
    const contextB = await createContext("Level B");

    await expect(cohortService.createAcademicCohort(
      {
        academic_year_id: contextA.sourceYear.id,
        academic_program_id: contextA.program.id,
        academic_level_id: contextB.levelOne.id,
        name: "Cross-tenant cohort",
      },
      contextA.institutionId,
      contextA.actor,
    )).rejects.toBeInstanceOf(AcademicLevelNotFoundError);
    expect(await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.name, "Cross-tenant cohort"))).toHaveLength(0);
  });

  it("prevents moving a cohort to a different year after an offering is linked", async () => {
    const context = await createContext("Historical cohort");

    await expect(cohortService.updateAcademicCohort(
      context.sourceCohort.id,
      context.institutionId,
      { academic_year_id: context.destinationYear.id },
      context.actor,
    )).rejects.toMatchObject({ code: "ACADEMIC_COHORT_STRUCTURE_IN_USE" });
    const [cohort] = await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.id, context.sourceCohort.id));
    expect(cohort!.academic_year_id).toBe(context.sourceYear.id);
  });

  it("rejects tenant A offering with tenant B subject", async () => {
    const contextA = await createContext("Offering A");
    const contextB = await createContext("Subject B");

    await expect(offeringService.create({
      institution_id: contextA.institutionId,
      subject_id: contextB.subject.id,
      academic_term_id: contextA.sourceTerm.id,
      academic_cohort_id: contextA.sourceCohort.id,
    }, contextA.actor)).rejects.toBeInstanceOf(SubjectNotFoundError);
    expect(await db.select().from(subject_offerings)
      .where(eq(subject_offerings.subject_id, contextB.subject.id))).toHaveLength(1);
  });

  it("rejects a tenant B student membership in a tenant A academic enrollment", async () => {
    const contextA = await createContext("Enrollment A");
    const contextB = await createContext("Membership B");
    const [membershipB] = await db.select().from(institution_memberships)
      .where(eq(institution_memberships.institution_id, contextB.institutionId));

    await expect(academicEnrollmentService.createAcademicEnrollment(
      {
        institutionMembershipId: membershipB!.id,
        academicCohortId: contextA.sourceCohort.id,
      },
      contextA.institutionId,
      contextA.actor,
    )).rejects.toBeInstanceOf(InstitutionMembershipNotFoundError);
    expect(await db.select().from(academic_enrollments)
      .where(eq(academic_enrollments.institution_membership_id, membershipB!.id))).toHaveLength(0);
  });

  it("serializes same-year active enrollments for one membership", async () => {
    const context = await createContext("Enrollment concurrency");
    const [otherCohort] = await db.insert(academic_cohorts).values({
      institution_id: context.institutionId,
      academic_year_id: context.sourceYear.id,
      academic_program_id: context.program.id,
      academic_level_id: context.levelTwo.id,
      name: "Second same-year cohort",
    }).returning();

    const attempts = await Promise.allSettled([
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: context.actor.actorMembershipId!, academicCohortId: context.sourceCohort.id },
        context.institutionId,
        context.actor,
      ),
      academicEnrollmentService.createAcademicEnrollment(
        { institutionMembershipId: context.actor.actorMembershipId!, academicCohortId: otherCohort!.id },
        context.institutionId,
        context.actor,
      ),
    ]);

    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    const rejected = attempts.find((attempt) => attempt.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      expect(rejected.reason).toMatchObject({ code: "ACADEMIC_ENROLLMENT_ACTIVE_YEAR_CONFLICT" });
    }
    expect(await db.select().from(academic_enrollments)
      .where(eq(academic_enrollments.institution_id, context.institutionId))).toHaveLength(1);
  });

  it("rejects a tenant B teacher membership in a tenant A teaching assignment", async () => {
    const contextA = await createContext("Assignment A");
    const contextB = await createContext("Teacher B");
    const [membershipB] = await db.select().from(institution_memberships)
      .where(eq(institution_memberships.institution_id, contextB.institutionId));

    await expect(teachingAssignmentService.createTeachingAssignment(
      {
        institutionMembershipId: membershipB!.id,
        subjectOfferingId: contextA.sourceOffering.id,
      },
      contextA.institutionId,
      contextA.actor,
    )).rejects.toBeInstanceOf(InstitutionMembershipNotFoundError);
    expect(await db.select().from(teaching_assignments)
      .where(and(
        eq(teaching_assignments.institution_id, contextA.institutionId),
        eq(teaching_assignments.subject_offering_id, contextA.sourceOffering.id),
      ))).toHaveLength(0);
  });

  it("builds a deterministic read-only preview from persisted academic data", async () => {
    const context = await createContext("Preview");
    const first = await rolloverService.previewRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
    );
    const second = await rolloverService.previewRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
    );

    expect(first.previewHash).toMatch(/^[a-f0-9]{64}$/);
    expect(second.previewHash).toBe(first.previewHash);
    expect(first.blockers).toEqual([]);
    expect(first.cohortProgressions).toMatchObject([{
      sourceCohortId: context.sourceCohort.id,
      destinationAction: "progress",
      destinationLevelId: context.levelTwo.id,
    }]);
    expect(first.offeringCarryForwards).toMatchObject([{
      sourceOfferingId: context.sourceOffering.id,
      sourceSubjectName: `${"Preview"} Biology`,
      action: "create",
      destinationTermId: context.destinationTerm.id,
    }]);
    expect(first.summary).toEqual({
      cohortsToProgress: 1,
      cohortsToGraduate: 0,
      offeringsToCreate: 1,
      offeringsToReuse: 0,
    });
    expect(await db.select().from(academic_year_rollovers)
      .where(eq(academic_year_rollovers.institution_id, context.institutionId))).toHaveLength(0);
    expect(await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.academic_year_id, context.destinationYear.id))).toHaveLength(0);
  });

  it("rejects a destination year from another institution", async () => {
    const contextA = await createContext("Tenant A");
    const contextB = await createContext("Tenant B");
    await expect(rolloverService.previewRollover(
      contextA.institutionId,
      contextA.sourceYear.id,
      contextB.destinationYear.id,
      contextA.actor,
    )).rejects.toMatchObject({ code: "ACADEMIC_YEAR_NOT_FOUND" });
  });

  it("rejects a preview after its academic source changes", async () => {
    const context = await createContext("Stale");
    const preview = await rolloverService.previewRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
    );
    await db.update(academic_cohorts)
      .set({ name: "Changed after preview" })
      .where(eq(academic_cohorts.id, context.sourceCohort.id));

    await expect(rolloverService.executeRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
      preview.previewHash,
    )).rejects.toMatchObject({ code: "ROLLOVER_PLAN_STALE" });
    expect(await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.academic_year_id, context.destinationYear.id))).toHaveLength(0);
    expect(await db.select().from(academic_year_rollovers)
      .where(eq(academic_year_rollovers.institution_id, context.institutionId))).toHaveLength(0);
  });

  it("executes atomically, carries the source offering, and rejects repeat execution", async () => {
    const context = await createContext("Execute");
    const preview = await rolloverService.previewRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
    );
    const result = await rolloverService.executeRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
      preview.previewHash,
    );

    expect(result.status).toBe("completed");
    expect(result.summary).toEqual({
      cohortsProgressed: 1,
      cohortsGraduated: 0,
      offeringsCreated: 1,
      offeringsReused: 0,
    });
    const [sourceYear] = await db.select().from(academic_years)
      .where(eq(academic_years.id, context.sourceYear.id));
    const [destinationYear] = await db.select().from(academic_years)
      .where(eq(academic_years.id, context.destinationYear.id));
    expect(sourceYear!.lifecycle_status).toBe("closed");
    expect(destinationYear!.lifecycle_status).toBe("current");
    const [destinationCohort] = await db.select().from(academic_cohorts)
      .where(and(
        eq(academic_cohorts.institution_id, context.institutionId),
        eq(academic_cohorts.academic_year_id, context.destinationYear.id),
      ));
    expect(destinationCohort).toMatchObject({
      academic_program_id: context.program.id,
      academic_level_id: context.levelTwo.id,
      name: context.sourceCohort.name,
    });
    const [destinationOffering] = await db.select().from(subject_offerings)
      .where(and(
        eq(subject_offerings.institution_id, context.institutionId),
        eq(subject_offerings.academic_term_id, context.destinationTerm.id),
      ));
    expect(destinationOffering).toMatchObject({
      subject_id: context.subject.id,
      academic_cohort_id: destinationCohort!.id,
    });
    const [sourceCohort] = await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.id, context.sourceCohort.id));
    const [sourceOffering] = await db.select().from(subject_offerings)
      .where(eq(subject_offerings.id, context.sourceOffering.id));
    expect(sourceCohort).toMatchObject({
      academic_year_id: context.sourceYear.id,
      academic_program_id: context.program.id,
      academic_level_id: context.levelOne.id,
      status: "active",
    });
    expect(sourceOffering).toMatchObject({
      academic_term_id: context.sourceTerm.id,
      academic_cohort_id: context.sourceCohort.id,
    });
    const [rollover] = await db.select().from(academic_year_rollovers)
      .where(eq(academic_year_rollovers.id, result.rolloverId));
    expect(rollover!.status).toBe("completed");

    await expect(rolloverService.executeRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
      preview.previewHash,
    )).rejects.toMatchObject({ code: "ROLLOVER_ALREADY_COMPLETED" });
    expect(await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.academic_year_id, context.destinationYear.id))).toHaveLength(1);
  });

  it("archives a final-level source cohort without creating a replacement", async () => {
    const context = await createContext("Graduate");
    const [finalCohort] = await db.insert(academic_cohorts).values({
      institution_id: context.institutionId,
      academic_year_id: context.sourceYear.id,
      academic_program_id: context.program.id,
      academic_level_id: context.levelTwo.id,
      name: "Final-level cohort",
    }).returning();
    const preview = await rolloverService.previewRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
    );

    expect(preview.cohortProgressions).toHaveLength(2);
    expect(preview.cohortProgressions.find(
      (item) => item.sourceCohortId === context.sourceCohort.id,
    )).toMatchObject({ destinationAction: "progress" });
    expect(preview.cohortProgressions.find(
      (item) => item.sourceCohortId === finalCohort!.id,
    )).toMatchObject({ destinationAction: "graduate" });
    const result = await rolloverService.executeRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
      preview.previewHash,
    );

    expect(result.summary).toMatchObject({ cohortsGraduated: 1, cohortsProgressed: 1 });
    const [archived] = await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.id, finalCohort!.id));
    expect(archived!.status).toBe("archived");
    expect(await db.select().from(academic_cohorts)
      .where(and(
        eq(academic_cohorts.academic_year_id, context.destinationYear.id),
        eq(academic_cohorts.name, "Final-level cohort"),
      ))).toHaveLength(0);
  });

  it("rolls back all domain writes when the audit append fails", async () => {
    const context = await createContext("Rollback");
    const preview = await rolloverService.previewRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
    );
    vi.mocked(appendAuditEvent).mockRejectedValueOnce(new Error("simulated audit failure"));

    await expect(rolloverService.executeRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
      preview.previewHash,
    )).rejects.toThrow("simulated audit failure");
    const [sourceYear] = await db.select().from(academic_years)
      .where(eq(academic_years.id, context.sourceYear.id));
    const [destinationYear] = await db.select().from(academic_years)
      .where(eq(academic_years.id, context.destinationYear.id));
    expect(sourceYear!.lifecycle_status).toBe("current");
    expect(destinationYear!.lifecycle_status).toBe("upcoming");
    expect(await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.academic_year_id, context.destinationYear.id))).toHaveLength(0);
    expect(await db.select().from(subject_offerings)
      .where(eq(subject_offerings.academic_term_id, context.destinationTerm.id))).toHaveLength(0);
    expect(await db.select().from(academic_year_rollovers)
      .where(eq(academic_year_rollovers.institution_id, context.institutionId))).toHaveLength(0);
  });

  it("serializes concurrent attempts so only one rollover succeeds", async () => {
    const context = await createContext("Concurrent");
    const preview = await rolloverService.previewRollover(
      context.institutionId,
      context.sourceYear.id,
      context.destinationYear.id,
      context.actor,
    );
    const attempts = await Promise.allSettled([
      rolloverService.executeRollover(
        context.institutionId,
        context.sourceYear.id,
        context.destinationYear.id,
        context.actor,
        preview.previewHash,
      ),
      rolloverService.executeRollover(
        context.institutionId,
        context.sourceYear.id,
        context.destinationYear.id,
        context.actor,
        preview.previewHash,
      ),
    ]);

    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    const rejected = attempts.find((attempt) => attempt.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      // The losing call is serialized either after the winner committed
      // (already-completed row) or after the winner changed the plan inputs
      // (stale preview). Both are valid single-winner outcomes.
      expect(["ROLLOVER_ALREADY_COMPLETED", "ROLLOVER_PLAN_STALE"]).toContain(
        (rejected.reason as { code?: string }).code,
      );
    }
    expect(await db.select().from(academic_year_rollovers)
      .where(eq(academic_year_rollovers.institution_id, context.institutionId))).toHaveLength(1);
    expect(await db.select().from(academic_cohorts)
      .where(eq(academic_cohorts.academic_year_id, context.destinationYear.id))).toHaveLength(1);
  }, 30000);
});
