import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail, uniqueSlug } from "./helpers.js";

describe("Prompt 22 tenant composite FK integrity (F-06/F-10)", () => {
  let db: ReturnType<typeof getTestDb>;
  const instA = randomUuid();
  const instB = randomUuid();
  const userA = randomUuid();
  const userB = randomUuid();
  const memberA = randomUuid();
  const memberB = randomUuid();
  const yearA = randomUuid();
  const programA = randomUuid();
  const levelA = randomUuid();
  const cohortA = randomUuid();
  const termA = randomUuid();
  const subjectA = randomUuid();
  const offeringA = randomUuid();
  const assignmentA = randomUuid();

  beforeAll(async () => {
    db = getTestDb();
    await db.execute(sql`INSERT INTO institutions (id,name,slug,status) VALUES (${instA}::uuid,'P22 A',${uniqueSlug("p22a")},'active'), (${instB}::uuid,'P22 B',${uniqueSlug("p22b")},'active')`);
    await db.execute(sql`INSERT INTO application_users (id,email,status) VALUES (${userA}::uuid,${uniqueEmail("p22a")},'active'), (${userB}::uuid,${uniqueEmail("p22b")},'active')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${memberA}::uuid,${instA}::uuid,${userA}::uuid,'active'), (${memberB}::uuid,${instB}::uuid,${userB}::uuid,'active')`);
    await db.execute(sql`INSERT INTO academic_years (id,institution_id,name,start_date,end_date,status) VALUES (${yearA}::uuid,${instA}::uuid,'Y','2026-01-01','2026-12-31','active')`);
    await db.execute(sql`INSERT INTO academic_programs (id,institution_id,name) VALUES (${programA}::uuid,${instA}::uuid,'P')`);
    await db.execute(sql`INSERT INTO academic_levels (id,institution_id,academic_program_id,sequence,name) VALUES (${levelA}::uuid,${instA}::uuid,${programA}::uuid,1,'L')`);
    await db.execute(sql`INSERT INTO academic_cohorts (id,institution_id,academic_year_id,academic_program_id,name) VALUES (${cohortA}::uuid,${instA}::uuid,${yearA}::uuid,${programA}::uuid,'C')`);
    await db.execute(sql`INSERT INTO academic_terms (id,institution_id,academic_year_id,name,start_date,end_date,status,sequence) VALUES (${termA}::uuid,${instA}::uuid,${yearA}::uuid,'T','2026-01-01','2026-06-30','active',1)`);
    await db.execute(sql`INSERT INTO subjects (id,institution_id,name) VALUES (${subjectA}::uuid,${instA}::uuid,'S')`);
    await db.execute(sql`INSERT INTO subject_offerings (id,institution_id,subject_id,academic_term_id,academic_cohort_id,status) VALUES (${offeringA}::uuid,${instA}::uuid,${subjectA}::uuid,${termA}::uuid,${cohortA}::uuid,'active')`);
    await db.execute(sql`INSERT INTO assignments (id,institution_id,subject_offering_id,title,instructions,created_by_membership_id,updated_by_membership_id,status) VALUES (${assignmentA}::uuid,${instA}::uuid,${offeringA}::uuid,'A','D',${memberA}::uuid,${memberA}::uuid,'draft')`);
  });

  afterAll(async () => {
    // best-effort cleanup in dependency order
    await db.execute(sql`DELETE FROM assignment_attachments WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM announcements WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM calendar_events WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM holidays WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM assignments WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM subject_offerings WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM subjects WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_terms WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_cohorts WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_levels WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_programs WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_years WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM institution_memberships WHERE institution_id IN (${instA}::uuid,${instB}::uuid)`);
    await db.execute(sql`DELETE FROM application_users WHERE id IN (${userA}::uuid,${userB}::uuid)`);
    await db.execute(sql`DELETE FROM institutions WHERE id IN (${instA}::uuid,${instB}::uuid)`);
    await closeTestDb();
  });

  it("announcements rejects cross-institution author but allows same-institution author", async () => {
    await expect(db.execute(sql`
      INSERT INTO announcements (id,institution_id,author_id,title,body,status,visibility,pinned)
      VALUES (${randomUuid()}::uuid,${instB}::uuid,${memberA}::uuid,'t','b','draft','all',false)
    `)).rejects.toMatchObject({ cause: { code: "23503" } });

    const id = randomUuid();
    await db.execute(sql`
      INSERT INTO announcements (id,institution_id,author_id,title,body,status,visibility,pinned)
      VALUES (${id}::uuid,${instA}::uuid,${memberA}::uuid,'ok','b','draft','all',false)
    `);
    const rows = await db.execute<{ id: string }>(sql`SELECT id FROM announcements WHERE id=${id}::uuid`);
    expect(rows).toHaveLength(1);
  });

  it("assignment_attachments rejects cross-institution assignment but allows same-institution assignment", async () => {
    await expect(db.execute(sql`
      INSERT INTO assignment_attachments (id,assignment_id,file_key,institution_id)
      VALUES (${randomUuid()}::uuid,${assignmentA}::uuid,'k',${instB}::uuid)
    `)).rejects.toMatchObject({ cause: { code: "23503" } });

    const id = randomUuid();
    await db.execute(sql`
      INSERT INTO assignment_attachments (id,assignment_id,file_key,institution_id)
      VALUES (${id}::uuid,${assignmentA}::uuid,'k',${instA}::uuid)
    `);
    const rows = await db.execute<{ id: string }>(sql`SELECT id FROM assignment_attachments WHERE id=${id}::uuid`);
    expect(rows).toHaveLength(1);
  });

  it("calendar_events rejects cross-institution creator, allows null and same-institution creator; SET NULL preserved on membership delete", async () => {
    await expect(db.execute(sql`
      INSERT INTO calendar_events (id,institution_id,title,event_type,temporal_mode,all_day_start_date,all_day_end_date,created_by_membership_id)
      VALUES (${randomUuid()}::uuid,${instB}::uuid,'ev','general','all_day','2026-01-01','2026-01-01',${memberA}::uuid)
    `)).rejects.toMatchObject({ cause: { code: "23503" } });

    const nullCreatorId = randomUuid();
    await db.execute(sql`
      INSERT INTO calendar_events (id,institution_id,title,event_type,temporal_mode,all_day_start_date,all_day_end_date,created_by_membership_id)
      VALUES (${nullCreatorId}::uuid,${instB}::uuid,'ev-null','general','all_day','2026-01-02','2026-01-02',NULL)
    `);
    const sameId = randomUuid();
    await db.execute(sql`
      INSERT INTO calendar_events (id,institution_id,title,event_type,temporal_mode,all_day_start_date,all_day_end_date,created_by_membership_id)
      VALUES (${sameId}::uuid,${instA}::uuid,'ev-same','general','all_day','2026-01-03','2026-01-03',${memberA}::uuid)
    `);
    const rows = await db.execute<{ id: string }>(sql`SELECT id FROM calendar_events WHERE id IN (${nullCreatorId}::uuid,${sameId}::uuid)`);
    expect(rows).toHaveLength(2);

    // deletion behavior: deleting creator membership must SET NULL, not cascade/delete event
    const tempUser = randomUuid();
    const tempMember = randomUuid();
    const eventId = randomUuid();
    await db.execute(sql`INSERT INTO application_users (id,email,status) VALUES (${tempUser}::uuid,${uniqueEmail("p22tmpce")},'active')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${tempMember}::uuid,${instA}::uuid,${tempUser}::uuid,'active')`);
    await db.execute(sql`INSERT INTO calendar_events (id,institution_id,title,event_type,temporal_mode,all_day_start_date,all_day_end_date,created_by_membership_id) VALUES (${eventId}::uuid,${instA}::uuid,'ev-del','general','all_day','2026-03-01','2026-03-01',${tempMember}::uuid)`);
    await db.execute(sql`DELETE FROM institution_memberships WHERE id=${tempMember}::uuid`);
    const after = await db.execute<{ created_by_membership_id: string | null }>(sql`SELECT created_by_membership_id FROM calendar_events WHERE id=${eventId}::uuid`);
    expect(after).toHaveLength(1);
    expect(after[0]?.created_by_membership_id).toBeNull();
    await db.execute(sql`DELETE FROM application_users WHERE id=${tempUser}::uuid`);
  });

  it("holidays rejects cross-institution creator, allows null and same-institution creator; SET NULL preserved on membership delete", async () => {
    await expect(db.execute(sql`
      INSERT INTO holidays (id,institution_id,name,start_date,end_date,created_by_membership_id)
      VALUES (${randomUuid()}::uuid,${instB}::uuid,'h','2026-02-01','2026-02-01',${memberA}::uuid)
    `)).rejects.toMatchObject({ cause: { code: "23503" } });

    const nullId = randomUuid();
    await db.execute(sql`
      INSERT INTO holidays (id,institution_id,name,start_date,end_date,created_by_membership_id)
      VALUES (${nullId}::uuid,${instB}::uuid,'h-null','2026-02-02','2026-02-02',NULL)
    `);

    // deletion behavior: deleting creator membership must SET NULL, not cascade/delete holiday
    const tempUser = randomUuid();
    const tempMember = randomUuid();
    const holidayId = randomUuid();
    await db.execute(sql`INSERT INTO application_users (id,email,status) VALUES (${tempUser}::uuid,${uniqueEmail("p22tmp")},'active')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${tempMember}::uuid,${instA}::uuid,${tempUser}::uuid,'active')`);
    await db.execute(sql`INSERT INTO holidays (id,institution_id,name,start_date,end_date,created_by_membership_id) VALUES (${holidayId}::uuid,${instA}::uuid,'h-del','2026-03-01','2026-03-01',${tempMember}::uuid)`);
    await db.execute(sql`DELETE FROM institution_memberships WHERE id=${tempMember}::uuid`);
    const rows = await db.execute<{ created_by_membership_id: string | null }>(sql`SELECT created_by_membership_id FROM holidays WHERE id=${holidayId}::uuid`);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.created_by_membership_id).toBeNull();
    await db.execute(sql`DELETE FROM application_users WHERE id=${tempUser}::uuid`);
  });
});
