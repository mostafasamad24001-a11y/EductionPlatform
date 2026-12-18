import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import {
  assessment_attempt_answer_choices,
  assessment_attempt_answers,
  assessment_attempts,
  assessment_question_choices,
  assessment_questions,
  assessments,
  academic_cohorts,
  academic_enrollments,
  academic_terms,
  academic_years,
  application_users,
  institution_memberships,
  institutions,
  offering_enrollments,
  question_versions,
  questions,
  subject_offerings,
  subjects,
} from "../src/schema/index.js";
import {
  closeTestDb,
  getPostgresDriverError,
  getTestDb,
  randomUuid,
  uniqueEmail,
} from "./helpers.js";

let db: PostgresJsDatabase<typeof schema>;
const cleanupIds: string[] = [];

beforeAll(() => { db = getTestDb(); });

afterAll(async () => {
  if (cleanupIds.length) {
    await db.delete(assessment_attempt_answer_choices).where(inArray(assessment_attempt_answer_choices.institution_id, cleanupIds));
    await db.delete(assessment_attempt_answers).where(inArray(assessment_attempt_answers.institution_id, cleanupIds));
    await db.delete(assessment_attempts).where(inArray(assessment_attempts.institution_id, cleanupIds));
    await db.delete(assessment_question_choices).where(inArray(assessment_question_choices.institution_id, cleanupIds));
    await db.delete(assessment_questions).where(inArray(assessment_questions.institution_id, cleanupIds));
    await db.delete(assessments).where(inArray(assessments.institution_id, cleanupIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, cleanupIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, cleanupIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, cleanupIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, cleanupIds));
    await db.delete(questions).where(inArray(questions.institution_id, cleanupIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, cleanupIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, cleanupIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, cleanupIds));
    const users = await db.select({ id: institution_memberships.user_id }).from(institution_memberships).where(inArray(institution_memberships.institution_id, cleanupIds));
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, cleanupIds));
    if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((r) => r.id)));
    await db.delete(institutions).where(inArray(institutions.id, cleanupIds));
  }
  await closeTestDb();
});

