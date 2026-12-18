import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail, uniqueSlug } from "./helpers.js";

describe("Prompt 23 grade history & audit immutability", () => {
  let db: ReturnType<typeof getTestDb>;
  const instA = randomUuid();
  const instB = randomUuid();
  const userA = randomUuid();
  const memberA = randomUuid();
  const memberBUser = randomUuid();
  const memberB = randomUuid();
  const yearA = randomUuid();
  const programA = randomUuid();
  const cohortA = randomUuid();
  const termA = randomUuid();
  const subjectA = randomUuid();
  const offeringA = randomUuid();
  const academicEnrollmentA = randomUuid();
  const itemA = randomUuid();
  const enrollmentA = randomUuid();
  const gradeEntryA = randomUuid();

  beforeAll(async () => {
    db = getTestDb();
    await db.execute(sql`INSERT INTO institutions (id,name,slug,status) VALUES (${instA}::uuid,'P23 A',${uniqueSlug("p23a")},'active'), (${instB}::uuid,'P23 B',${uniqueSlug("p23b")},'active')`);
    await db.execute(sql`INSERT INTO application_users (id,email,status) VALUES (${userA}::uuid,${uniqueEmail("p23a")},'active'), (${memberBUser}::uuid,${uniqueEmail("p23b")},'active')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${memberA}::uuid,${instA}::uuid,${userA}::uuid,'active'), (${memberB}::uuid,${instB}::uuid,${memberBUser}::uuid,'active')`);
    await db.execute(sql`INSERT INTO academic_years (id,institution_id,name,start_date,end_date,status) VALUES (${yearA}::uuid,${instA}::uuid,'Y','2026-01-01','2026-12-31','active')`);
    await db.execute(sql`INSERT INTO academic_programs (id,institution_id,name) VALUES (${programA}::uuid,${instA}::uuid,'P')`);
    await db.execute(sql`INSERT INTO academic_cohorts (id,institution_id,academic_year_id,academic_program_id,name) VALUES (${cohortA}::uuid,${instA}::uuid,${yearA}::uuid,${programA}::uuid,'C')`);
    await db.execute(sql`INSERT INTO academic_terms (id,institution_id,academic_year_id,name,start_date,end_date,status,sequence) VALUES (${termA}::uuid,${instA}::uuid,${yearA}::uuid,'T','2026-01-01','2026-06-30','active',1)`);
    await db.execute(sql`INSERT INTO subjects (id,institution_id,name) VALUES (${subjectA}::uuid,${instA}::uuid,'S')`);
    await db.execute(sql`INSERT INTO subject_offerings (id,institution_id,subject_id,academic_term_id,academic_cohort_id,status) VALUES (${offeringA}::uuid,${instA}::uuid,${subjectA}::uuid,${termA}::uuid,${cohortA}::uuid,'active')`);
    await db.execute(sql`INSERT INTO grade_items (id,institution_id,subject_offering_id,name,source_type,max_points,status,created_by_membership_id,updated_by_membership_id)
      VALUES (${itemA}::uuid,${instA}::uuid,${offeringA}::uuid,'Item 1','manual',100.00,'released',${memberA}::uuid,${memberA}::uuid)`);
    await db.execute(sql`INSERT INTO academic_enrollments (id,institution_id,academic_cohort_id,institution_membership_id,status) VALUES (${academicEnrollmentA}::uuid,${instA}::uuid,${cohortA}::uuid,${memberA}::uuid,'active')`);
    await db.execute(sql`INSERT INTO offering_enrollments (id,institution_id,academic_enrollment_id,institution_membership_id,subject_offering_id,status)
      VALUES (${enrollmentA}::uuid,${instA}::uuid,${academicEnrollmentA}::uuid,${memberA}::uuid,${offeringA}::uuid,'active')`);
    // authorized grade creation (current state)
    await db.execute(sql`INSERT INTO grade_entries (id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,points,source_attempt_id,created_by_membership_id,updated_by_membership_id)
      VALUES (${gradeEntryA}::uuid,${instA}::uuid,${offeringA}::uuid,${itemA}::uuid,${enrollmentA}::uuid,80.00,NULL,${memberA}::uuid,${memberA}::uuid)`);
  });

  afterAll(async () => {
    // audit_logs and grade_entry_history are append-only by design; do not delete them.
    // grade_entries referenced by grade_entry_history cannot be deleted (RESTRICT) — preserved intentionally.
    try { await db.execute(sql`DELETE FROM offering_enrollments WHERE id=${enrollmentA}::uuid`); } catch { /* may be referenced */ }
    try { await db.execute(sql`DELETE FROM academic_enrollments WHERE id=${academicEnrollmentA}::uuid`); } catch { /* may be referenced */ }
    await closeTestDb();
  });

  it("allows authorized grade creation and correction while preserving grade history rows", async () => {
    const historyId1 = randomUuid();
    await db.execute(sql`
      INSERT INTO grade_entry_history (
        id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,grade_entry_id,
        action,change_origin,points_before,points_after,source_attempt_id_before,source_attempt_id_after,actor_membership_id
      ) VALUES (
        ${historyId1}::uuid,${instA}::uuid,${offeringA}::uuid,${itemA}::uuid,${enrollmentA}::uuid,${gradeEntryA}::uuid,
        'created','manual',NULL,80.00,NULL,NULL,${memberA}::uuid
      )
    `);

    // authorized correction of current grade (legitimate)
    await db.execute(sql`UPDATE grade_entries SET points=90.50, updated_by_membership_id=${memberA}::uuid WHERE id=${gradeEntryA}::uuid`);
    const historyId2 = randomUuid();
    await db.execute(sql`
      INSERT INTO grade_entry_history (
        id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,grade_entry_id,
        action,change_origin,points_before,points_after,source_attempt_id_before,source_attempt_id_after,actor_membership_id
      ) VALUES (
        ${historyId2}::uuid,${instA}::uuid,${offeringA}::uuid,${itemA}::uuid,${enrollmentA}::uuid,${gradeEntryA}::uuid,
        'updated','manual',80.00,90.50,NULL,NULL,${memberA}::uuid
      )
    `);

    const rows = await db.execute<{ id: string; points_before: string | null; points_after: string | null; actor_membership_id: string }>(
      sql`SELECT id, points_before::text, points_after::text, actor_membership_id FROM grade_entry_history WHERE grade_entry_id=${gradeEntryA}::uuid ORDER BY occurred_at ASC, id ASC`
    );
    expect(rows.length).toBeGreaterThanOrEqual(2);
    const first = rows.find(r => r.id === historyId1);
    const second = rows.find(r => r.id === historyId2);
    expect(first?.points_before).toBeNull();
    expect(first?.points_after).toBe("80.00");
    expect(second?.points_before).toBe("80.00");
    expect(second?.points_after).toBe("90.50");
    expect(second?.actor_membership_id).toBe(memberA);
  });

  it("blocks UPDATE/DELETE of grade_entry_history (append-only immutable)", async () => {
    const row = await db.execute<{ id: string }>(sql`SELECT id FROM grade_entry_history WHERE grade_entry_id=${gradeEntryA}::uuid LIMIT 1`);
    expect(row.length).toBe(1);
    const id = row[0]!.id;
    await expect(db.execute(sql`UPDATE grade_entry_history SET points_after=999.99 WHERE id=${id}::uuid`))
      .rejects.toThrow(/append-only|not permitted|Failed query/i);
    await expect(db.execute(sql`DELETE FROM grade_entry_history WHERE id=${id}::uuid`))
      .rejects.toThrow(/append-only|not permitted|Failed query/i);

    const still = await db.execute<{ id: string }>(sql`SELECT id FROM grade_entry_history WHERE id=${id}::uuid`);
    expect(still).toHaveLength(1);
  });

  it("allows audit log INSERT but blocks UPDATE/DELETE (append-only immutable)", async () => {
    const auditId = randomUuid();
    await db.execute(sql`
      INSERT INTO audit_logs (id,institution_id,actor_membership_id,actor_display_name,actor_roles,action,target_entity,target_entity_id,target_label,metadata)
      VALUES (${auditId}::uuid,${instA}::uuid,${memberA}::uuid,'Tester',ARRAY['teacher']::text[],'grade_entry.update','grade_entry',${gradeEntryA}::uuid,'Item 1','{"source":"p23-test"}'::jsonb)
    `);
    const rows = await db.execute<{ id: string }>(sql`SELECT id FROM audit_logs WHERE id=${auditId}::uuid`);
    expect(rows).toHaveLength(1);

    await expect(db.execute(sql`UPDATE audit_logs SET target_label='tampered' WHERE id=${auditId}::uuid`))
      .rejects.toThrow(/append-only|not permitted|Failed query/i);
    await expect(db.execute(sql`DELETE FROM audit_logs WHERE id=${auditId}::uuid`))
      .rejects.toThrow(/append-only|not permitted|Failed query/i);

    const still = await db.execute<{ target_label: string }>(sql`SELECT target_label FROM audit_logs WHERE id=${auditId}::uuid`);
    expect(still[0]?.target_label).toBe('Item 1');
  });

  it("preserves tenant consistency and rejects cross-tenant historical/audit references", async () => {
    await expect(db.execute(sql`
      INSERT INTO grade_entry_history (
        id,institution_id,subject_offering_id,grade_item_id,offering_enrollment_id,grade_entry_id,
        action,change_origin,points_before,points_after,source_attempt_id_before,source_attempt_id_after,actor_membership_id
      ) VALUES (
        ${randomUuid()}::uuid,${instA}::uuid,${offeringA}::uuid,${itemA}::uuid,${enrollmentA}::uuid,${gradeEntryA}::uuid,
        'updated','manual',90.50,91.00,NULL,NULL,${memberB}::uuid
      )
    `)).rejects.toMatchObject({ cause: { code: "23503" } });

    await expect(db.execute(sql`
      INSERT INTO audit_logs (id,institution_id,actor_membership_id,actor_display_name,actor_roles,action,target_entity,target_entity_id,target_label,metadata)
      VALUES (${randomUuid()}::uuid,${instA}::uuid,${memberB}::uuid,'Bad',ARRAY['teacher']::text[],'grade_entry.update','grade_entry',${gradeEntryA}::uuid,'x','{}'::jsonb)
    `)).rejects.toMatchObject({ cause: { code: "23503" } });

    const grade = await db.execute<{ points: string }>(sql`SELECT points::text as points FROM grade_entries WHERE id=${gradeEntryA}::uuid`);
    expect(grade[0]?.points).toBe("90.50");
  });
});
