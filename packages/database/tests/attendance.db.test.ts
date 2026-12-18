import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import {
  academic_cohorts, academic_enrollments, academic_terms, academic_years, application_users,
  attendance_records, institution_memberships, institutions, offering_enrollments,
  scheduled_sessions, subject_offerings, subjects,
} from "../src/schema/index.js";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "./helpers.js";

let db: PostgresJsDatabase<typeof schema>;
const institutionIds: string[] = [];
beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  if (institutionIds.length) {
    await db.delete(attendance_records).where(inArray(attendance_records.institution_id, institutionIds));
    await db.delete(scheduled_sessions).where(inArray(scheduled_sessions.institution_id, institutionIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
    const memberships = await db.select({ userId: institution_memberships.user_id }).from(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    if (memberships.length) await db.delete(application_users).where(inArray(application_users.id, memberships.map((row) => row.userId)));
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  await closeTestDb();
});

async function context(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `attendance-${randomUuid()}` }).returning();
  institutionIds.push(institution!.id);
  const [user] = await db.insert(application_users).values({ email: uniqueEmail("attendance"), status: "active", display_name: label }).returning();
  const [membership] = await db.insert(institution_memberships).values({ institution_id: institution!.id, user_id: user!.id, status: "active" }).returning();
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id, subject_id: subject!.id }).returning();
  const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: membership!.id, academic_cohort_id: cohort!.id }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic!.id, institution_membership_id: membership!.id, subject_offering_id: offering!.id }).returning();
  const [session] = await db.insert(scheduled_sessions).values({ institution_id: institution!.id, subject_offering_id: offering!.id, date: "2026-09-01", start_time: "09:00", end_time: "10:00" }).returning();
  return { institution: institution!, membership: membership!, offering: offering!, enrollment: enrollment!, session: session! };
}

describe("Build 3.4 attendance database contract", () => {
  it("has the exact columns, indexes, checks, and tenant-safe foreign keys", async () => {
    const columns = await db.execute<{ column_name: string }>(sql`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='attendance_records' ORDER BY ordinal_position`);
    expect(columns.map((row) => row.column_name)).toEqual(["id", "institution_id", "subject_offering_id", "scheduled_session_id", "offering_enrollment_id", "status", "recorded_by_membership_id", "created_at", "updated_at"]);
    const indexes = await db.execute<{ indexname: string }>(sql`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='attendance_records' ORDER BY indexname`);
    expect(indexes.map((row) => row.indexname)).toEqual(["attendance_records_enrollment_session_idx", "attendance_records_institution_id_unique", "attendance_records_pkey", "attendance_records_session_enrollment_unique"]);
    const constraints = await db.execute<{ name: string }>(sql`SELECT conname AS name FROM pg_constraint WHERE conrelid='attendance_records'::regclass ORDER BY conname`);
    expect(constraints.map((row) => row.name)).toEqual(expect.arrayContaining(["attendance_records_status_check", "attendance_records_institution_fk", "attendance_records_institution_session_offering_fk", "attendance_records_institution_enrollment_offering_fk", "attendance_records_institution_recorder_fk"]));
  });

  it("enforces status, one row identity, tenant ownership, and same-offering consistency", async () => {
    const first = await context("Attendance first"); const second = await context("Attendance second");
    const value = { institution_id: first.institution.id, subject_offering_id: first.offering.id,
      scheduled_session_id: first.session.id, offering_enrollment_id: first.enrollment.id,
      recorded_by_membership_id: first.membership.id, status: "present" as const };
    await db.insert(attendance_records).values(value);
    await expect(db.insert(attendance_records).values(value)).rejects.toThrow();
    await expect(db.execute(sql`INSERT INTO attendance_records (institution_id,subject_offering_id,scheduled_session_id,offering_enrollment_id,status,recorded_by_membership_id) VALUES (${first.institution.id},${first.offering.id},${first.session.id},${first.enrollment.id},'unmarked',${first.membership.id})`)).rejects.toThrow();
    await expect(db.insert(attendance_records).values({ ...value, id: randomUuid(), offering_enrollment_id: second.enrollment.id })).rejects.toThrow();
    await expect(db.insert(attendance_records).values({ ...value, id: randomUuid(), subject_offering_id: second.offering.id })).rejects.toThrow();
  });

  it("preserves historical enrollment references and restricts physical session/enrollment deletion", async () => {
    const value = await context("Attendance history");
    await db.insert(attendance_records).values({ institution_id: value.institution.id, subject_offering_id: value.offering.id,
      scheduled_session_id: value.session.id, offering_enrollment_id: value.enrollment.id,
      recorded_by_membership_id: value.membership.id, status: "absent" });
    await db.update(offering_enrollments).set({ status: "withdrawn" }).where(eq(offering_enrollments.id, value.enrollment.id));
    expect((await db.select().from(attendance_records).where(eq(attendance_records.offering_enrollment_id, value.enrollment.id))).length).toBe(1);
    await expect(db.delete(scheduled_sessions).where(eq(scheduled_sessions.id, value.session.id))).rejects.toThrow();
    await expect(db.delete(offering_enrollments).where(eq(offering_enrollments.id, value.enrollment.id))).rejects.toThrow();
  });
});
