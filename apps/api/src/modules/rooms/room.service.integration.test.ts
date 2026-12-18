import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { closeTestDb, getTestDb, randomUuid } from "@education-template/database/tests/helpers";
import {
  academic_cohorts, academic_terms, academic_years, application_users, institution_memberships,
  institutions, rooms, scheduled_sessions, subject_offerings, subjects,
} from "@education-template/database/schema";
import * as schema from "@education-template/database/schema";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let testDb: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => testDb, closeDb: vi.fn() }));
const { requireActiveRoomLocked, roomService } = await import("./room.service.js");

const institutionIds: string[] = [];
const roomIds: string[] = [];
const userIds: string[] = [];
const membershipIds: string[] = [];
let lockInstitutionId: string; let lockOfferingId: string; let lockMembershipId: string;

async function createInstitution(label: string) {
  const [row] = await testDb.insert(institutions).values({ name: label, slug: `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUuid().slice(0, 6)}` }).returning();
  institutionIds.push(row!.id);
  const [user] = await testDb.insert(application_users).values({ email: `room-${randomUuid()}@test.example.com`, status: "active", display_name: "Room Actor" }).returning();
  userIds.push(user!.id);
  const [membership] = await testDb.insert(institution_memberships).values({ institution_id: row!.id, user_id: user!.id, status: "active" }).returning();
  membershipIds.push(membership!.id);
  return { institutionId: row!.id, membershipId: membership!.id };
}

