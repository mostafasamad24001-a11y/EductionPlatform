import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";
import { inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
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
  subject_offerings,
  subjects,
  teaching_assignments,
} from "@education-template/database/schema";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
const { attemptService } = await import("./assessment-attempt.service.js");

const cleanupIds: string[] = [];

beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  if (cleanupIds.length) {
    await db.delete(assessment_attempts).where(inArray(assessment_attempts.institution_id, cleanupIds));
    await db.delete(assessment_question_choices).where(inArray(assessment_question_choices.institution_id, cleanupIds));
    await db.delete(assessment_questions).where(inArray(assessment_questions.institution_id, cleanupIds));
    await db.delete(assessments).where(inArray(assessments.institution_id, cleanupIds));
    await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, cleanupIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, cleanupIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, cleanupIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, cleanupIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, cleanupIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, cleanupIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, cleanupIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, cleanupIds));
    const users = await db.select({ id: institution_memberships.user_id }).from(institution_memberships).where(inArray(institution_memberships.institution_id, cleanupIds));
    const { audit_logs: _al } = await import("@education-template/database/schema");
    await db.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(_al).where(inArray(_al.institution_id, cleanupIds));
    });
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, cleanupIds));
    if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((r) => r.id)));
    await db.delete(institutions).where(inArray(institutions.id, cleanupIds));
  }
  await closeTestDb();
});

async function context(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `expiry-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  cleanupIds.push(institution!.id);
  const [teacherUser, studentUser] = await db.insert(application_users).values([
    { email: uniqueEmail("expiry-teacher"), status: "active", display_name: "Teacher" },
    { email: uniqueEmail("expiry-student"), status: "active", display_name: "Student" },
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
  await db.insert(teaching_assignments).values({ institution_id: institution!.id, institution_membership_id: teacher!.id, subject_offering_id: offering!.id });
  const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: student!.id, academic_cohort_id: cohort!.id }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic!.id, institution_membership_id: student!.id, subject_offering_id: offering!.id }).returning();
  return { institution: institution!, teacher: teacher!, student: student!, offering: offering!, enrollment: enrollment! };
}

async function seedQuestion(c: Awaited<ReturnType<typeof context>>, assessmentId: string) {
  const [q] = await db.insert(assessment_questions).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    assessment_id: assessmentId,
    question_type: "single_choice",
    text: "Q1",
    points: "1.00",
    sequence: 1,
  }).returning();
  const [correct] = await db.insert(assessment_question_choices).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    assessment_id: assessmentId,
    question_id: q!.id,
    text: "Correct",
    sequence: 1,
    is_correct: true,
  }).returning();
  const [wrong] = await db.insert(assessment_question_choices).values({
    institution_id: c.institution.id,
    subject_offering_id: c.offering.id,
    assessment_id: assessmentId,
    question_id: q!.id,
    text: "Wrong",
    sequence: 2,
    is_correct: false,
  }).returning();
  return { question: q!, correct: correct!, wrong: wrong! };
}

describe("attempt expiry proofs", () => {
  it("expired in-progress attempt auto-submits with zero score on get", async () => {
    const c = await context("expiry-1");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "Expiry Test", status: "published", max_attempts: 3, shuffle_questions: false,
      time_limit_minutes: 1,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    await seedQuestion(c, assessment!.id);
    const pastStart = new Date(Date.now() - 120_000);
    const pastExpiry = new Date(Date.now() - 60_000);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment!.id, pastStart, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await db.update(assessment_attempts).set({ started_at: pastStart, expires_at: pastExpiry }).where(inArray(assessment_attempts.id, [start.attempt.id]));
    const result = await attemptService.get(c.institution.id, c.student.id, start.attempt.id, new Date());
    expect(result).toHaveProperty("submitted", true);
    if ("submitted" in result && result.submitted) {
      expect(result.result.status).toBe("submitted");
      expect(Number(result.result.score)).toBe(0);
    }
  });

  it("non-expired attempt returns in_progress", async () => {
    const c = await context("expiry-2");
    const [assessment] = await db.insert(assessments).values({
      institution_id: c.institution.id, subject_offering_id: c.offering.id,
      title: "NoExpiry Test", status: "published", max_attempts: 3, shuffle_questions: false,
      created_by_membership_id: c.teacher.id, updated_by_membership_id: c.teacher.id,
    }).returning();
    await seedQuestion(c, assessment!.id);
    const start = await attemptService.start(c.institution.id, c.student.id, assessment!.id, new Date(), createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    const result = await attemptService.get(c.institution.id, c.student.id, start.attempt.id, new Date());
    expect(result).toHaveProperty("attempt");
    if ("attempt" in result) {
      expect(result.attempt.status).toBe("in_progress");
    }
  });
});
