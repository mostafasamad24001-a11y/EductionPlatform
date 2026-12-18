import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail, uniqueSlug } from "./helpers.js";

function getUrl() {
  const url = process.env["TEST_DATABASE_URL"];
  if (!url) throw new Error("TEST_DATABASE_URL required");
  return url;
}

describe("Prompt 26 academic concurrency invariants (independent connections)", () => {
  let db: ReturnType<typeof getTestDb>;
  const inst = randomUuid();
  const user = randomUuid();
  const member = randomUuid();
  const year = randomUuid();
  const term = randomUuid();
  const cohort = randomUuid();
  const subject = randomUuid();
  const offering = randomUuid();
  const academicEnrollment = randomUuid();
  const offeringEnrollment = randomUuid();
  const assessment = randomUuid();
  const question = randomUuid();
  const choice = randomUuid();

  beforeAll(async () => {
    db = getTestDb();
    await db.execute(sql`INSERT INTO institutions (id,name,slug,status,timezone) VALUES (${inst}::uuid,'P26',${uniqueSlug("p26")},'active','Asia/Baghdad')`);
    await db.execute(sql`INSERT INTO application_users (id,email,status,display_name) VALUES (${user}::uuid,${uniqueEmail("p26")},'active','S')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${member}::uuid,${inst}::uuid,${user}::uuid,'active')`);
    await db.execute(sql`INSERT INTO academic_years (id,institution_id,name,start_date,end_date,status) VALUES (${year}::uuid,${inst}::uuid,'Y','2026-01-01','2026-12-31','active')`);
    await db.execute(sql`INSERT INTO academic_terms (id,institution_id,academic_year_id,name,start_date,end_date,status,sequence) VALUES (${term}::uuid,${inst}::uuid,${year}::uuid,'T','2026-01-01','2026-06-30','active',1)`);
    await db.execute(sql`INSERT INTO academic_cohorts (id,institution_id,academic_year_id,name) VALUES (${cohort}::uuid,${inst}::uuid,${year}::uuid,'C')`);
    await db.execute(sql`INSERT INTO subjects (id,institution_id,name) VALUES (${subject}::uuid,${inst}::uuid,'Sub')`);
    await db.execute(sql`INSERT INTO subject_offerings (id,institution_id,subject_id,academic_term_id,academic_cohort_id,status) VALUES (${offering}::uuid,${inst}::uuid,${subject}::uuid,${term}::uuid,${cohort}::uuid,'active')`);
    await db.execute(sql`INSERT INTO academic_enrollments (id,institution_id,academic_cohort_id,institution_membership_id,status) VALUES (${academicEnrollment}::uuid,${inst}::uuid,${cohort}::uuid,${member}::uuid,'active')`);
    await db.execute(sql`INSERT INTO offering_enrollments (id,institution_id,academic_enrollment_id,institution_membership_id,subject_offering_id,status) VALUES (${offeringEnrollment}::uuid,${inst}::uuid,${academicEnrollment}::uuid,${member}::uuid,${offering}::uuid,'active')`);
    await db.execute(sql`INSERT INTO assessments (id,institution_id,subject_offering_id,title,status,max_attempts,shuffle_questions,created_by_membership_id,updated_by_membership_id) VALUES (${assessment}::uuid,${inst}::uuid,${offering}::uuid,'A','published',1,false,${member}::uuid,${member}::uuid)`);
    await db.execute(sql`INSERT INTO assessment_questions (id,institution_id,subject_offering_id,assessment_id,question_type,text,points,sequence) VALUES (${question}::uuid,${inst}::uuid,${offering}::uuid,${assessment}::uuid,'single_choice','Q',1.00,1)`);
    await db.execute(sql`INSERT INTO assessment_question_choices (id,institution_id,subject_offering_id,assessment_id,question_id,text,sequence,is_correct) VALUES (${choice}::uuid,${inst}::uuid,${offering}::uuid,${assessment}::uuid,${question}::uuid,'ok',1,true)`);
  });

  afterAll(async () => {
    // No cleanup of append-only/protected rows; fixture uses unique IDs on disposable DB.
    await closeTestDb();
  });

  it("concurrent first-attempt starts allow only one in_progress attempt (no previous attempts)", async () => {
    const a = postgres(getUrl(), { max: 1 });
    const b = postgres(getUrl(), { max: 1 });
    const ctl = postgres(getUrl(), { max: 1 });
    const barrier = "p26_attempt_start_barrier";
    try {
      await ctl`SELECT pg_advisory_lock(hashtext(${barrier}))`;
      const run = async (c: ReturnType<typeof postgres>, attemptId: string) => {
        return c.begin(async (tx) => {
          await tx`SELECT pg_advisory_lock(hashtext(${barrier}))`;
          const prior = await tx.unsafe<{ status: string }[]>(
            `SELECT status FROM assessment_attempts WHERE institution_id = $1 AND assessment_id = $2 AND offering_enrollment_id = $3 ORDER BY attempt_number ASC FOR UPDATE`,
            [inst, assessment, offeringEnrollment],
          );
          if (prior.some((r) => r.status === "in_progress")) throw new Error("IN_PROGRESS");
          const priorCount = prior.filter((r) => r.status !== "archived").length;
          if (priorCount + 1 > 1) throw new Error("MAX");
          await tx.unsafe(
            `INSERT INTO assessment_attempts (id,institution_id,subject_offering_id,assessment_id,offering_enrollment_id,attempt_number,status,started_at,question_order)
             VALUES ($1,$2,$3,$4,$5,$6,'in_progress',now(),'[]'::jsonb)`,
            [attemptId, inst, offering, assessment, offeringEnrollment, priorCount + 1],
          );
          await tx`SELECT pg_advisory_unlock(hashtext(${barrier}))`;
        });
      };

      const p1 = run(a, randomUuid());
      const p2 = run(b, randomUuid());
      await new Promise((r) => setTimeout(r, 200));
      await ctl`SELECT pg_advisory_unlock(hashtext(${barrier}))`;
      const results = await Promise.allSettled([p1, p2]);

      const fulfilled = results.filter((r) => r.status === "fulfilled").length;
      const rejected = results.filter((r) => r.status === "rejected").length;
      expect(fulfilled).toBe(1);
      expect(rejected).toBe(1);

      const rows = await db.execute<{ id: string; status: string }>(
        sql`SELECT id, status FROM assessment_attempts WHERE institution_id=${inst}::uuid AND assessment_id=${assessment}::uuid AND offering_enrollment_id=${offeringEnrollment}::uuid`,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]?.status).toBe("in_progress");
    } finally {
      await ctl.end();
      await a.end();
      await b.end();
    }
  });

  it("duplicate academic enrollment (same membership+cohort) is rejected by DB uniqueness under concurrency", async () => {
    const a = postgres(getUrl(), { max: 1 });
    const b = postgres(getUrl(), { max: 1 });
    const ctl = postgres(getUrl(), { max: 1 });
    const mUser = randomUuid();
    const m = randomUuid();
    await db.execute(sql`INSERT INTO application_users (id,email,status) VALUES (${mUser}::uuid,${uniqueEmail("p26e")},'active')`);
    await db.execute(sql`INSERT INTO institution_memberships (id,institution_id,user_id,status) VALUES (${m}::uuid,${inst}::uuid,${mUser}::uuid,'active')`);
    const barrier = "p26_enr_barrier";
    try {
      await ctl`SELECT pg_advisory_lock(hashtext(${barrier}))`;
      const run = async (c: ReturnType<typeof postgres>) =>
        c.begin(async (tx) => {
          await tx`SELECT pg_advisory_lock(hashtext(${barrier}))`;
          await tx.unsafe(
            `INSERT INTO academic_enrollments (id,institution_id,academic_cohort_id,institution_membership_id,status) VALUES ($1,$2,$3,$4,'active')`,
            [randomUuid(), inst, cohort, m],
          );
          await tx`SELECT pg_advisory_unlock(hashtext(${barrier}))`;
        });
      const p1 = run(a);
      const p2 = run(b);
      await new Promise((r) => setTimeout(r, 200));
      await ctl`SELECT pg_advisory_unlock(hashtext(${barrier}))`;
      const results = await Promise.allSettled([p1, p2]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
      const rows = await db.execute<{ id: string }>(
        sql`SELECT id FROM academic_enrollments WHERE institution_id=${inst}::uuid AND institution_membership_id=${m}::uuid AND academic_cohort_id=${cohort}::uuid`,
      );
      expect(rows).toHaveLength(1);
    } finally {
      await ctl.end();
      await a.end();
      await b.end();
    }
  });

  it("duplicate assignment submission (same assignment+enrollment) is rejected by DB uniqueness under concurrency", async () => {
    const a = postgres(getUrl(), { max: 1 });
    const b = postgres(getUrl(), { max: 1 });
    const ctl = postgres(getUrl(), { max: 1 });
    const assignment = randomUuid();
    await db.execute(sql`INSERT INTO assignments (id,institution_id,subject_offering_id,title,status,created_by_membership_id,updated_by_membership_id) VALUES (${assignment}::uuid,${inst}::uuid,${offering}::uuid,'HW','published',${member}::uuid,${member}::uuid)`);
    const barrier = "p26_sub_barrier";
    try {
      await ctl`SELECT pg_advisory_lock(hashtext(${barrier}))`;
      const run = async (c: ReturnType<typeof postgres>, text: string) =>
        c.begin(async (tx) => {
          await tx`SELECT pg_advisory_lock(hashtext(${barrier}))`;
          await tx.unsafe(
            `INSERT INTO assignment_submissions (id,institution_id,subject_offering_id,assignment_id,offering_enrollment_id,text_content,submitted_at,created_at,updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,now(),now(),now())`,
            [randomUuid(), inst, offering, assignment, offeringEnrollment, text],
          );
          await tx`SELECT pg_advisory_unlock(hashtext(${barrier}))`;
        });
      const p1 = run(a, "one");
      const p2 = run(b, "two");
      await new Promise((r) => setTimeout(r, 200));
      await ctl`SELECT pg_advisory_unlock(hashtext(${barrier}))`;
      const results = await Promise.allSettled([p1, p2]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
      const rows = await db.execute<{ id: string }>(
        sql`SELECT id FROM assignment_submissions WHERE institution_id=${inst}::uuid AND assignment_id=${assignment}::uuid AND offering_enrollment_id=${offeringEnrollment}::uuid`,
      );
      expect(rows).toHaveLength(1);
    } finally {
      await ctl.end();
      await a.end();
      await b.end();
    }
  });
});