beforeAll(async () => {
  testDb = getTestDb();
  const lockCtx = await createInstitution("Room lock race");
  lockInstitutionId = lockCtx.institutionId;
  lockMembershipId = lockCtx.membershipId;
  const [year] = await testDb.insert(academic_years).values({ institution_id: lockInstitutionId, name: `Year ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await testDb.insert(academic_terms).values({ institution_id: lockInstitutionId, academic_year_id: year!.id, sequence: 1, name: `Term ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await testDb.insert(academic_cohorts).values({ institution_id: lockInstitutionId, academic_year_id: year!.id, name: `Cohort ${randomUuid()}` }).returning();
  const [subject] = await testDb.insert(subjects).values({ institution_id: lockInstitutionId, name: `Subject ${randomUuid()}` }).returning();
  const [offering] = await testDb.insert(subject_offerings).values({ institution_id: lockInstitutionId, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  lockOfferingId = offering!.id;
});

afterAll(async () => {
  if (!testDb) return;
  await testDb.delete(scheduled_sessions).where(eq(scheduled_sessions.institution_id, lockInstitutionId));
  if (institutionIds.length) await testDb.delete(rooms).where(inArray(rooms.institution_id, institutionIds)).catch(() => {});
  await testDb.delete(subject_offerings).where(eq(subject_offerings.institution_id, lockInstitutionId));
  await testDb.delete(subjects).where(eq(subjects.institution_id, lockInstitutionId));
  await testDb.delete(academic_cohorts).where(eq(academic_cohorts.institution_id, lockInstitutionId));
  await testDb.delete(academic_terms).where(eq(academic_terms.institution_id, lockInstitutionId));
  await testDb.delete(academic_years).where(eq(academic_years.institution_id, lockInstitutionId));
  const { audit_logs } = await import("@education-template/database/schema");
  if (institutionIds.length) {
    await testDb.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(audit_logs).where(inArray(audit_logs.institution_id, institutionIds));
    });
  }
  if (membershipIds.length) await testDb.delete(institution_memberships).where(inArray(institution_memberships.id, membershipIds));
  if (userIds.length) await testDb.delete(application_users).where(inArray(application_users.id, userIds));
  for (const id of institutionIds) await testDb.delete(institutions).where(eq(institutions.id, id));
  await closeTestDb();
});

describe("room service live PostgreSQL concurrency", () => {
  it("maps concurrent case-insensitive room-name uniqueness to one exact domain error", async () => {
    const { institutionId, membershipId } = await createInstitution("Room name concurrency");
    const results = await Promise.allSettled([
      roomService.create(institutionId, { name: "Room Alpha", code: "ALPHA-A" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
      roomService.create(institutionId, { name: "room alpha", code: "ALPHA-B" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
    ]);
    const successes = results.filter((result) => result.status === "fulfilled");
    const failures = results.filter((result) => result.status === "rejected") as PromiseRejectedResult[];
    expect(successes).toHaveLength(1); expect(failures).toHaveLength(1);
    expect(failures[0]!.reason).toMatchObject({ code: "ROOM_NAME_DUPLICATE", statusCode: 409 });
    const persisted = (await testDb.select().from(rooms).where(eq(rooms.institution_id, institutionId)))
      .filter((room) => room.name.toLowerCase() === "room alpha");
    roomIds.push(...persisted.map((room) => room.id)); expect(persisted).toHaveLength(1);
  });

  it("maps concurrent case-insensitive room-code uniqueness to one exact domain error", async () => {
    const { institutionId, membershipId } = await createInstitution("Room code concurrency");
    const results = await Promise.allSettled([
      roomService.create(institutionId, { name: "Code Room A", code: "LAB-01" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
      roomService.create(institutionId, { name: "Code Room B", code: "lab-01" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
    ]);
    const successes = results.filter((result) => result.status === "fulfilled");
    const failures = results.filter((result) => result.status === "rejected") as PromiseRejectedResult[];
    expect(successes).toHaveLength(1); expect(failures).toHaveLength(1);
    expect(failures[0]!.reason).toMatchObject({ code: "ROOM_CODE_DUPLICATE", statusCode: 409 });
    const persisted = (await testDb.select().from(rooms).where(eq(rooms.institution_id, institutionId)))
      .filter((room) => room.code?.toLowerCase() === "lab-01");
    roomIds.push(...persisted.map((room) => room.id)); expect(persisted).toHaveLength(1);
  });

  it("holds the scheduling FOR SHARE lock until commit, then allows normal archival", async () => {
    const room = await roomService.create(lockInstitutionId, { name: `Lock room ${randomUuid().slice(0, 6)}` }, createTestActor({ institutionId: lockInstitutionId, actorMembershipId: lockMembershipId })); roomIds.push(room.id);
    let lockHeld!: () => void; const held = new Promise<void>((resolve) => { lockHeld = resolve; });
    let release!: () => void; const released = new Promise<void>((resolve) => { release = resolve; });
    const scheduling = testDb.transaction(async (tx) => {
      await requireActiveRoomLocked(tx, lockInstitutionId, room.id);
      await tx.insert(scheduled_sessions).values({ institution_id: lockInstitutionId, subject_offering_id: lockOfferingId,
        date: "2026-12-01", start_time: "09:00", end_time: "10:00", status: "scheduled", room_id: room.id });
      lockHeld(); await released;
    });
    await held;
    let archiveSettled = false;
    const archival = roomService.update(lockInstitutionId, room.id, { status: "archived" }, createTestActor({ institutionId: lockInstitutionId, actorMembershipId: lockMembershipId })).finally(() => { archiveSettled = true; });
    let blocked = false;
    for (let attempt = 0; attempt < 100 && !blocked; attempt += 1) {
      const rows = await testDb.execute<{ blocked: boolean }>(sql`SELECT EXISTS (
        SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND pid <> pg_backend_pid()
          AND wait_event_type = 'Lock' AND query ILIKE 'update%rooms%'
      ) AS blocked`);
      blocked = Boolean(rows[0]?.blocked);
      if (!blocked) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(blocked).toBe(true); expect(archiveSettled).toBe(false);
    release(); await scheduling; const archived = await archival;
    expect(archived.status).toBe("archived");
    const sessions = await testDb.select().from(scheduled_sessions).where(eq(scheduled_sessions.room_id, room.id));
    expect(sessions).toHaveLength(1); expect(sessions[0]!.status).toBe("scheduled");
  }, 30000);
});
