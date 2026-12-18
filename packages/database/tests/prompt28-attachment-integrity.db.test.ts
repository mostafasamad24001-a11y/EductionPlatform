import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail, uniqueSlug } from "./helpers.js";

/**
 * Prompt 28 — actual PostgreSQL enforcement for attachment integrity.
 *
 * Everything below runs on the disposable TEST database. It verifies that the
 * forward-only 0064 migration is not merely present in the journal: its checks
 * and uniqueness are enforced by PostgreSQL, RLS remains enabled, and the
 * cleanup predicate can never select a ready (historical) attachment.
 */
describe("Prompt 28 attachment integrity (migration 0064)", () => {
  let db: ReturnType<typeof getTestDb>;
  const instA = randomUuid();
  const instB = randomUuid();
  const userA = randomUuid();
  const memberA = randomUuid();
  const yearA = randomUuid();
  const programA = randomUuid();
  const levelA = randomUuid();
  const cohortA = randomUuid();
  const termA = randomUuid();
  const subjectA = randomUuid();
  const offeringA = randomUuid();
  const assignmentA = randomUuid();
  const contentA = randomUuid();
  const caseA = randomUuid();
  const messageA = randomUuid();
  const validHash = "a".repeat(64);

  async function insertContentItem(): Promise<string> {
    const id = randomUuid();
    await db.execute(sql`
      INSERT INTO content_items (id, institution_id, subject_offering_id, title, content_type,
                                 status, created_by_membership_id, updated_by_membership_id)
      VALUES (${id}::uuid, ${instA}::uuid, ${offeringA}::uuid, 'File', 'file',
              'draft', ${memberA}::uuid, ${memberA}::uuid)
    `);
    return id;
  }

  beforeAll(async () => {
    db = getTestDb();
    await db.execute(sql`
      INSERT INTO institutions (id, name, slug, status)
      VALUES (${instA}::uuid, 'P28 A', ${uniqueSlug("p28a")}, 'active'),
             (${instB}::uuid, 'P28 B', ${uniqueSlug("p28b")}, 'active')
    `);
    await db.execute(sql`
      INSERT INTO application_users (id, email, status)
      VALUES (${userA}::uuid, ${uniqueEmail("p28a")}, 'active')
    `);
    await db.execute(sql`
      INSERT INTO institution_memberships (id, institution_id, user_id, status)
      VALUES (${memberA}::uuid, ${instA}::uuid, ${userA}::uuid, 'active')
    `);
    await db.execute(sql`
      INSERT INTO academic_years (id, institution_id, name, start_date, end_date, status)
      VALUES (${yearA}::uuid, ${instA}::uuid, 'Y', '2026-01-01', '2026-12-31', 'active')
    `);
    await db.execute(sql`
      INSERT INTO academic_programs (id, institution_id, name)
      VALUES (${programA}::uuid, ${instA}::uuid, 'P')
    `);
    await db.execute(sql`
      INSERT INTO academic_levels (id, institution_id, academic_program_id, sequence, name)
      VALUES (${levelA}::uuid, ${instA}::uuid, ${programA}::uuid, 1, 'L')
    `);
    await db.execute(sql`
      INSERT INTO academic_cohorts (id, institution_id, academic_year_id, academic_program_id, name)
      VALUES (${cohortA}::uuid, ${instA}::uuid, ${yearA}::uuid, ${programA}::uuid, 'C')
    `);
    await db.execute(sql`
      INSERT INTO academic_terms (id, institution_id, academic_year_id, name, start_date, end_date, status, sequence)
      VALUES (${termA}::uuid, ${instA}::uuid, ${yearA}::uuid, 'T', '2026-01-01', '2026-06-30', 'active', 1)
    `);
    await db.execute(sql`
      INSERT INTO subjects (id, institution_id, name)
      VALUES (${subjectA}::uuid, ${instA}::uuid, 'S')
    `);
    await db.execute(sql`
      INSERT INTO subject_offerings (id, institution_id, subject_id, academic_term_id, academic_cohort_id, status)
      VALUES (${offeringA}::uuid, ${instA}::uuid, ${subjectA}::uuid, ${termA}::uuid, ${cohortA}::uuid, 'active')
    `);
    await db.execute(sql`
      INSERT INTO assignments (id, institution_id, subject_offering_id, title, instructions,
                               created_by_membership_id, updated_by_membership_id, status)
      VALUES (${assignmentA}::uuid, ${instA}::uuid, ${offeringA}::uuid, 'A', 'D',
              ${memberA}::uuid, ${memberA}::uuid, 'draft')
    `);
    await db.execute(sql`
      INSERT INTO content_items (id, institution_id, subject_offering_id, title, content_type,
                                 status, created_by_membership_id, updated_by_membership_id)
      VALUES (${contentA}::uuid, ${instA}::uuid, ${offeringA}::uuid, 'File', 'file',
              'draft', ${memberA}::uuid, ${memberA}::uuid)
    `);
    await db.execute(sql`
      INSERT INTO support_cases (id, institution_id, requester_membership_id, case_number,
                                 subject, status, version)
      VALUES (${caseA}::uuid, ${instA}::uuid, ${memberA}::uuid, 'SC-000028', 'Integrity', 'open', 1)
    `);
    await db.execute(sql`
      INSERT INTO support_case_messages (id, institution_id, case_id, author_membership_id,
                                         visibility, body)
      VALUES (${messageA}::uuid, ${instA}::uuid, ${caseA}::uuid, ${memberA}::uuid, 'public', 'body')
    `);
  });

  afterAll(async () => {
    await db.execute(sql`DELETE FROM content_attachments WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM support_case_attachments WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM assignment_attachments WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM support_case_messages WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM support_cases WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM content_items WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM assignments WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM subject_offerings WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM subjects WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_terms WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_cohorts WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_levels WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_programs WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM academic_years WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM institution_memberships WHERE institution_id IN (${instA}::uuid, ${instB}::uuid)`);
    await db.execute(sql`DELETE FROM application_users WHERE id = ${userA}::uuid`);
    await db.execute(sql`DELETE FROM institutions WHERE id IN (${instA}::uuid, ${instB}::uuid)`);
    await closeTestDb();
  });

  it("installs the integrity checks, uniqueness and RLS on every attachment table", async () => {
    const constraints = await db.execute<{ name: string }>(sql`
      SELECT conname AS name FROM pg_constraint
      WHERE conname IN ('content_attachments_sha256_check',
                        'support_case_attachments_sha256_check')
    `);
    expect(new Set(constraints.map((row) => row.name))).toEqual(new Set([
      "content_attachments_sha256_check",
      "support_case_attachments_sha256_check",
    ]));

    // Drizzle declares this as a unique INDEX (not a table constraint), so
    // verify it through the catalog view that actually owns indexes.
    const indexes = await db.execute<{ name: string }>(sql`
      SELECT indexname AS name FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname = 'assignment_attachments_institution_file_key_unique'
    `);
    expect(indexes.map((row) => row.name)).toEqual([
      "assignment_attachments_institution_file_key_unique",
    ]);

    const rls = await db.execute<{ name: string }>(sql`
      SELECT c.relname AS name FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname IN ('content_attachments', 'support_case_attachments', 'assignment_attachments')
        AND c.relrowsecurity
    `);
    expect(new Set(rls.map((row) => row.name))).toEqual(new Set([
      "content_attachments",
      "support_case_attachments",
      "assignment_attachments",
    ]));
  });

  it("rejects non-hex digests in content and support metadata but accepts a real SHA-256", async () => {
    const contentId = randomUuid();
    await expect(db.execute(sql`
      INSERT INTO content_attachments (id, institution_id, subject_offering_id, content_item_id,
                                       object_key, original_filename, mime_type, byte_size, content_sha256)
      VALUES (${contentId}::uuid, ${instA}::uuid, ${offeringA}::uuid, ${contentA}::uuid,
              ${`p28-bad-${contentId}`}, 'bad.pdf', 'application/pdf', 4, 'not-a-digest')
    `)).rejects.toMatchObject({ cause: { code: "23514" } });

    const goodContentId = randomUuid();
    const goodContentItem = await insertContentItem();
    await db.execute(sql`
      INSERT INTO content_attachments (id, institution_id, subject_offering_id, content_item_id,
                                       object_key, original_filename, mime_type, byte_size, content_sha256)
      VALUES (${goodContentId}::uuid, ${instA}::uuid, ${offeringA}::uuid, ${goodContentItem}::uuid,
              ${`p28-good-${goodContentId}`}, 'good.pdf', 'application/pdf', 4, ${validHash})
    `);
    const content = await db.execute<{ content_sha256: string }>(sql`
      SELECT content_sha256 FROM content_attachments WHERE id = ${goodContentId}::uuid
    `);
    expect(content[0]?.content_sha256).toBe(validHash);

    const badSupportId = randomUuid();
    await expect(db.execute(sql`
      INSERT INTO support_case_attachments (id, institution_id, message_id, object_key,
                                            original_filename, content_type, byte_size, content_sha256)
      VALUES (${badSupportId}::uuid, ${instA}::uuid, ${messageA}::uuid,
              ${`p28-support-bad-${badSupportId}`}, 'bad.pdf', 'application/pdf', 4, 'BAD')
    `)).rejects.toMatchObject({ cause: { code: "23514" } });

    const goodSupportId = randomUuid();
    const objectKey = `institutions/${instA}/support/cases/${caseA}/messages/${messageA}/${goodSupportId}`;
    await db.execute(sql`
      INSERT INTO support_case_attachments (id, institution_id, message_id, object_key,
                                            original_filename, content_type, byte_size, content_sha256)
      VALUES (${goodSupportId}::uuid, ${instA}::uuid, ${messageA}::uuid, ${objectKey},
              'good.pdf', 'application/pdf', 4, ${validHash})
    `);
    const support = await db.execute<{ content_sha256: string }>(sql`
      SELECT content_sha256 FROM support_case_attachments WHERE id = ${goodSupportId}::uuid
    `);
    expect(support[0]?.content_sha256).toBe(validHash);

    // The same canonical object cannot be linked twice inside one tenant.
    await expect(db.execute(sql`
      INSERT INTO support_case_attachments (id, institution_id, message_id, object_key,
                                            original_filename, content_type, byte_size, content_sha256)
      VALUES (${randomUuid()}::uuid, ${instA}::uuid, ${messageA}::uuid, ${objectKey},
              'dup.pdf', 'application/pdf', 4, ${validHash})
    `)).rejects.toMatchObject({ cause: { code: "23505" } });
  });

  it("prevents duplicate assignment attachment file keys inside one tenant", async () => {
    const fileKey = `institutions/${instA}/assignments/${assignmentA}/${randomUuid()}`;
    await db.execute(sql`
      INSERT INTO assignment_attachments (id, institution_id, assignment_id, file_key, position)
      VALUES (${randomUuid()}::uuid, ${instA}::uuid, ${assignmentA}::uuid, ${fileKey}, 1)
    `);
    await expect(db.execute(sql`
      INSERT INTO assignment_attachments (id, institution_id, assignment_id, file_key, position)
      VALUES (${randomUuid()}::uuid, ${instA}::uuid, ${assignmentA}::uuid, ${fileKey}, 2)
    `)).rejects.toMatchObject({ cause: { code: "23505" } });
  });

  it("never selects a ready attachment for cleanup, only expired pending work", async () => {
    const historicalId = randomUuid();
    const pendingId = randomUuid();
    const historicalItem = await insertContentItem();
    const pendingItem = await insertContentItem();
    await db.execute(sql`
      INSERT INTO content_attachments (id, institution_id, subject_offering_id, content_item_id,
                                       object_key, original_filename, mime_type, byte_size,
                                       storage_state, upload_expires_at, content_sha256)
      VALUES (${historicalId}::uuid, ${instA}::uuid, ${offeringA}::uuid, ${historicalItem}::uuid,
              ${`p28-ready-${historicalId}`}, 'ready.pdf', 'application/pdf', 4,
              'ready', '2020-01-01T00:00:00Z', ${validHash}),
             (${pendingId}::uuid, ${instA}::uuid, ${offeringA}::uuid, ${pendingItem}::uuid,
              ${`p28-pending-${pendingId}`}, 'pending.pdf', 'application/pdf', 4,
              'pending_upload', '2020-01-01T00:00:00Z', NULL)
    `);
    const candidates = await db.execute<{ id: string }>(sql`
      SELECT id FROM content_attachments
      WHERE storage_state IN ('pending_upload', 'cleanup_pending')
        AND upload_expires_at IS NOT NULL
        AND upload_expires_at <= NOW()
        AND institution_id = ${instA}::uuid
    `);
    const ids = candidates.map((row) => row.id);
    expect(ids).toContain(pendingId);
    expect(ids).not.toContain(historicalId);
  });
});