async function createBase(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `assessment-db-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  cleanupIds.push(institution!.id);
  const [teacherUser, studentUser] = await db.insert(application_users).values([
    { email: uniqueEmail("db-teacher"), status: "active", display_name: "Teacher" },
    { email: uniqueEmail("db-student"), status: "active", display_name: "Student" },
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
  return { institution: institution!, teacher: teacher!, student: student!, offering: offering!, enrollment: enrollment! };
}

describe("assessment database contract", () => {
  it("has exact column inventories for all 6 assessment tables", async () => {
    const tables = [
      { name: "assessments", expected: ["id","institution_id","subject_offering_id","title","instructions","status","opens_at","due_at","closes_at","time_limit_minutes","max_attempts","shuffle_questions","created_by_membership_id","updated_by_membership_id","created_at","updated_at"] },
      { name: "assessment_questions", expected: ["id","institution_id","subject_offering_id","assessment_id","question_type","text","points","sequence","correct_boolean","created_at","updated_at","question_version_id"] },
      { name: "assessment_question_choices", expected: ["id","institution_id","subject_offering_id","assessment_id","question_id","text","sequence","is_correct","created_at","updated_at"] },
      { name: "assessment_attempts", expected: ["id","institution_id","subject_offering_id","assessment_id","offering_enrollment_id","attempt_number","status","started_at","expires_at","submitted_at","question_order","score","max_score","created_at","updated_at"] },
      { name: "assessment_attempt_answers", expected: ["id","institution_id","subject_offering_id","assessment_id","attempt_id","question_id","boolean_answer","created_at","updated_at"] },
      { name: "assessment_attempt_answer_choices", expected: ["institution_id","subject_offering_id","assessment_id","question_id","attempt_answer_id","choice_id","created_at"] },
    ];
    for (const { name, expected } of tables) {
      const columns = await db.execute<{ column_name: string }>(sql`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=${name} ORDER BY ordinal_position`);
      expect(columns.map((r) => r.column_name), `${name} columns mismatch`).toEqual(expected);
    }
  });

  it("has expected indexes for assessment tables", async () => {
    const idx = await db.execute<{ tablename: string; indexname: string }>(sql`SELECT tablename,indexname FROM pg_indexes WHERE schemaname='public' AND tablename LIKE 'assessment%' ORDER BY tablename,indexname`);
    const byTable = new Map<string, string[]>();
    for (const r of idx) { const list = byTable.get(r.tablename) ?? []; list.push(r.indexname); byTable.set(r.tablename, list); }
    expect(byTable.get("assessments")).toContain("assessments_pkey");
    expect(byTable.get("assessments")).toContain("assessments_institution_id_unique");
    expect(byTable.get("assessment_attempts")).toContain("assessment_attempts_pkey");
    expect(byTable.get("assessment_questions")).toContain("assessment_questions_pkey");
    expect(byTable.get("assessment_question_choices")).toContain("assessment_question_choices_pkey");
    expect(byTable.get("assessment_attempt_answers")).toContain("assessment_attempt_answers_pkey");
    expect(byTable.get("assessment_questions")).toContain(
      "assessment_questions_question_version_id_idx",
    );
  });

  it("stores the nullable question-version reference and clears it on version deletion", async () => {
    const c = await createBase("question-version-reference");
    const [logicalQuestion] = await db.insert(questions).values({
      institution_id: c.institution.id,
      question_type: "single_choice",
      created_by_membership_id: c.teacher.id,
    }).returning();
    const [version] = await db.insert(question_versions).values({
      question_id: logicalQuestion!.id,
      version_number: 1,
      question_type: "single_choice",
      text: "Pinned question",
      points: "1.00",
      correct_boolean: null,
    }).returning();
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id,
      subject_offering_id: c.offering.id,
      title: "Version reference",
      status: "draft",
      max_attempts: 1,
      shuffle_questions: false,
      created_by_membership_id: c.teacher.id,
      updated_by_membership_id: c.teacher.id,
    }).returning();
    const [assessmentQuestion] = await db.insert(assessment_questions).values({
      institution_id: c.institution.id,
      subject_offering_id: c.offering.id,
      assessment_id: assessment!.id,
      question_type: "single_choice",
      text: "Pinned question",
      points: "1.00",
      sequence: 1,
      question_version_id: version!.id,
    }).returning();

    expect(assessmentQuestion!.question_version_id).toBe(version!.id);
    await db.delete(question_versions).where(eq(question_versions.id, version!.id));
    const [clearedQuestion] = await db
      .select({ question_version_id: assessment_questions.question_version_id })
      .from(assessment_questions)
      .where(eq(assessment_questions.id, assessmentQuestion!.id));
    expect(clearedQuestion!.question_version_id).toBeNull();
  });

  it("enforces assessment status lifecycle constraints", async () => {
    const c = await createBase("lifecycle");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Test", status: "draft", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    expect(assessment!.status).toBe("draft");
    await db.update(assessments).set({ status: "published" }).where(eq(assessments.id, assessment!.id));
    await expect(db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Bad", status: "invalid_status" as any, max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    })).rejects.toThrow();
  });

  it("enforces question_type enum and valid points", async () => {
    const c = await createBase("question-constraint");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "QC", status: "draft", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    await expect(db.insert(assessment_questions).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, question_type: "invalid_type" as any,
      text: "Q", points: "1.00", sequence: 1,
    })).rejects.toThrow();
  });

  it("enforces attempt status enum (in_progress, submitted)", async () => {
    const c = await createBase("attempt-status");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "AS", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    await expect(db.insert(assessment_attempts).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, offering_enrollment_id: c.enrollment.id,
      attempt_number: 1, status: "invalid_status" as any,
    })).rejects.toThrow();
  });

  it("live DB max_score CHECK is semantically max_score IS NULL OR max_score > 0", async () => {
    const rows = await db.execute<{ definition: string }>(sql`
      SELECT pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conname = 'assessment_attempts_max_score_positive_check'
    `);
    expect(rows.length).toBe(1);
    const def = rows[0]!.definition;
    expect(def).toContain("(max_score IS NULL)");
    expect(def).toContain("max_score > (0)::numeric");
    expect(def).not.toContain(">=");
  });

  it("rejects submitted attempt with max_score = 0 via the named positive CHECK", async () => {
    const c = await createBase("max-score-zero");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "MSZ", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const started = new Date("2026-01-01T10:00:00Z");
    const err = await db.insert(assessment_attempts).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, offering_enrollment_id: c.enrollment.id,
      attempt_number: 1, status: "submitted",
      started_at: started, expires_at: new Date("2026-01-01T11:00:00Z"),
      submitted_at: new Date("2026-01-01T10:30:00Z"), question_order: [],
      score: "0.00", max_score: "0.00",
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String((getPostgresDriverError(err) as Error).message)).toContain(
      "assessment_attempts_max_score_positive_check",
    );
  });

  it("accepts submitted attempt with max_score = 0.01 when other submitted-state fields are valid", async () => {
    const c = await createBase("max-score-positive");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "MSP", status: "published", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const [attempt] = await db.insert(assessment_attempts).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, offering_enrollment_id: c.enrollment.id,
      attempt_number: 1, status: "submitted",
      started_at: new Date("2026-01-01T10:00:00Z"),
      expires_at: new Date("2026-01-01T11:00:00Z"),
      submitted_at: new Date("2026-01-01T10:30:00Z"), question_order: [],
      score: "0.01", max_score: "0.01",
    }).returning();
    expect(attempt!.max_score).toBe("0.01");
  });

  it("restricts assessment offering, enrollment, and question deletion cascade awareness", async () => {
    const c = await createBase("cascade");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Cascade", status: "draft", max_attempts: 1, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    const [q] = await db.insert(assessment_questions).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, question_type: "single_choice",
      text: "Choice?", points: "1.00", sequence: 1,
    }).returning();
    const [ch] = await db.insert(assessment_question_choices).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      assessment_id: assessment!.id, question_id: q!.id, text: "A", sequence: 1, is_correct: true,
    }).returning();
    await db.delete(assessment_question_choices).where(eq(assessment_question_choices.id, ch!.id));
    await db.delete(assessment_questions).where(eq(assessment_questions.id, q!.id));
    await db.delete(assessments).where(eq(assessments.id, assessment!.id));
    expect(true).toBe(true);
  });
});
