import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail, uniqueSlug } from "./helpers.js";

describe("Prompt 24 lifecycle/cascade safety", () => {
  let db: ReturnType<typeof getTestDb>;
  const instA = randomUuid();
  const instB = randomUuid();
  const userA = randomUuid();
  const memberA = randomUuid();
  const memberBUser = randomUuid();
  const memberB = randomUuid();
  const yearA = randomUuid();
  const termA = randomUuid();
  const programA = randomUuid();
  const cohortA = randomUuid();
  const subjectA = randomUuid();
  const offeringA = randomUuid();
  const academicEnrollmentA = randomUuid();
  const itemA = randomUuid();
  const enrollmentA = randomUuid();
  const gradeEntryA = randomUuid();

  beforeAll(async () => {
    db = getTestDb();
    await db.execute(sql`INSERT INTO institutions (id,name,slug,status) VALUES (${instA}::uuid,'P24 A',${uniqueSlug("p24a")},'active'), (${instB}::uuid,'P24 B',${uniqueSlug("p24b")},'active')`);
    await db.execute(sql`INSERT INTO application_users (id,email,status) VALUES (${userA}::uuid,${uniqueEmail("p24a")},'active'), (${memberBUser}::uuid,${uniqueEmail("p24b")},'active')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${memberA}::uuid,${instA}::uuid,${userA}::uuid,'active'), (${memberB}::uuid,${instB}::uuid,${memberBUser}::uuid,'active')`);
    await db.execute(sql`INSERT INTO academic_years (id,institution_id,name,start_date,end_date,status) VALUES (${yearA}::uuid,${instA}::uuid,'Y','2026-01-01','2026-12-31','active')`);
    await db.execute(sql`INSERT INTO academic_terms (id,institution_id,academic_year_id,name,start_date,end_date,status,sequence) VALUES (${termA}::uuid,${instA}::uuid,${yearA}::uuid,'T','2026-01-01','2026-06-30','active',1)`);
    await db.execute(sql`INSERT INTO academic_programs (id,institution_id,name) VALUES (${programA}::uuid,${instA}::uuid,'P')`);
    await db.execute(sql`INSERT INTO academic_cohorts (id,institution_id,academic_year_id,academic_program_id,name) VALUES (${cohortA}::uuid,${instA}::uuid,${yearA}::uuid,${programA}::uuid,'C')`);
    await db.execute(sql`INSERT INTO subjects (id,institution_id,name) VALUES (${subjectA}::uuid,${instA}::uuid,'S')`);
    await db.execute(sql`INSERT INTO subject_offerings (id,institution_id,subject_id,academic_term_id,academic_cohort_id,status) VALUES (${offeringA}::uuid,${instA}::uuid,${subjectA}::uuid,${termA}::uuid,${cohortA}::uuid,'active')`);
    await db.execute(sql`INSERT INTO grade_items (id,institution_id,subject_offering_id,name,source_type,max_points,status,created_by_membership_id,updated_by_membership_id) VALUES (${itemA}::uuid,${instA}::uuid,${offeringA}::uuid,'Item 1','manual',100.00,'released',${memberA}::uuid,${memberA}::uuid)`);
    await db.execute(sql`INSERT INTO academic_enrollments (id,institution_id,academic_cohort_id,institution_membership_id,status) VALUES (${academicEnrollmentA}::uuid,${instA}::uuid,${cohortA}::uuid,${memberA}::uuid,'active')`);
    await db.execute(sql`INSERT INTO offering_enrollments (id,institution_id,academic_enrollment_id,institution_membership_id,subject_offering_id,status) VALUES (${enrollmentA}::uuid,${instA}::uuid,${academicEnrollmentA}::uuid,${memberA}::uuid,${offeringA}::uuid,'active')`);
    await db.execute(sql`INSERT INTO grade_entries (id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,points,source_attempt_id,created_by_membership_id,updated_by_membership_id) VALUES (${gradeEntryA}::uuid,${instA}::uuid,${offeringA}::uuid,${itemA}::uuid,${enrollmentA}::uuid,75.00,NULL,${memberA}::uuid,${memberA}::uuid)`);
  });

  afterAll(async () => { await closeTestDb(); });

  it("calendar_events: deleting creator membership nulls creator (declarative FK) and preserves event", async () => {
    const u = randomUuid(); const m = randomUuid(); const e = randomUuid();
    await db.execute(sql`INSERT INTO application_users (id,email,status) VALUES (${u}::uuid,${uniqueEmail("p24ce")},'active')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${m}::uuid,${instA}::uuid,${u}::uuid,'active')`);
    await db.execute(sql`INSERT INTO calendar_events (id,institution_id,title,event_type,temporal_mode,all_day_start_date,all_day_end_date,created_by_membership_id) VALUES (${e}::uuid,${instA}::uuid,'ev','general','all_day','2026-02-01','2026-02-01',${m}::uuid)`);
    await db.execute(sql`DELETE FROM institution_memberships WHERE id=${m}::uuid`);
    const row = await db.execute<{ created_by_membership_id: string | null }>(sql`SELECT created_by_membership_id FROM calendar_events WHERE id=${e}::uuid`);
    expect(row).toHaveLength(1);
    expect(row[0]?.created_by_membership_id).toBeNull();
    // FK remains tenant-safe
    await expect(db.execute(sql`INSERT INTO calendar_events (id,institution_id,title,event_type,temporal_mode,all_day_start_date,all_day_end_date,created_by_membership_id) VALUES (${randomUuid()}::uuid,${instB}::uuid,'bad','general','all_day','2026-02-02','2026-02-02',${memberA}::uuid)`)).rejects.toMatchObject({ cause: { code: "23503" } });
  });

  it("holidays: deleting creator membership nulls creator (declarative FK) and preserves holiday", async () => {
    const u = randomUuid(); const m = randomUuid(); const h = randomUuid();
    await db.execute(sql`INSERT INTO application_users (id,email,status) VALUES (${u}::uuid,${uniqueEmail("p24ho")},'active')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${m}::uuid,${instA}::uuid,${u}::uuid,'active')`);
    await db.execute(sql`INSERT INTO holidays (id,institution_id,name,start_date,end_date,created_by_membership_id) VALUES (${h}::uuid,${instA}::uuid,'H','2026-03-01','2026-03-02',${m}::uuid)`);
    await db.execute(sql`DELETE FROM institution_memberships WHERE id=${m}::uuid`);
    const row = await db.execute<{ created_by_membership_id: string | null }>(sql`SELECT created_by_membership_id FROM holidays WHERE id=${h}::uuid`);
    expect(row).toHaveLength(1);
    expect(row[0]?.created_by_membership_id).toBeNull();
    await expect(db.execute(sql`INSERT INTO holidays (id,institution_id,name,start_date,end_date,created_by_membership_id) VALUES (${randomUuid()}::uuid,${instB}::uuid,'bad','2026-03-03','2026-03-03',${memberA}::uuid)`)).rejects.toMatchObject({ cause: { code: "23503" } });
  });

  it("historical preservation: deleting grade_entry is RESTRICTED when history exists; audit/grade history remain immutable", async () => {
    const hist = randomUuid();
    await db.execute(sql`INSERT INTO grade_entry_history (id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,grade_entry_id,action,change_origin,points_before,points_after,source_attempt_id_before,source_attempt_id_after,actor_membership_id) VALUES (${hist}::uuid,${instA}::uuid,${offeringA}::uuid,${itemA}::uuid,${enrollmentA}::uuid,${gradeEntryA}::uuid,'created','manual',NULL,75.00,NULL,NULL,${memberA}::uuid)`);
    // parent delete must NOT silently destroy protected history
    await expect(db.execute(sql`DELETE FROM grade_entries WHERE id=${gradeEntryA}::uuid`)).rejects.toMatchObject({ cause: { code: "23001" } });
    const still = await db.execute<{ id: string }>(sql`SELECT id FROM grade_entry_history WHERE id=${hist}::uuid`);
    expect(still).toHaveLength(1);
    // append-only still enforced
    await expect(db.execute(sql`UPDATE grade_entry_history SET points_after=1 WHERE id=${hist}::uuid`)).rejects.toThrow(/append-only|not permitted|Failed query/i);
    await expect(db.execute(sql`DELETE FROM grade_entry_history WHERE id=${hist}::uuid`)).rejects.toThrow(/append-only|not permitted|Failed query/i);
  });

  it("assessment history protection: deleting assessment_attempt is RESTRICTED when grade entry references it", async () => {
    const assessment = randomUuid();
    const attempt = randomUuid();
    await db.execute(sql`INSERT INTO assessments (id,institution_id,subject_offering_id,title,created_by_membership_id,updated_by_membership_id,status) VALUES (${assessment}::uuid,${instA}::uuid,${offeringA}::uuid,'A',${memberA}::uuid,${memberA}::uuid,'published')`);
    await db.execute(sql`INSERT INTO assessment_attempts (id,institution_id,subject_offering_id,assessment_id,offering_enrollment_id,attempt_number,status,started_at,submitted_at,question_order,score,max_score) VALUES (${attempt}::uuid,${instA}::uuid,${offeringA}::uuid,${assessment}::uuid,${enrollmentA}::uuid,1,'submitted',now(),now(),'[]'::jsonb,88.00,100.00)`);
    // link existing grade entry to attempt (legitimate sync) then ensure attempt cannot be deleted
    await db.execute(sql`UPDATE grade_entries SET source_attempt_id=${attempt}::uuid, points=88.00 WHERE id=${gradeEntryA}::uuid`);
    await expect(db.execute(sql`DELETE FROM assessment_attempts WHERE id=${attempt}::uuid`)).rejects.toMatchObject({ cause: { code: "23001" } });
    const g = await db.execute<{ source_attempt_id: string }>(sql`SELECT source_attempt_id FROM grade_entries WHERE id=${gradeEntryA}::uuid`);
    expect(g[0]?.source_attempt_id).toBe(attempt);
  });
});



