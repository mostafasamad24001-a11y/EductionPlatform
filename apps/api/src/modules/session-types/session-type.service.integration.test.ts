import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import {
  academic_cohorts, academic_terms, academic_years, application_users, institution_memberships, institutions, scheduled_sessions,
  session_types, subject_offerings, subjects,
} from "@education-template/database/schema";
import * as schema from "@education-template/database/schema";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
const { requireActiveSessionTypeLocked, sessionTypeService } = await import("./session-type.service.js");

const institutionIds: string[] = [];
const sessionIds: string[] = [];

async function context() {
  const [institution] = await db.insert(institutions).values({ name: "Type concurrency", slug: `type-${randomUuid().slice(0, 8)}` }).returning();
  institutionIds.push(institution!.id);
  const [user] = await db.insert(application_users).values({ email: uniqueEmail("type"), status: "active", display_name: "Type User" }).returning();
  const [membership] = await db.insert(institution_memberships).values({ institution_id: institution!.id, user_id: user!.id, status: "active" }).returning();
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: `Year ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: `Term ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: `Cohort ${randomUuid()}` }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: `Subject ${randomUuid()}` }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  return { institutionId: institution!.id, offeringId: offering!.id, membershipId: membership!.id };
}

beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  if (sessionIds.length) await db.delete(scheduled_sessions).where(inArray(scheduled_sessions.id, sessionIds));
  const { audit_logs: _al } = await import("@education-template/database/schema");
  for (const institutionId of institutionIds) {
    await db.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(_al).where(eq(_al.institution_id, institutionId));
    });
    await db.delete(institution_memberships).where(eq(institution_memberships.institution_id, institutionId));
    await db.delete(session_types).where(eq(session_types.institution_id, institutionId));
    await db.delete(subject_offerings).where(eq(subject_offerings.institution_id, institutionId));
    await db.delete(subjects).where(eq(subjects.institution_id, institutionId));
    await db.delete(academic_terms).where(eq(academic_terms.institution_id, institutionId));
    await db.delete(academic_cohorts).where(eq(academic_cohorts.institution_id, institutionId));
    await db.delete(academic_years).where(eq(academic_years.institution_id, institutionId));
    await db.delete(institutions).where(eq(institutions.id, institutionId));
  }
  await closeTestDb();
});

describe("session type live PostgreSQL behavior", () => {
  it("maps concurrent case-insensitive name uniqueness to one domain failure", async () => {
    const { institutionId, membershipId } = await context();
    const results = await Promise.allSettled([
      sessionTypeService.create(institutionId, { name: "Lecture Alpha", code: "A-1" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
      sessionTypeService.create(institutionId, { name: "lecture alpha", code: "A-2" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(failure?.reason).toMatchObject({ code: "SESSION_TYPE_NAME_DUPLICATE", statusCode: 409 });
    const rows = await db.select().from(session_types).where(eq(session_types.institution_id, institutionId));
    expect(rows.filter((row) => row.name.toLowerCase() === "lecture alpha")).toHaveLength(1);
  });

  it("maps concurrent case-insensitive code uniqueness and preserves no-op updatedAt", async () => {
    const { institutionId, membershipId } = await context();
    const results = await Promise.allSettled([
      sessionTypeService.create(institutionId, { name: "Lab One", code: "LAB-01" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
      sessionTypeService.create(institutionId, { name: "Lab Two", code: "lab-01" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
    ]);
    const success = results.find((result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof sessionTypeService.create>>> => result.status === "fulfilled");
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(failure?.reason).toMatchObject({ code: "SESSION_TYPE_CODE_DUPLICATE", statusCode: 409 });
    const noOp = await sessionTypeService.update(institutionId, success!.value.id, { name: ` ${success!.value.name} ` }, createTestActor({ institutionId, actorMembershipId: membershipId }));
    expect(noOp.updatedAt).toEqual(success!.value.updatedAt);
  });

  it("holds the production FOR SHARE lock through scheduling commit before archival", async () => {
    const { institutionId, offeringId, membershipId } = await context();
    const type = await sessionTypeService.create(institutionId, { name: `Tutorial ${randomUuid().slice(0, 6)}` }, createTestActor({ institutionId, actorMembershipId: membershipId }));
    let markHeld!: () => void; const held = new Promise<void>((resolve) => { markHeld = resolve; });
    let release!: () => void; const released = new Promise<void>((resolve) => { release = resolve; });
    const scheduling = db.transaction(async (tx) => {
      await requireActiveSessionTypeLocked(tx, institutionId, type.id);
      const [session] = await tx.insert(scheduled_sessions).values({ institution_id: institutionId,
        subject_offering_id: offeringId, date: "2026-10-01", start_time: "09:00", end_time: "10:00",
        status: "scheduled", session_type_id: type.id }).returning();
      sessionIds.push(session!.id); markHeld(); await released;
    });
    await held;
    let archiveSettled = false;
    const archival = sessionTypeService.update(institutionId, type.id, { status: "archived" }, createTestActor({ institutionId, actorMembershipId: membershipId }))
      .finally(() => { archiveSettled = true; });
    let blocked = false;
    for (let attempt = 0; attempt < 100 && !blocked; attempt += 1) {
      const rows = await db.execute<{ blocked: boolean }>(sql`SELECT EXISTS (
        SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()
          AND wait_event_type='Lock' AND query ILIKE 'update%session_types%') AS blocked`);
      blocked = Boolean(rows[0]?.blocked);
      if (!blocked) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(blocked).toBe(true); expect(archiveSettled).toBe(false);
    release(); await scheduling; const archived = await archival;
    expect(archived.status).toBe("archived");
    const [historical] = await db.select().from(scheduled_sessions).where(eq(scheduled_sessions.session_type_id, type.id));
    expect(historical?.status).toBe("scheduled");
  }, 30000);
});
