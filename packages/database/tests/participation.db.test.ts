/**
 * Academic Participation — database integration tests.
 *
 * Tests real PostgreSQL behavior for academic_enrollments, offering_enrollments,
 * teaching_assignments and the institution_memberships tenant candidate key.
 *
 * Each test creates its own fresh memberships/cohorts so unique-constraint
 * state never leaks between tests.
 *
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import {
  closeTestDb,
  getTestDb,
  randomUuid,
  withPostgresDriverError,
} from "./helpers.js";
import { institutions } from "../src/schema/institutions.js";
import { application_users } from "../src/schema/application-users.js";
import { institution_memberships } from "../src/schema/institution-memberships.js";
import { academic_years } from "../src/schema/academic-years.js";
import { academic_terms } from "../src/schema/academic-terms.js";
import { academic_cohorts } from "../src/schema/academic-cohorts.js";
import { subjects } from "../src/schema/subjects.js";
import { subject_offerings } from "../src/schema/subject-offerings.js";
import { academic_enrollments } from "../src/schema/academic-enrollments.js";
import { offering_enrollments } from "../src/schema/offering-enrollments.js";
import { teaching_assignments } from "../src/schema/teaching-assignments.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

const instIds: string[] = [];
const userIds: string[] = [];
const membershipIds: string[] = [];
const yearIds: string[] = [];
const termIds: string[] = [];
const cohortIds: string[] = [];
const subjectIds: string[] = [];
const offeringIds: string[] = [];

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  if (instIds.length) {
    // Reverse dependency order, scoped strictly to fixture institutions.
    await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, instIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, instIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, instIds));
    if (offeringIds.length) await db.delete(subject_offerings).where(inArray(subject_offerings.id, offeringIds));
    if (subjectIds.length) await db.delete(subjects).where(inArray(subjects.id, subjectIds));
    if (cohortIds.length) await db.delete(academic_cohorts).where(inArray(academic_cohorts.id, cohortIds));
    if (termIds.length) await db.delete(academic_terms).where(inArray(academic_terms.id, termIds));
    if (yearIds.length) await db.delete(academic_years).where(inArray(academic_years.id, yearIds));
  }
  if (membershipIds.length) await db.delete(institution_memberships).where(inArray(institution_memberships.id, membershipIds));
  if (userIds.length) await db.delete(application_users).where(inArray(application_users.id, userIds));
  if (instIds.length) await db.delete(institutions).where(inArray(institutions.id, instIds));
  await closeTestDb();
});

async function createInstitution(name: string): Promise<string> {
  const [row] = await db
    .insert(institutions)
    .values({ name, slug: `part-${randomUuid().slice(0, 8)}` })
    .returning();
  instIds.push(row.id);
  return row.id;
}

async function createMembership(institutionId: string): Promise<string> {
  const [user] = await db
    .insert(application_users)
    .values({ email: `part-${randomUuid().slice(0, 8)}@test.example.com` })
    .returning();
  userIds.push(user.id);

  const [row] = await db
    .insert(institution_memberships)
    .values({ user_id: user.id, institution_id: institutionId })
    .returning();
  membershipIds.push(row.id);
  return row.id;
}

async function createYear(institutionId: string): Promise<string> {
  const [row] = await db
    .insert(academic_years)
    .values({
      institution_id: institutionId,
      name: `Year-${randomUuid().slice(0, 6)}`,
      start_date: "2025-09-01",
      end_date: "2026-06-30",
    })
    .returning();
  yearIds.push(row.id);
  return row.id;
}

async function createTerm(institutionId: string, yearId: string, sequence = 1): Promise<string> {
  const [row] = await db
    .insert(academic_terms)
    .values({
      institution_id: institutionId,
      academic_year_id: yearId,
      sequence,
      name: `Term-${randomUuid().slice(0, 6)}`,
      start_date: "2025-09-01",
      end_date: "2025-12-20",
    })
    .returning();
  termIds.push(row.id);
  return row.id;
}

async function createCohort(institutionId: string, yearId: string): Promise<string> {
  const [row] = await db
    .insert(academic_cohorts)
    .values({ institution_id: institutionId, academic_year_id: yearId, name: `Cohort-${randomUuid().slice(0, 8)}` })
    .returning();
  cohortIds.push(row.id);
  return row.id;
}

async function createSubject(institutionId: string): Promise<string> {
  const [row] = await db
    .insert(subjects)
    .values({ institution_id: institutionId, name: `Subject-${randomUuid().slice(0, 6)}` })
    .returning();
  subjectIds.push(row.id);
  return row.id;
}

async function createOffering(
  institutionId: string,
  subjectId: string,
  termId: string,
  cohortId: string,
): Promise<string> {
  const [row] = await db
    .insert(subject_offerings)
    .values({ institution_id: institutionId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId })
    .returning();
  offeringIds.push(row.id);
  return row.id;
}

/** Fresh enrollment with its own membership + cohort pair (guaranteed unique). */
async function createEnrollment(
  institutionId: string,
  yearId: string,
  status?: "active" | "completed" | "withdrawn",
): Promise<{ id: string; membershipId: string; cohortId: string }> {
  const membershipId = await createMembership(institutionId);
  const cohortId = await createCohort(institutionId, yearId);
  const [row] = await db
    .insert(academic_enrollments)
    .values({ institution_id: institutionId, institution_membership_id: membershipId, academic_cohort_id: cohortId, status })
    .returning();
  return { id: row.id, membershipId, cohortId };
}

