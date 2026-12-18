import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import { academic_cohorts, academic_enrollments, academic_terms, academic_years, application_users,
  assignment_submissions, assignments, institution_memberships, institutions, offering_enrollments,
  subject_offerings, subjects } from "../src/schema/index.js";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "./helpers.js";
let db: PostgresJsDatabase<typeof schema>; const institutionIds: string[] = [];
beforeAll(() => { db = getTestDb(); });
afterAll(async () => { if (institutionIds.length) {
  await db.delete(assignment_submissions).where(inArray(assignment_submissions.institution_id, institutionIds));
  await db.delete(assignments).where(inArray(assignments.institution_id, institutionIds));
  await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
  await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
  await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
  await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
  await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
  await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
  await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
  const users = await db.select({ id: institution_memberships.user_id }).from(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
  await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
  if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((r) => r.id)));
  await db.delete(institutions).where(inArray(institutions.id, institutionIds)); }
  await closeTestDb(); });
async function context(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `assignment-${randomUuid()}` }).returning(); institutionIds.push(institution!.id);
  const [user] = await db.insert(application_users).values({ email: uniqueEmail("assignment"), status: "active", display_name: label }).returning();
  const [membership] = await db.insert(institution_memberships).values({ institution_id: institution!.id, user_id: user!.id, status: "active" }).returning();
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id, subject_id: subject!.id }).returning();
  const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: membership!.id, academic_cohort_id: cohort!.id }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic!.id, institution_membership_id: membership!.id, subject_offering_id: offering!.id }).returning();
  const [assignment] = await db.insert(assignments).values({ institution_id: institution!.id, subject_offering_id: offering!.id, title: label, created_by_membership_id: membership!.id, updated_by_membership_id: membership!.id }).returning();
  return { institution: institution!, membership: membership!, offering: offering!, enrollment: enrollment!, assignment: assignment! };
}
describe("assignment database contract", () => {
  it("has exact columns and index inventories including one partial student index", async () => {
    const assignmentColumns = await db.execute<{ column_name: string }>(sql`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='assignments' ORDER BY ordinal_position`);
    expect(assignmentColumns.map((r) => r.column_name)).toEqual(["id","institution_id","subject_offering_id","title","instructions","status","opens_at","due_at","closes_at","created_by_membership_id","updated_by_membership_id","created_at","updated_at"]);
    const indexes = await db.execute<{ indexname: string; indexdef: string }>(sql`SELECT indexname,indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='assignments' ORDER BY indexname`);
    expect(indexes.map((r) => r.indexname)).toEqual(["assignments_institution_id_unique","assignments_institution_offering_id_unique","assignments_manage_list_idx","assignments_pkey","assignments_student_list_idx"]);
    expect(indexes.find((r) => r.indexname === "assignments_student_list_idx")!.indexdef).toContain("WHERE (status = ANY (ARRAY['published'::text, 'archived'::text]))");
    const submissionIndexes = await db.execute<{ indexname: string }>(sql`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='assignment_submissions' ORDER BY indexname`);
    expect(submissionIndexes.map((r) => r.indexname)).toEqual(["assignment_submissions_assignment_enrollment_unique","assignment_submissions_enrollment_assignment_idx","assignment_submissions_institution_id_unique","assignment_submissions_pkey"]);
  });
  it("enforces lifecycle, lengths, deadlines, one submission, and same-offering ownership", async () => {
    const first = await context("First"); const second = await context("Second");
    await expect(db.execute(sql`INSERT INTO assignments (institution_id,subject_offering_id,title,status,created_by_membership_id,updated_by_membership_id) VALUES (${first.institution.id},${first.offering.id},'Bad','invalid',${first.membership.id},${first.membership.id})`)).rejects.toThrow();
    await expect(db.insert(assignments).values({ institution_id: first.institution.id, subject_offering_id: first.offering.id, title: " ", created_by_membership_id: first.membership.id, updated_by_membership_id: first.membership.id })).rejects.toThrow();
    await expect(db.insert(assignments).values({ institution_id: first.institution.id, subject_offering_id: first.offering.id, title: "Bad dates", opens_at: new Date("2026-09-02"), due_at: new Date("2026-09-01"), created_by_membership_id: first.membership.id, updated_by_membership_id: first.membership.id })).rejects.toThrow();
    const value = { institution_id: first.institution.id, subject_offering_id: first.offering.id, assignment_id: first.assignment.id,
      offering_enrollment_id: first.enrollment.id, text_content: "Answer", submitted_at: new Date() };
    await db.insert(assignment_submissions).values(value); await expect(db.insert(assignment_submissions).values(value)).rejects.toThrow();
    await expect(db.insert(assignment_submissions).values({ ...value, id: randomUuid(), offering_enrollment_id: second.enrollment.id })).rejects.toThrow();
  });
  it("restricts assignment offering, enrollment, and attribution deletion", async () => {
    const value = await context("Restrictions"); await db.insert(assignment_submissions).values({ institution_id: value.institution.id,
      subject_offering_id: value.offering.id, assignment_id: value.assignment.id, offering_enrollment_id: value.enrollment.id,
      text_content: "Answer", submitted_at: new Date() });
    await expect(db.delete(subject_offerings).where(eq(subject_offerings.id, value.offering.id))).rejects.toThrow();
    await expect(db.delete(offering_enrollments).where(eq(offering_enrollments.id, value.enrollment.id))).rejects.toThrow();
    await expect(db.delete(institution_memberships).where(eq(institution_memberships.id, value.membership.id))).rejects.toThrow();
  });
});
