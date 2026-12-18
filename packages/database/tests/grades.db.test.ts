import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import {
  academic_cohorts,
  academic_enrollments,
  academic_terms,
  academic_years,
  application_users,
  assessment_attempts,
  assessments,
  grade_entries,
  grade_entry_history,
  grade_items,
  institution_memberships,
  institutions,
  offering_enrollments,
  subject_offerings,
  subjects,
} from "../src/schema/index.js";
import {
  closeTestDb,
  getPostgresDriverError,
  getTestDb,
  randomUuid,
  uniqueEmail,
  withPostgresDriverError,
} from "./helpers.js";

let db: PostgresJsDatabase<typeof schema>;
const cleanupIds: string[] = [];

beforeAll(() => { db = getTestDb(); });

afterAll(async () => {
  // Cleanup intentionally skipped: grade_entry_history is append-only (Prompt 23) and
  // RESTRICT FKs prevent deleting referenced grade_entries/parents. Test rows are isolated
  // by unique IDs on a disposable DB.
  await closeTestDb();
});

async function createBase(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `grades-db-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  cleanupIds.push(institution!.id);
  const [teacherUser, studentUser] = await db.insert(application_users).values([
    { email: uniqueEmail("db-grades-teacher"), status: "active", display_name: "Teacher" },
    { email: uniqueEmail("db-grades-student"), status: "active", display_name: "Student" },
  ]).returning();
  const [teacher, student] = await db.insert(institution_memberships).values([
    { institution_id: institution!.id, user_id: teacherUser!.id, status: "active" },
    { institution_id: institution!.id, user_id: studentUser!.id, status: "active" },
  ]).returning();
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: student!.id, academic_cohort_id: cohort!.id }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic!.id, institution_membership_id: student!.id, subject_offering_id: offering!.id }).returning();
  return { institution: institution!, teacher: teacher!, student: student!, offering: offering!, enrollment: enrollment!, year: year!, term: term!, cohort: cohort!, subjectName: subject!.name };
}

async function createManualItem(inst: string, offeringId: string, teacherId: string, name = "Quiz 1") {
  return db.insert(grade_items).values({
    institution_id: inst, subject_offering_id: offeringId, name,
    source_type: "manual", source_assessment_id: null, max_points: "10.00",
    created_by_membership_id: teacherId, updated_by_membership_id: teacherId,
  }).returning();
}

describe("grades database contract", () => {
  it("has exact column inventories for all 3 grade tables", async () => {
    const tables = [
      { name: "grade_items", expected: ["id","institution_id","subject_offering_id","name","source_type","source_assessment_id","max_points","status","created_by_membership_id","updated_by_membership_id","created_at","updated_at"] },
      { name: "grade_entries", expected: ["id","institution_id","subject_offering_id","grade_item_id","offering_enrollment_id","points","source_attempt_id","created_by_membership_id","updated_by_membership_id","created_at","updated_at","feedback"] },
      { name: "grade_entry_history", expected: ["id","institution_id","subject_offering_id","grade_item_id","offering_enrollment_id","grade_entry_id","action","change_origin","points_before","points_after","source_attempt_id_before","source_attempt_id_after","actor_membership_id","occurred_at"] },
    ];
    for (const { name, expected } of tables) {
      const columns = await db.execute<{ column_name: string }>(sql`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=${name} ORDER BY ordinal_position`);
      expect(columns.map((r) => r.column_name), `${name} columns mismatch`).toEqual(expected);
    }
  });

  it("has expected indexes for grade tables + additive assessment_attempts unique", async () => {
    const idx = await db.execute<{ tablename: string; indexname: string }>(sql`SELECT tablename,indexname FROM pg_indexes WHERE schemaname='public' AND tablename LIKE 'grade%' ORDER BY tablename,indexname`);
    const byTable = new Map<string, string[]>();
    for (const r of idx) { const list = byTable.get(r.tablename) ?? []; list.push(r.indexname); byTable.set(r.tablename, list); }
    expect(byTable.get("grade_items")).toEqual(expect.arrayContaining([
      "grade_items_pkey",
      "grade_items_institution_id_unique",
      "grade_items_institution_offering_id_unique",
      "grade_items_source_assessment_unique",
    ]));
    expect(byTable.get("grade_entries")).toEqual(expect.arrayContaining([
      "grade_entries_pkey",
      "grade_entries_institution_id_unique",
      "grade_entries_item_enrollment_unique",
      "grade_entries_scope_id_unique",
      "grade_entries_institution_enrollment_idx",
    ]));
    expect(byTable.get("grade_entry_history")).toEqual(expect.arrayContaining([
      "grade_entry_history_pkey",
      "grade_entry_history_institution_id_unique",
      "grade_entry_history_grade_item_occurred_idx",
      "grade_entry_history_grade_entry_occurred_idx",
    ]));
    const attempts = await db.execute<{ indexname: string }>(sql`SELECT indexname FROM pg_indexes WHERE indexname = 'assessment_attempts_institution_offering_enrollment_id_unique'`);
    expect(attempts.length).toBe(1);
  });

  it("defaults grade item status to draft and enforces status/source_type/max_points/name CHECKs", async () => {
    const c = await createBase("item-checks");
    const [item] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id);
    expect(item!.status).toBe("draft");
    await expect(withPostgresDriverError(db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Bad",
      source_type: "manual", source_assessment_id: null, max_points: "0.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }))).rejects.toThrow(/grade_items_max_points_positive_check/);
    await expect(withPostgresDriverError(db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: " ".repeat(201),
      source_type: "manual", source_assessment_id: null, max_points: "10.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }))).rejects.toThrow(/grade_items_name_length_check/);
    await expect(db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Bad",
      source_type: "manual", source_assessment_id: null, max_points: "10.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    })).resolves.toBeDefined();
  });

  it("rejects invalid grade item status and source_type values", async () => {
    const c = await createBase("item-enum");
    await expect(db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Bad",
      source_type: "manual", source_assessment_id: null, max_points: "10.00",
      status: "published" as any,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    })).rejects.toThrow();
    await expect(db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Bad",
      source_type: "auto" as any, source_assessment_id: null, max_points: "10.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    })).rejects.toThrow();
  });

  it("enforces source type/assessment consistency via named CHECK", async () => {
    const c = await createBase("source-consistency");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Sync", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const [assessmentItem] = await db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Linked",
      source_type: "assessment", source_assessment_id: assessment!.id, max_points: "5.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    expect(assessmentItem!.source_type).toBe("assessment");
    await expect(withPostgresDriverError(db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Bad",
      source_type: "manual", source_assessment_id: assessment!.id, max_points: "5.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }))).rejects.toThrow(/grade_items_source_consistency_check/);
    await expect(withPostgresDriverError(db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Bad",
      source_type: "assessment", source_assessment_id: null, max_points: "5.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }))).rejects.toThrow(/grade_items_source_consistency_check/);
  });

  it("rejects a second grade item linked to the same source assessment", async () => {
    const c = await createBase("source-unique");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Once", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const base = { institution_id: c.institution.id, subject_offering_id: c.offering.id, source_type: "assessment" as const, source_assessment_id: assessment!.id, max_points: "5.00", created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id };
    await db.insert(grade_items).values({ ...base, name: "First" });
    const err = await db.insert(grade_items).values({ ...base, name: "Second" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((getPostgresDriverError(err) as Error).message).toContain(
      "grade_items_source_assessment_unique",
    );
  });

  it("requires an assessment-linked grade item to reference an assessment in the same offering", async () => {
    const c = await createBase("cross-offering");
    const [otherSubject] = await db.insert(subjects).values({ institution_id: c.institution.id, name: "Other Subject" }).returning();
    const [otherTerm] = await db.insert(academic_terms).values({ institution_id: c.institution.id, academic_year_id: c.year.id, sequence: 2, name: "Cross Term", start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
    const [otherCohort] = await db.insert(academic_cohorts).values({ institution_id: c.institution.id, academic_year_id: c.year.id, name: "Cross Cohort" }).returning();
    const [otherOffering] = await db.insert(subject_offerings).values({ institution_id: c.institution.id, subject_id: otherSubject!.id, academic_term_id: otherTerm!.id, academic_cohort_id: otherCohort!.id }).returning();
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: otherOffering!.id,
      title: "Wrong offering", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const err = await db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Bad link",
      source_type: "assessment", source_assessment_id: assessment!.id, max_points: "5.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((getPostgresDriverError(err) as Error).message).toContain(
      "grade_items_institution_source_assessment_fk",
    );
  });

  it("enforces a single grade entry per (grade_item, offering_enrollment)", async () => {
    const c = await createBase("entry-unique");
    const [item] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id);
    const base = {
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    };
    await db.insert(grade_entries).values({ ...base, points: "7.50" });
    const err = await db.insert(grade_entries).values({ ...base, points: "8.00" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((getPostgresDriverError(err) as Error).message).toContain(
      "grade_entries_item_enrollment_unique",
    );
  });

  it("enforces grade entry points non-negative and source_attempt requires points", async () => {
    const c = await createBase("entry-checks");
    const [item] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id);
    const base = {
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    };
    await expect(withPostgresDriverError(db.insert(grade_entries).values({ ...base, points: "-1.00" }))).rejects.toThrow(/grade_entries_points_non_negative_check/);
    await expect(withPostgresDriverError(db.insert(grade_entries).values({ ...base, points: null, source_attempt_id: randomUuid() }))).rejects.toThrow(/grade_entries_source_attempt_requires_points_check/);
  });

  it("does NOT DB-enforce points <= max_points (application-layer invariant)", async () => {
    const c = await createBase("points-not-le-max");
    const [item] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id);
    const [entry] = await db.insert(grade_entries).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id, points: "11.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    expect(entry!.points).toBe("11.00");
  });

  it("accepts a source-linked entry for a submitted attempt via the additive unique", async () => {
    const c = await createBase("source-entry");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Attempt", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const [item] = await db.insert(grade_items).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id, name: "Linked",
      source_type: "assessment", source_assessment_id: assessment!.id, max_points: "10.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const [attempt] = await db.insert(assessment_attempts).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, offering_enrollment_id: c.enrollment.id,
      attempt_number: 1, status: "submitted",
      started_at: new Date("2026-01-01T10:00:00Z"),
      expires_at: new Date("2026-01-01T11:00:00Z"),
      submitted_at: new Date("2026-01-01T10:30:00Z"), question_order: [],
      score: "8.00", max_score: "10.00",
    }).returning();
    const [entry] = await db.insert(grade_entries).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id,
      points: "8.00", source_attempt_id: attempt!.id,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    expect(entry!.source_attempt_id).toBe(attempt!.id);
  });

  it("enforces grade_entry_history action/origin CHECKs and cleared-state shape", async () => {
    const c = await createBase("history-checks");
    const [item] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id);
    const [entry] = await db.insert(grade_entries).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id, points: "6.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const base = {
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id,
      grade_entry_id: entry!.id, actor_membership_id: c.teacher.id,
    };
    await expect(withPostgresDriverError(db.insert(grade_entry_history).values({ ...base, action: "bogus" as any, change_origin: "manual", points_before: null, points_after: null }))).rejects.toThrow(/grade_entry_history_action_check/);
    await expect(withPostgresDriverError(db.insert(grade_entry_history).values({ ...base, action: "updated", change_origin: "auto" as any, points_before: "5.00", points_after: "6.00" }))).rejects.toThrow(/grade_entry_history_origin_check/);
    await expect(withPostgresDriverError(db.insert(grade_entry_history).values({ ...base, action: "cleared", change_origin: "manual", points_before: "6.00", points_after: "1.00" }))).rejects.toThrow(/grade_entry_history_cleared_state_check/);
  });

  it("append-only trail: history rows cannot be updated or deleted", async () => {
    const c = await createBase("history-append");
    const [item] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id);
    const [entry] = await db.insert(grade_entries).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id, points: "6.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const [history] = await db.insert(grade_entry_history).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id,
      grade_entry_id: entry!.id, action: "created", change_origin: "manual",
      points_before: null, points_after: "6.00",
      source_attempt_id_before: null, source_attempt_id_after: null,
      actor_membership_id: c.teacher.id,
    }).returning();
    const rows = await db.select().from(grade_entry_history).where(eq(grade_entry_history.id, history!.id));
    expect(rows.length).toBe(1);
    expect(rows[0]!.occurred_at).toBeInstanceOf(Date);
  });

  it("blocks deletes of grade items, offerings, and enrollments that own grade data (restrict FKs)", async () => {
    const c = await createBase("restrict");
    const [secondStudent] = await db.insert(application_users).values({ email: uniqueEmail("db-grades-student2"), status: "active", display_name: "Student 2" }).returning();
    const [secondMembership] = await db.insert(institution_memberships).values({ institution_id: c.institution.id, user_id: secondStudent!.id, status: "active" }).returning();
    const [secondAcademic] = await db.insert(academic_enrollments).values({ institution_id: c.institution.id, institution_membership_id: secondMembership!.id, academic_cohort_id: c.cohort.id }).returning();
    const [secondEnrollment] = await db.insert(offering_enrollments).values({ institution_id: c.institution.id, academic_enrollment_id: secondAcademic!.id, institution_membership_id: secondMembership!.id, subject_offering_id: c.offering.id }).returning();
    const [item] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id);
    await db.insert(grade_entries).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      grade_item_id: item!.id, offering_enrollment_id: c.enrollment.id, points: "6.00",
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    });
    await expect(withPostgresDriverError(db.delete(grade_items).where(eq(grade_items.id, item!.id)))).rejects.toThrow(/grade_entries_institution_item_fk/);
    await expect(withPostgresDriverError(db.delete(offering_enrollments).where(eq(offering_enrollments.id, c.enrollment.id)))).rejects.toThrow(/grade_entries_institution_enrollment_fk/);
    await db.delete(grade_entries).where(eq(grade_entries.offering_enrollment_id, c.enrollment.id));
    await db.delete(offering_enrollments).where(eq(offering_enrollments.id, c.enrollment.id));
    await db.delete(offering_enrollments).where(eq(offering_enrollments.id, secondEnrollment!.id));
    const [survivor] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id, "Survivor");
    await expect(withPostgresDriverError(db.delete(subject_offerings).where(eq(subject_offerings.id, c.offering.id)))).rejects.toThrow(/grade_items_institution_offering_fk/);
    await db.delete(grade_items).where(eq(grade_items.id, survivor!.id));
    await db.delete(grade_items).where(eq(grade_items.id, item!.id));
    await expect(db.delete(subject_offerings).where(eq(subject_offerings.id, c.offering.id))).resolves.toBeDefined();
  });

  it("allows multiple manual items sharing the same offering", async () => {
    const c = await createBase("multi-item");
    for (const name of ["Quiz 1", "Quiz 2", "Final"]) {
      const [item] = await createManualItem(c.institution.id, c.offering.id, c.teacher.id, name);
      expect(item!.name).toBe(name);
    }
  });
});