describe("Participation schema", () => {
  let instA: string;
  let instB: string;

  // Shared Institution A structural fixtures
  let yearA: string;
  let termA: string;
  let cohortA1: string;
  let subjectA: string;
  let offeringA: string;

  // Shared Institution B structural fixtures
  let yearB: string;
  let termB: string;
  let cohortB1: string;
  let subjectB: string;
  let offeringB: string;

  beforeAll(async () => {
    instA = await createInstitution("Participation A");
    instB = await createInstitution("Participation B");

    yearA = await createYear(instA);
    termA = await createTerm(instA, yearA);
    cohortA1 = await createCohort(instA, yearA);
    subjectA = await createSubject(instA);
    offeringA = await createOffering(instA, subjectA, termA, cohortA1);

    yearB = await createYear(instB);
    termB = await createTerm(instB, yearB);
    cohortB1 = await createCohort(instB, yearB);
    subjectB = await createSubject(instB);
    offeringB = await createOffering(instB, subjectB, termB, cohortB1);
  });

  it("inserts and reads an academic enrollment round-trip", async () => {
    const membershipId = await createMembership(instA);
    const [row] = await db
      .insert(academic_enrollments)
      .values({ institution_id: instA, institution_membership_id: membershipId, academic_cohort_id: cohortA1 })
      .returning();

    expect(row.status).toBe("active");
    const [fetched] = await db.select().from(academic_enrollments).where(eq(academic_enrollments.id, row.id));
    expect(fetched.institution_membership_id).toBe(membershipId);
  });

  it("inserts and reads an offering enrollment with valid ownership round-trip", async () => {
    const enr = await createEnrollment(instA, yearA);

    const [oeRow] = await db
      .insert(offering_enrollments)
      .values({
        institution_id: instA,
        academic_enrollment_id: enr.id,
        institution_membership_id: enr.membershipId,
        subject_offering_id: offeringA,
      })
      .returning();
    expect(oeRow.status).toBe("active");

    const [fetched] = await db.select().from(offering_enrollments).where(eq(offering_enrollments.id, oeRow.id));
    expect(fetched.academic_enrollment_id).toBe(enr.id);
  });

  it("inserts and reads a teaching assignment round-trip", async () => {
    const membershipId = await createMembership(instA);
    const [row] = await db
      .insert(teaching_assignments)
      .values({ institution_id: instA, institution_membership_id: membershipId, subject_offering_id: offeringA })
      .returning();
    const [fetched] = await db.select().from(teaching_assignments).where(eq(teaching_assignments.id, row.id));
    expect(fetched.subject_offering_id).toBe(offeringA);
  });

  it("rejects cross-tenant cohort in academic enrollment (A membership + B cohort)", async () => {
    const membershipId = await createMembership(instA);
    await expect(
      withPostgresDriverError(
        db
          .insert(academic_enrollments)
          .values({ institution_id: instA, institution_membership_id: membershipId, academic_cohort_id: cohortB1 }),
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("rejects foreign membership used in A-context academic enrollment", async () => {
    const foreignMembershipId = await createMembership(instB);
    await expect(
      withPostgresDriverError(
        db
          .insert(academic_enrollments)
          .values({ institution_id: instA, institution_membership_id: foreignMembershipId, academic_cohort_id: cohortA1 }),
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("CRITICAL: rejects same-tenant ownership mismatch (E belongs to M1, claims M2)", async () => {
    const enr = await createEnrollment(instA, yearA);
    const otherMembershipId = await createMembership(instA);

    await expect(
      withPostgresDriverError(
        db.insert(offering_enrollments).values({
          institution_id: instA,
          academic_enrollment_id: enr.id,
          institution_membership_id: otherMembershipId,
          subject_offering_id: offeringA,
        }),
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("accepts valid ownership combination (E belongs to M, claims same M)", async () => {
    const enr = await createEnrollment(instA, yearA);

    const [row] = await db
      .insert(offering_enrollments)
      .values({
        institution_id: instA,
        academic_enrollment_id: enr.id,
        institution_membership_id: enr.membershipId,
        subject_offering_id: offeringA,
      })
      .returning();
    expect(row.id).toBeDefined();
  });

  it("rejects offering enrollment referencing foreign (B) academic enrollment from A context", async () => {
    const enrB = await createEnrollment(instB, yearB);

    await expect(
      withPostgresDriverError(
        db.insert(offering_enrollments).values({
          institution_id: instA,
          academic_enrollment_id: enrB.id,
          institution_membership_id: enrB.membershipId,
          subject_offering_id: offeringA,
        }),
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("rejects offering enrollment pairing A enrollment with B subject offering", async () => {
    const enr = await createEnrollment(instA, yearA);

    await expect(
      withPostgresDriverError(
        db.insert(offering_enrollments).values({
          institution_id: instA,
          academic_enrollment_id: enr.id,
          institution_membership_id: enr.membershipId,
          subject_offering_id: offeringB,
        }),
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("rejects teaching assignment pairing A membership with B subject offering", async () => {
    const membershipId = await createMembership(instA);
    await expect(
      withPostgresDriverError(
        db
          .insert(teaching_assignments)
          .values({ institution_id: instA, institution_membership_id: membershipId, subject_offering_id: offeringB }),
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("rejects teaching assignment using foreign (B) membership in A context", async () => {
    const foreignMembershipId = await createMembership(instB);
    await expect(
      withPostgresDriverError(
        db
          .insert(teaching_assignments)
          .values({ institution_id: instA, institution_membership_id: foreignMembershipId, subject_offering_id: offeringA }),
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  it("blocks duplicate academic enrollment of one membership in one cohort (23505)", async () => {
    const membershipId = await createMembership(instA);
    const values = { institution_id: instA, institution_membership_id: membershipId, academic_cohort_id: cohortA1 };
    await db.insert(academic_enrollments).values(values);

    await expect(withPostgresDriverError(db.insert(academic_enrollments).values(values))).rejects.toMatchObject({ code: "23505" });
  });

  it("blocks duplicate offering enrollment of one membership in one offering (23505)", async () => {
    const enr = await createEnrollment(instA, yearA);
    const oeValues = {
      institution_id: instA,
      academic_enrollment_id: enr.id,
      institution_membership_id: enr.membershipId,
      subject_offering_id: offeringA,
    };
    await db.insert(offering_enrollments).values(oeValues);

    await expect(withPostgresDriverError(db.insert(offering_enrollments).values(oeValues))).rejects.toMatchObject({ code: "23505" });
  });

  it("blocks duplicate teaching assignment of one membership to one offering (23505)", async () => {
    const membershipId = await createMembership(instA);
    const taValues = { institution_id: instA, institution_membership_id: membershipId, subject_offering_id: offeringA };
    await db.insert(teaching_assignments).values(taValues);

    await expect(withPostgresDriverError(db.insert(teaching_assignments).values(taValues))).rejects.toMatchObject({ code: "23505" });
  });

  it("allows same membership enrolled in different cohorts of the same year", async () => {
    const membershipId = await createMembership(instA);
    const cohortA2 = await createCohort(instA, yearA);

    const [e1] = await db
      .insert(academic_enrollments)
      .values({ institution_id: instA, institution_membership_id: membershipId, academic_cohort_id: cohortA1 })
      .returning();
    const [e2] = await db
      .insert(academic_enrollments)
      .values({ institution_id: instA, institution_membership_id: membershipId, academic_cohort_id: cohortA2 })
      .returning();

    expect(e1.id).not.toBe(e2.id);
    expect(e1.academic_cohort_id).toBe(cohortA1);
    expect(e2.academic_cohort_id).toBe(cohortA2);
  });

  it("supports multiple teachers on the same offering", async () => {
    const teacher1 = await createMembership(instA);
    const teacher2 = await createMembership(instA);

    const t1 = await db
      .insert(teaching_assignments)
      .values({ institution_id: instA, institution_membership_id: teacher1, subject_offering_id: offeringA })
      .returning();
    const t2 = await db
      .insert(teaching_assignments)
      .values({ institution_id: instA, institution_membership_id: teacher2, subject_offering_id: offeringA })
      .returning();

    expect(t1[0].id).not.toBe(t2[0].id);
  });

  it("academic enrollment defaults status to active and accepts completed", async () => {
    const membershipId = await createMembership(instA);
    const [enr] = await db
      .insert(academic_enrollments)
      .values({ institution_id: instA, institution_membership_id: membershipId, academic_cohort_id: cohortA1 })
      .returning();
    expect(enr.status).toBe("active");

    const completedEnr = await createEnrollment(instA, yearA, "completed");
    const [fetched] = await db.select().from(academic_enrollments).where(eq(academic_enrollments.id, completedEnr.id));
    expect(fetched.status).toBe("completed");
  });

  it("academic enrollment rejects invalid status with CHECK violation (23514)", async () => {
    const membershipId = await createMembership(instA);
    await expect(
      withPostgresDriverError(
        db
          .insert(academic_enrollments)
          .values({
            institution_id: instA,
            institution_membership_id: membershipId,
            academic_cohort_id: cohortA1,
            status: "suspended",
          }),
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("offering enrollment defaults status to active and accepts withdrawn", async () => {
    const enr = await createEnrollment(instA, yearA);
    const termA2 = await createTerm(instA, yearA, 2);
    const subjectA2 = await createSubject(instA);
    const cohortA2 = await createCohort(instA, yearA);
    const offeringA2 = await createOffering(instA, subjectA2, termA2, cohortA2);

    const [oe] = await db
      .insert(offering_enrollments)
      .values({
        institution_id: instA,
        academic_enrollment_id: enr.id,
        institution_membership_id: enr.membershipId,
        subject_offering_id: offeringA,
      })
      .returning();
    expect(oe.status).toBe("active");

    const [withdrawn] = await db
      .insert(offering_enrollments)
      .values({
        institution_id: instA,
        academic_enrollment_id: enr.id,
        institution_membership_id: enr.membershipId,
        subject_offering_id: offeringA2,
        status: "withdrawn",
      })
      .returning();
    expect(withdrawn.status).toBe("withdrawn");
  });

  it("offering enrollment rejects invalid status with CHECK violation (23514)", async () => {
    const enr = await createEnrollment(instA, yearA);

    await expect(
      withPostgresDriverError(
        db.insert(offering_enrollments).values({
          institution_id: instA,
          academic_enrollment_id: enr.id,
          institution_membership_id: enr.membershipId,
          subject_offering_id: offeringA,
          status: "archived",
        }),
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("RESTRICT: cannot delete membership referenced by an academic enrollment (23001/23503)", async () => {
    const enr = await createEnrollment(instA, yearA);

    await expect(
      withPostgresDriverError(
        db.delete(institution_memberships).where(eq(institution_memberships.id, enr.membershipId)),
      ),
    ).rejects.toMatchObject({ code: expect.stringMatching(/^(23001|23503)$/) });
  });

  it("RESTRICT: cannot delete cohort referenced by an academic enrollment (23001/23503)", async () => {
    const enr = await createEnrollment(instA, yearA);

    await expect(
      withPostgresDriverError(
        db.delete(academic_cohorts).where(eq(academic_cohorts.id, enr.cohortId)),
      ),
    ).rejects.toMatchObject({ code: expect.stringMatching(/^(23001|23503)$/) });
  });

  it("RESTRICT: cannot delete academic enrollment referenced by an offering enrollment (23001/23503)", async () => {
    const enr = await createEnrollment(instA, yearA);
    await db.insert(offering_enrollments).values({
      institution_id: instA,
      academic_enrollment_id: enr.id,
      institution_membership_id: enr.membershipId,
      subject_offering_id: offeringA,
    });

    await expect(
      withPostgresDriverError(
        db.delete(academic_enrollments).where(eq(academic_enrollments.id, enr.id)),
      ),
    ).rejects.toMatchObject({ code: expect.stringMatching(/^(23001|23503)$/) });
  });

  it("RESTRICT: cannot delete subject offering referenced by an offering enrollment (23001/23503)", async () => {
    const enr = await createEnrollment(instA, yearA);
    await db.insert(offering_enrollments).values({
      institution_id: instA,
      academic_enrollment_id: enr.id,
      institution_membership_id: enr.membershipId,
      subject_offering_id: offeringA,
    });

    await expect(
      withPostgresDriverError(
        db.delete(subject_offerings).where(eq(subject_offerings.id, offeringA)),
      ),
    ).rejects.toMatchObject({ code: expect.stringMatching(/^(23001|23503)$/) });
  });

  it("RESTRICT: cannot delete subject offering referenced by a teaching assignment (23001/23503)", async () => {
    const teacherB = await createMembership(instB);
    await db
      .insert(teaching_assignments)
      .values({ institution_id: instB, institution_membership_id: teacherB, subject_offering_id: offeringB });

    await expect(
      withPostgresDriverError(
        db.delete(subject_offerings).where(eq(subject_offerings.id, offeringB)),
      ),
    ).rejects.toMatchObject({ code: expect.stringMatching(/^(23001|23503)$/) });
  });

  it("RESTRICT: cannot delete institution referenced by participation rows (23001/23503)", async () => {
    const enr = await createEnrollment(instA, yearA);
    expect(enr.id).toBeDefined();

    await expect(
      withPostgresDriverError(
        db.delete(institutions).where(eq(institutions.id, instA)),
      ),
    ).rejects.toMatchObject({ code: expect.stringMatching(/^(23001|23503)$/) });
  });

  it("institution_memberships exposes UNIQUE(institution_id, id) candidate key", async () => {
    const raw: unknown = await db.execute(
      sql`SELECT indexname FROM pg_indexes WHERE tablename = 'institution_memberships'`,
    );
    const rows =
      (raw as { rows?: { indexname: string }[] }).rows ?? (raw as unknown as { indexname: string }[]);
    const names = rows.map((r) => r.indexname);
    expect(names).toContain("institution_memberships_institution_id_unique");
  });
});
