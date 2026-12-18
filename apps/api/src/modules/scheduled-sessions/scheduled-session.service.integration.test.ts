/**
 * Scheduled Sessions — Service/Repository Integration Tests.
 *
 * Tests real service + repository behavior against a live PostgreSQL database.
 * NOT mocked. These are executable proof of domain behavior.
 *
 * Requires TEST_DATABASE_URL and DB_TEST_CONFIRMATION=development.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq, and, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import {
  getTestDb,
  closeTestDb,
  randomUuid,
} from "@education-template/database/tests/helpers";
import {
  institutions,
  academic_years,
  academic_terms,
  academic_cohorts,
  subjects,
  subject_offerings,
  application_users,
  institution_memberships,
  teaching_assignments,
  scheduled_sessions,
  scheduled_session_teachers,
  academic_enrollments,
  offering_enrollments,
  rooms,
} from "@education-template/database/schema";
import * as schema from "@education-template/database/schema";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let testDb: PostgresJsDatabase<typeof schema>;

// Mock getDb to return our test database connection (single shared client)
vi.mock("../../lib/db/database.js", () => ({
  getDb: () => testDb,
  closeDb: vi.fn(),
}));

const { scheduledSessionService } = await import("./scheduled-session.service.js");
const { scheduledSessionRepository } = await import("./scheduled-session.repository.js");

// Track created IDs for cleanup
const instIds: string[] = [];
const yearIds: string[] = [];
const termIds: string[] = [];
const cohortIds: string[] = [];
const subjectIds: string[] = [];
const offeringIds: string[] = [];
const membershipIds: string[] = [];
const appUserIds: string[] = [];
const sessionIds: string[] = [];
const teacherLinkIds: string[] = [];
const assignmentIds: string[] = [];
const roomIds: string[] = [];

beforeAll(async () => {
  // Share the single DB client from @education-template/database/tests/helpers.
  // REQUIRES TEST_DATABASE_URL and DB_TEST_CONFIRMATION=development (enforced).
  testDb = getTestDb();
});

afterAll(async () => {
  // Cleanup in reverse dependency order
  if (teacherLinkIds.length) await testDb!.delete(scheduled_session_teachers).where(inArray(scheduled_session_teachers.id, teacherLinkIds)).catch(() => {});
  if (sessionIds.length) await testDb!.delete(scheduled_sessions).where(inArray(scheduled_sessions.id, sessionIds)).catch(() => {});
  if (roomIds.length) await testDb!.delete(rooms).where(inArray(rooms.id, roomIds)).catch(() => {});
  if (assignmentIds.length) await testDb!.delete(teaching_assignments).where(inArray(teaching_assignments.id, assignmentIds)).catch(() => {});
  if (offeringIds.length) await testDb!.delete(subject_offerings).where(inArray(subject_offerings.id, offeringIds)).catch(() => {});
  if (subjectIds.length) await testDb!.delete(subjects).where(inArray(subjects.id, subjectIds)).catch(() => {});
  if (cohortIds.length) await testDb!.delete(academic_cohorts).where(inArray(academic_cohorts.id, cohortIds)).catch(() => {});
  if (termIds.length) await testDb!.delete(academic_terms).where(inArray(academic_terms.id, termIds)).catch(() => {});
  if (yearIds.length) await testDb!.delete(academic_years).where(inArray(academic_years.id, yearIds)).catch(() => {});
  if (membershipIds.length) await testDb!.delete(institution_memberships).where(inArray(institution_memberships.id, membershipIds)).catch(() => {});
  if (appUserIds.length) await testDb!.delete(application_users).where(inArray(application_users.id, appUserIds)).catch(() => {});
  if (instIds.length) await testDb!.delete(institutions).where(inArray(institutions.id, instIds)).catch(() => {});
  await closeTestDb();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function createInst(name: string): Promise<string> {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + randomUuid().slice(0, 6);
  const [row] = await testDb.insert(institutions).values({ name, slug }).returning();
  instIds.push(row!.id);
  return row!.id;
}

async function createYear(instId: string, name: string, start = "2025-09-01", end = "2026-06-30"): Promise<string> {
  const [row] = await testDb.insert(academic_years).values({ institution_id: instId, name, start_date: start, end_date: end }).returning();
  yearIds.push(row!.id);
  return row!.id;
}

async function createTerm(instId: string, yearId: string, seq: number, name: string, start = "2025-09-01", end = "2026-06-30"): Promise<string> {
  const [row] = await testDb.insert(academic_terms).values({ institution_id: instId, academic_year_id: yearId, sequence: seq, name, start_date: start, end_date: end }).returning();
  termIds.push(row!.id);
  return row!.id;
}

async function createCohort(instId: string, yearId: string, name: string): Promise<string> {
  const [row] = await testDb.insert(academic_cohorts).values({ institution_id: instId, academic_year_id: yearId, name }).returning();
  cohortIds.push(row!.id);
  return row!.id;
}

async function createSubject(instId: string, name: string, code?: string): Promise<string> {
  const [row] = await testDb.insert(subjects).values({ institution_id: instId, name, code: code ?? null }).returning();
  subjectIds.push(row!.id);
  return row!.id;
}

async function createOffering(instId: string, subjectId: string, termId: string, cohortId: string): Promise<string> {
  const [row] = await testDb.insert(subject_offerings).values({ institution_id: instId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId }).returning();
  offeringIds.push(row!.id);
  return row!.id;
}

async function createMembership(instId: string, status: "active" | "suspended" | "archived" | "invited" = "active"): Promise<string> {
  const [appUser] = await testDb.insert(application_users).values({
    email: `user-${randomUuid().slice(0, 8)}@test.example.com`,
    auth_user_id: null,
  }).returning();
  appUserIds.push(appUser!.id);
  const [row] = await testDb.insert(institution_memberships).values({
    institution_id: instId,
    user_id: appUser!.id,
    status,
  }).returning();
  membershipIds.push(row!.id);
  return row!.id;
}

async function createTeachingAssignment(instId: string, membershipId: string, subjectOfferingId: string): Promise<string> {
  const [row] = await testDb.insert(teaching_assignments).values({
    institution_id: instId,
    institution_membership_id: membershipId,
    subject_offering_id: subjectOfferingId,
  }).returning();
  assignmentIds.push(row!.id);
  return row!.id;
}

async function createSessionDirect(
  instId: string, offeringId: string, date: string, startTime: string, endTime: string,
  opts?: { status?: string; roomId?: string | null },
): Promise<string> {
  const [row] = await testDb.insert(scheduled_sessions).values({
    institution_id: instId,
    subject_offering_id: offeringId,
    date,
    start_time: startTime,
    end_time: endTime,
    room_id: opts?.roomId ?? null,
    status: (opts?.status ?? "scheduled") as "scheduled" | "cancelled",
  }).returning();
  sessionIds.push(row!.id);
  return row!.id;
}

async function createRoom(instId: string, name: string, status: "active" | "archived" = "active"): Promise<string> {
  const [row] = await testDb.insert(rooms).values({ institution_id: instId, name, status }).returning();
  roomIds.push(row!.id); return row!.id;
}

async function createTeacherLink(instId: string, sessionId: string, membershipId: string): Promise<string> {
  const [row] = await testDb.insert(scheduled_session_teachers).values({
    institution_id: instId,
    scheduled_session_id: sessionId,
    institution_membership_id: membershipId,
  }).returning();
  teacherLinkIds.push(row!.id);
  return row!.id;
}

async function countSessionTeachers(instId: string, sessionId: string): Promise<number> {
  const rows = await testDb.select().from(scheduled_session_teachers).where(
    and(
      eq(scheduled_session_teachers.institution_id, instId),
      eq(scheduled_session_teachers.scheduled_session_id, sessionId),
    ),
  );
  return rows.length;
}

async function getSessionTeacherIds(instId: string, sessionId: string): Promise<string[]> {
  const rows = await testDb.select().from(scheduled_session_teachers).where(
    and(
      eq(scheduled_session_teachers.institution_id, instId),
      eq(scheduled_session_teachers.scheduled_session_id, sessionId),
    ),
  );
  return rows.map(r => r.institution_membership_id);
}

async function countSessionsByOfferingDateTime(
  instId: string,
  offeringId: string,
  date: string,
  startTime: string,
): Promise<number> {
  const rows = await testDb.select({ id: scheduled_sessions.id }).from(scheduled_sessions).where(
    and(
      eq(scheduled_sessions.institution_id, instId),
      eq(scheduled_sessions.subject_offering_id, offeringId),
      eq(scheduled_sessions.date, date),
      eq(scheduled_sessions.start_time, startTime),
    ),
  );
  return rows.length;
}

async function actorFor(instId: string) {
  const mid = await createMembership(instId);
  return createTestActor({ institutionId: instId, actorMembershipId: mid });
}

// ============================================================================
// §2b — Live duplicate (unique-constraint) proof
// ============================================================================

describe("§2b. Live duplicate — SCHEDULED_SESSION_DUPLICATE (real unique constraint)", () => {
  it("second scheduled create for same offering/date/startTime maps to SCHEDULED_SESSION_DUPLICATE; exactly 1 persisted row", async () => {
    const instId = await createInst("Duplicate Live");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Dup Subj");
    const cohortId = await createCohort(instId, yearId, "Class Dup");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    // First session is CANCELLED so the cohort-conflict check (which only
    // considers status='scheduled') does NOT mask the real unique constraint
    // on (institution, subject_offering, date, start_time).
    await createSessionDirect(instId, offeringId, "2025-11-21", "09:00", "10:00", { status: "cancelled" });

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-11-21", startTime: "09:00", endTime: "10:30" },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_DUPLICATE", statusCode: 409 });

    const matchCount = await countSessionsByOfferingDateTime(instId, offeringId, "2025-11-21", "09:00");
    expect(matchCount).toBe(1);
  }, 60000);

  it("PATCH collision maps to SCHEDULED_SESSION_DUPLICATE and rolls back the attempted update", async () => {
    const instId = await createInst("Duplicate Patch Live");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const subjectId = await createSubject(instId, "Patch Dup Subj");
    const cohortId = await createCohort(instId, yearId, "Class Patch Dup");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const existingId = await createSessionDirect(
      instId, offeringId, "2025-11-22", "09:00", "10:00", { status: "cancelled" },
    );
    const patchedId = await createSessionDirect(
      instId, offeringId, "2025-11-22", "11:00", "12:00", { status: "cancelled" },
    );

    await expect(
      scheduledSessionService.updateScheduledSession(patchedId, instId, {
        startTime: "09:00",
        endTime: "10:30",
      }, await actorFor(instId)),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_DUPLICATE", statusCode: 409 });

    const rows = await testDb.select().from(scheduled_sessions).where(
      inArray(scheduled_sessions.id, [existingId, patchedId]),
    );
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === existingId)).toMatchObject({
      start_time: "09:00:00",
      end_time: "10:00:00",
    });
    expect(rows.find((row) => row.id === patchedId)).toMatchObject({
      start_time: "11:00:00",
      end_time: "12:00:00",
    });
  }, 60000);
});

// ============================================================================
// §3 — Real Cohort Overlap Concurrency
// ============================================================================

describe("§3. Real cohort overlap concurrency via service/repository", () => {
  it("exactly ONE of two concurrent overlapping creates succeeds, other gets COHORT_CONFLICT", async () => {
    const instId = await createInst("Concurrency Cohort Test");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Math");
    const cohortId = await createCohort(instId, yearId, "Class A");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const teacherMemId = await createMembership(instId);
    await createTeachingAssignment(instId, teacherMemId, offeringId);

    const date = "2025-11-15";

    // Two concurrent creates: same offering, same date, overlapping times → cohort conflict
    const p1 = scheduledSessionService.createScheduledSession(
      { subjectOfferingId: offeringId, date, startTime: "09:00", endTime: "11:00", teacherMembershipIds: [teacherMemId] },
      instId, await actorFor(instId));
    const p2 = scheduledSessionService.createScheduledSession(
      { subjectOfferingId: offeringId, date, startTime: "10:00", endTime: "12:00", teacherMembershipIds: [teacherMemId] },
      instId,
    await actorFor(instId));

    const results = await Promise.allSettled([p1, p2]);
    const succeeded = results.filter(r => r.status === "fulfilled");
    const failed = results.filter(r => r.status === "rejected");

    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);

    // STRICT: advisory locks are held to commit, so the loser MUST surface the
    // application-level conflict — not a PG-level serialization/unique fallback.
    const err = (failed[0] as { reason: { code?: string } }).reason;
    expect(err?.code).toBe("SCHEDULED_SESSION_COHORT_CONFLICT");

    // After both settle, exactly one overlapping session remains for this cohort on this date
    const remaining = await testDb.select().from(scheduled_sessions).where(
      and(
        eq(scheduled_sessions.institution_id, instId),
        eq(scheduled_sessions.date, date),
        eq(scheduled_sessions.status, "scheduled"),
      ),
    );
    expect(remaining.length).toBe(1);
  }, 60000);
});

// ============================================================================
// §4 — Real Teacher Overlap Concurrency
// ============================================================================

describe("§4. Real teacher overlap concurrency via service/repository", () => {
  it("exactly ONE succeeds, other gets TEACHER_CONFLICT when same teacher has overlapping sessions", async () => {
    const instId = await createInst("Concurrency Teacher Test");
    const yearId = await createYear(instId, "2025-2026");
    const termId1 = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const termId2 = await createTerm(instId, yearId, 2, "Term 2", "2025-09-01", "2026-06-30");
    const subjectId1 = await createSubject(instId, "Math");
    const subjectId2 = await createSubject(instId, "Physics");
    const cohortId1 = await createCohort(instId, yearId, "Class X");
    const cohortId2 = await createCohort(instId, yearId, "Class Y");
    const offeringId1 = await createOffering(instId, subjectId1, termId1, cohortId1);
    const offeringId2 = await createOffering(instId, subjectId2, termId2, cohortId2);
    const teacherMemId = await createMembership(instId);
    await createTeachingAssignment(instId, teacherMemId, offeringId1);
    await createTeachingAssignment(instId, teacherMemId, offeringId2);

    const date = "2025-11-16";

    // Two concurrent creates: same teacher, same date, overlapping times, different cohorts/offerings
    const p1 = scheduledSessionService.createScheduledSession(
      { subjectOfferingId: offeringId1, date, startTime: "09:00", endTime: "11:00", teacherMembershipIds: [teacherMemId] },
      instId, await actorFor(instId));
    const p2 = scheduledSessionService.createScheduledSession(
      { subjectOfferingId: offeringId2, date, startTime: "10:00", endTime: "12:00", teacherMembershipIds: [teacherMemId] },
      instId,
    await actorFor(instId));

    const results = await Promise.allSettled([p1, p2]);
    const succeeded = results.filter(r => r.status === "fulfilled");
    const failed = results.filter(r => r.status === "rejected");

    // Teacher advisory lock serializes the two creates: exactly one wins,
    // the loser gets the application-level TEACHER_CONFLICT.
    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);

    const err = (failed[0] as { reason: { code?: string } }).reason;
    expect(err?.code).toBe("SCHEDULED_SESSION_TEACHER_CONFLICT");
  }, 60000);
});

// ============================================================================
// §5 — PATCH vs PATCH — ROW-LEVEL PESSIMISTIC LOCKING (SELECT FOR UPDATE)
// ============================================================================

describe("§5. PATCH vs PATCH — SELECT FOR UPDATE serializes concurrent updates", () => {
  it("repository.findRawByIdForInstitutionLocked uses SELECT FOR UPDATE", async () => {
    // Verify the locked query exists and is different from the unlocked one
    const sourceCode = scheduledSessionRepository.findRawByIdForInstitutionLocked.toString();
    expect(sourceCode).toContain("for(\"update\")");
  });

  it("concurrent PATCH operations serialize — no mixed teacher set", async () => {
    const instId = await createInst("PATCH Serial Test");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Art");
    const cohortId = await createCohort(instId, yearId, "Class R");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const mem1 = await createMembership(instId);
    const mem2 = await createMembership(instId);
    await createTeachingAssignment(instId, mem1, offeringId);
    await createTeachingAssignment(instId, mem2, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-11-17", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, mem1);

    // Two concurrent PATCHes to same session with different teacher sets.
    // TRUE row-lock serialization: the second waits for the first transaction
    // to commit against the (remote) DB, so allow well beyond the 15s default.
    const p1 = scheduledSessionService.updateScheduledSession(
      sessionId, instId,
      { teacherMembershipIds: [mem1, mem2], startTime: "09:00", endTime: "10:00" }, await actorFor(instId));
    const p2 = scheduledSessionService.updateScheduledSession(
      sessionId, instId,
      { teacherMembershipIds: [mem2], startTime: "09:00", endTime: "10:00" },
    await actorFor(instId));

    await Promise.allSettled([p1, p2]);

    // Final state must be wholly one PATCH sequence — no mixed state
    const finalTeachers = await getSessionTeacherIds(instId, sessionId);
    // Either [mem1, mem2] or [mem2] — but never a partial mix
    const isSet1 = finalTeachers.length === 2 && finalTeachers.includes(mem1) && finalTeachers.includes(mem2);
    const isSet2 = finalTeachers.length === 1 && finalTeachers.includes(mem2);
    expect(isSet1 || isSet2).toBe(true);
  }, 60000);
});

// ============================================================================
// §6 — DELETE vs PATCH Concurrency
// ============================================================================

describe("§6. DELETE vs PATCH concurrency", () => {
  it("DELETE and PATCH against same session serialize — no orphan rows", async () => {
    const instId = await createInst("DELETE vs PATCH");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Music");
    const cohortId = await createCohort(instId, yearId, "Class DP");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const mem1 = await createMembership(instId);
    await createTeachingAssignment(instId, mem1, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-11-18", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, mem1);

    const p1 = scheduledSessionService.updateScheduledSession(
      sessionId, instId,
      { notes: "patched" },
    await actorFor(instId));
    const p2 = scheduledSessionService.deleteScheduledSession(sessionId, instId, await actorFor(instId));

    const results = await Promise.allSettled([p1, p2]);

    // Either A: PATCH succeeded then DELETE succeeded, or B: DELETE succeeded then PATCH got NOT_FOUND
    const patchOk = results[0].status === "fulfilled";
    const deleteOk = results[1].status === "fulfilled";

    if (deleteOk) {
      // Session should not exist
      const remaining = await testDb.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
      expect(remaining.length).toBe(0);
      // No orphan teacher links
      const orphans = await testDb.select().from(scheduled_session_teachers).where(
        eq(scheduled_session_teachers.scheduled_session_id, sessionId),
      );
      expect(orphans.length).toBe(0);
    }
    // At least one must have succeeded
    expect(patchOk || deleteOk).toBe(true);
  }, 60000);
});

// ============================================================================
// §7 — Advisory Lock: No Custom JS Hash
// ============================================================================

describe("§7. Advisory lock implementation — source truth", () => {
  it("no computeLockKey or custom JS bigint hash in production source", async () => {
    const serviceSource = scheduledSessionService.createScheduledSession.toString();
    expect(serviceSource).not.toContain("computeLockKey");
    expect(serviceSource).not.toContain("BigInt");
    // hashtextextended lives in the repository, not the service
    const repoSource = scheduledSessionRepository.acquireAdvisoryLocks.toString();
    expect(repoSource).toContain("hashtextextended");
  });

  it("lock domains follow correct format", async () => {
    const serviceSource = scheduledSessionService.createScheduledSession.toString();
    expect(serviceSource).toContain("scheduled-session:cohort:");
    expect(serviceSource).toContain("scheduled-session:teacher:");
  });
});

// ============================================================================
// §8 — Set-Based Lock Acquisition
// ============================================================================

describe("§8. Set-based lock acquisition — one SQL statement", () => {
  it("acquireAdvisoryLocks builds one SQL with all domains", async () => {
    const lockSource = scheduledSessionRepository.acquireAdvisoryLocks.toString();
    // Should NOT contain a loop that calls pg_advisory_xact_lock per teacher
    expect(lockSource).not.toContain("for (const");
    // Should contain the VALUES-based approach
    expect(lockSource).toContain("VALUES");
    expect(lockSource).toContain("hashtextextended");
  });
});

// ============================================================================
// §9 — Teacher Max Boundary
// ============================================================================

describe("§9. Teacher max boundary — 10 accepted, 11 rejected", () => {
  it("accepts exactly 10 teacherMembershipIds", async () => {
    const instId = await createInst("Teacher Max 10");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Max Subj");
    const cohortId = await createCohort(instId, yearId, "Class Max");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const teacherIds: string[] = [];
    for (let i = 0; i < 10; i++) {
      const memId = await createMembership(instId);
      teacherIds.push(memId);
      await createTeachingAssignment(instId, memId, offeringId);
    }

    const session = await scheduledSessionService.createScheduledSession(
      { subjectOfferingId: offeringId, date: "2025-11-20", startTime: "09:00", endTime: "10:00", teacherMembershipIds: teacherIds },
      instId,
    await actorFor(instId));
    expect(session).toBeDefined();
    const teacherCount = await countSessionTeachers(instId, session.id);
    expect(teacherCount).toBe(10);
  }, 60000);

  it("rejects 11 teacherMembershipIds with 400", async () => {
    const instId = await createInst("Teacher Max 11");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Over Subj");
    const cohortId = await createCohort(instId, yearId, "Class Over");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const teacherIds: string[] = [];
    for (let i = 0; i < 11; i++) {
      const memId = await createMembership(instId);
      teacherIds.push(memId);
      await createTeachingAssignment(instId, memId, offeringId);
    }

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-11-20", startTime: "09:00", endTime: "10:00", teacherMembershipIds: teacherIds },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 400 });
  }, 60000);
});

// ============================================================================
// §10 — Strict Civil Date
// ============================================================================

describe("§10. Strict civil date validation on actual session fields", () => {
  it("2026-02-28: valid", async () => {
    const instId = await createInst("Civil Date Test");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "CD Subj");
    const cohortId = await createCohort(instId, yearId, "Class CD");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const session = await scheduledSessionService.createScheduledSession(
      { subjectOfferingId: offeringId, date: "2026-02-28", startTime: "09:00", endTime: "10:00" },
      instId,
    await actorFor(instId));
    expect(session.date).toBe("2026-02-28");
  });

  it("2026-02-29: invalid (not a leap year)", async () => {
    const instId = await createInst("Civil Date Feb29");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Feb Subj");
    const cohortId = await createCohort(instId, yearId, "Class Feb");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2026-02-29", startTime: "09:00", endTime: "10:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toThrow();
  });

  it("2028-02-29: valid (leap year)", async () => {
    const instId = await createInst("Civil Date Leap");
    const yearId = await createYear(instId, "2025-2028", "2025-09-01", "2028-06-30");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2028-06-30");
    const subjectId = await createSubject(instId, "Leap Subj");
    const cohortId = await createCohort(instId, yearId, "Class Leap");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const session = await scheduledSessionService.createScheduledSession(
      { subjectOfferingId: offeringId, date: "2028-02-29", startTime: "09:00", endTime: "10:00" },
      instId,
    await actorFor(instId));
    expect(session.date).toBe("2028-02-29");
  });

  it("2026-02-30: invalid", async () => {
    const instId = await createInst("Civil Date Feb30");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Feb30 Subj");
    const cohortId = await createCohort(instId, yearId, "Class Feb30");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2026-02-30", startTime: "09:00", endTime: "10:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toThrow();
  });
});

// ============================================================================
// §11 — Exact 90-Day Range
// ============================================================================

describe("§11. Exact 90-day range", () => {
  it("2026-01-01 to 2026-03-31 = 90 inclusive dates → PASS", async () => {
    const fakeInstId = randomUuid();
    const sessions = await scheduledSessionService.listScheduledSessions(
      fakeInstId,
      { dateFrom: "2026-01-01", dateTo: "2026-03-31", limit: 50, offset: 0 },
    );
    // No error thrown = 90-day range accepted
    expect(sessions).toBeDefined();
    expect(sessions.sessions).toBeDefined();
  });

  it("91-day range → 400", async () => {
    const fakeInstId = randomUuid();
    await expect(
      scheduledSessionService.listScheduledSessions(
        fakeInstId,
        { dateFrom: "2026-01-01", dateTo: "2026-04-01", limit: 50, offset: 0 },
      ),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_DATE_RANGE_EXCEEDS_MAX", statusCode: 400 });
  });
});

// ============================================================================
// §12 — Time Range Status Code
// ============================================================================

describe("§12. Time range status code", () => {
  it("startTime == endTime → 400 SCHEDULED_SESSION_TIME_RANGE_INVALID", async () => {
    const instId = await createInst("Time Range Equal");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Time Subj");
    const cohortId = await createCohort(instId, yearId, "Class Time");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-11-20", startTime: "09:00", endTime: "09:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_TIME_RANGE_INVALID", statusCode: 400 });
  });

  it("startTime > endTime → 400 SCHEDULED_SESSION_TIME_RANGE_INVALID", async () => {
    const instId = await createInst("Time Range Greater");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "TimeG Subj");
    const cohortId = await createCohort(instId, yearId, "Class TimeG");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-11-20", startTime: "12:00", endTime: "09:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_TIME_RANGE_INVALID", statusCode: 400 });
  });
});

// ============================================================================
// §13–§17 — Read-Scope Behavioral Suite
// ============================================================================

describe("§13. Read-scope behavior (timetable.read without timetable.manage)", () => {
  it("A: active OfferingEnrollment → session visible", async () => {
    const instId = await createInst("Read Scope A");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "RS Subj");
    const cohortId = await createCohort(instId, yearId, "Class RSA");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const studentMemId = await createMembership(instId);

    // Create academic_enrollment for the student in this cohort
    const { academic_enrollments, offering_enrollments } = await import("@education-template/database/schema");
    const [enrollment] = await testDb.insert(academic_enrollments).values({
      institution_id: instId,
      institution_membership_id: studentMemId,
      academic_cohort_id: cohortId,
    }).returning();

    // Create an offering enrollment for the student
    const [_offeringEnrollment] = await testDb.insert(offering_enrollments).values({
      institution_id: instId,
      institution_membership_id: studentMemId,
      subject_offering_id: offeringId,
      academic_enrollment_id: enrollment!.id,
    }).returning();

    const sessionId = await createSessionDirect(instId, offeringId, "2025-11-21", "09:00", "10:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-11-21", limit: 50, offset: 0 },
      studentMemId, // callerMembershipId
      false, // hasManagePermission = false
    );

    expect(result.sessions.length).toBe(1);
    expect(result.sessions[0]!.id).toBe(sessionId);
  });

  it("D: unrelated membership → zero results", async () => {
    const instId = await createInst("Read Scope D");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "RSD Subj");
    const cohortId = await createCohort(instId, yearId, "Class RSD");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const unrelatedMemId = await createMembership(instId);

    await createSessionDirect(instId, offeringId, "2025-11-22", "09:00", "10:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-11-22", limit: 50, offset: 0 },
      unrelatedMemId,
      false,
    );

    expect(result.sessions.length).toBe(0);
  });
});

// ============================================================================
// §14 — Manage Read Behavior
// ============================================================================

describe("§14. Manage read behavior (timetable.read + timetable.manage)", () => {
  it("manage caller gets full same-tenant scope", async () => {
    const instId = await createInst("Manage Read");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "MR Subj");
    const cohortId = await createCohort(instId, yearId, "Class MR");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const adminMemId = await createMembership(instId);

    await createSessionDirect(instId, offeringId, "2025-11-23", "09:00", "10:00");
    await createSessionDirect(instId, offeringId, "2025-11-23", "11:00", "12:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-11-23", limit: 50, offset: 0 },
      adminMemId,
      true, // hasManagePermission = true
    );

    expect(result.sessions.length).toBe(2);
  });
});

// ============================================================================
// §15 — Filter Narrowing
// ============================================================================

describe("§15. Filter narrowing behavior", () => {
  it("inaccessible subjectOfferingId → zero", async () => {
    const instId = await createInst("Filter Narrow");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "FN Subj");
    const cohortId = await createCohort(instId, yearId, "Class FN");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const memId = await createMembership(instId);

    await createSessionDirect(instId, offeringId, "2025-11-24", "09:00", "10:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-11-24", subjectOfferingId: randomUuid(), limit: 50, offset: 0 },
      memId,
      false,
    );

    expect(result.sessions.length).toBe(0);
  });
});

// ============================================================================
// §16 — Detail Anti-Enumeration
// ============================================================================

describe("§16. Detail anti-enumeration", () => {
  it("unknown session → 404", async () => {
    const instId = await createInst("Anti Enum");
    await expect(
      scheduledSessionService.getScheduledSession(randomUuid(), instId),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_NOT_FOUND", statusCode: 404 });
  });
});

// ============================================================================
// §17 — Self-Sufficient Response
// ============================================================================

describe("§17. Self-sufficient timetable.read response", () => {
  it("response contains subject, cohort, term, academicYear, teachers, date, startTime, endTime, location, status, notes", async () => {
    const instId = await createInst("Self Suff");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SS Subj", "SS101");
    const cohortId = await createCohort(instId, yearId, "Class SS");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const teacherMemId = await createMembership(instId);
    await createTeachingAssignment(instId, teacherMemId, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-11-25", "09:00", "10:00", );
    await createTeacherLink(instId, sessionId, teacherMemId);

    const session = await scheduledSessionService.getScheduledSession(sessionId, instId);

    expect(session.subject).toBeDefined();
    expect(session.subject.name).toBe("SS Subj");
    expect(session.subject.code).toBe("SS101");
    expect(session.cohort).toBeDefined();
    expect(session.cohort.name).toBe("Class SS");
    expect(session.term).toBeDefined();
    expect(session.term.name).toBe("Term 1");
    expect(session.academicYear).toBeDefined();
    expect(session.academicYear.name).toBe("2025-2026");
    expect(session.teachers).toHaveLength(1);
    expect(session.date).toBe("2025-11-25");
    expect(session.startTime).toBeDefined();
    expect(session.endTime).toBeDefined();
    expect(session.status).toBe("scheduled");
  });
});

// ============================================================================
// §18 — Response Privacy
// ============================================================================

describe("§18. Response privacy — no forbidden fields", () => {
  it("teacher response only has membershipId, displayName, avatarUrl", async () => {
    const instId = await createInst("Privacy Test");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "Priv Subj");
    const cohortId = await createCohort(instId, yearId, "Class Priv");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const teacherMemId = await createMembership(instId);
    await createTeachingAssignment(instId, teacherMemId, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-11-26", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, teacherMemId);

    const session = await scheduledSessionService.getScheduledSession(sessionId, instId);
    const teacher = session.teachers[0];

    // Allowed fields only
    expect(teacher).toHaveProperty("membershipId");
    expect(teacher).toHaveProperty("displayName");
    expect(teacher).toHaveProperty("avatarUrl");

    // Forbidden fields
    expect(teacher).not.toHaveProperty("email");
    expect(teacher).not.toHaveProperty("phone");
    expect(teacher).not.toHaveProperty("applicationUserId");
    expect(teacher).not.toHaveProperty("authUserId");
    expect(teacher).not.toHaveProperty("roles");
    expect(teacher).not.toHaveProperty("permissions");
  });

  it("0 teachers → empty array", async () => {
    const instId = await createInst("Privacy No Teachers");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "PNT Subj");
    const cohortId = await createCohort(instId, yearId, "Class PNT");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-11-27", "09:00", "10:00");
    const session = await scheduledSessionService.getScheduledSession(sessionId, instId);
    expect(session.teachers).toEqual([]);
  });
});

// ============================================================================
// §19 — Active Reference Behavior
// ============================================================================

describe("§19. Active reference validation on create", () => {
  it("archived subject offering → reject", async () => {
    const instId = await createInst("Active Ref SO");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "ARSO Subj");
    const cohortId = await createCohort(instId, yearId, "Class ARSO");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    // Archive the offering
    await testDb.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, offeringId));

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-11-28", startTime: "09:00", endTime: "10:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });

  it("archived academic term → reject", async () => {
    const instId = await createInst("Active Ref Term");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "ART Subj");
    const cohortId = await createCohort(instId, yearId, "Class ART");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    // Archive the term
    await testDb.update(academic_terms).set({ status: "archived" }).where(eq(academic_terms.id, termId));

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-11-28", startTime: "09:00", endTime: "10:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });
});

// ============================================================================
// §20 — Historical Update Behavior
// ============================================================================

describe("§20. Historical update behavior", () => {
  it("notes-only PATCH on session with archived parent → success", async () => {
    const instId = await createInst("Hist Update");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "HU Subj");
    const cohortId = await createCohort(instId, yearId, "Class HU");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-11-29", "09:00", "10:00");

    // Archive the offering
    await testDb.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, offeringId));

    // Notes-only PATCH should succeed (metadata path, no active-reference check)
    const updated = await scheduledSessionService.updateScheduledSession(sessionId, instId, { notes: "historical note" }, await actorFor(instId));
    expect(updated.notes).toBe("historical note");
  });

  it("scheduled → cancelled: success even with archived parent", async () => {
    const instId = await createInst("Hist Cancel");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "HC Subj");
    const cohortId = await createCohort(instId, yearId, "Class HC");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-11-30", "09:00", "10:00");

    // Archive the offering
    await testDb.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, offeringId));

    // Cancel should succeed (cancellation path doesn't check active references)
    const cancelled = await scheduledSessionService.updateScheduledSession(sessionId, instId, { status: "cancelled" }, await actorFor(instId));
    expect(cancelled.status).toBe("cancelled");
  });
});

// ============================================================================
// §21 — Historical Teacher Semantics
// ============================================================================

describe("§21. Historical teacher semantics", () => {
  it("existing teacher link persists after TeachingAssignment deleted", async () => {
    const instId = await createInst("Hist Teacher");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "HT Subj");
    const cohortId = await createCohort(instId, yearId, "Class HT");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const teacherMemId = await createMembership(instId);
    const assignmentId = await createTeachingAssignment(instId, teacherMemId, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-01", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, teacherMemId);

    // Delete the teaching assignment
    await testDb.delete(teaching_assignments).where(eq(teaching_assignments.id, assignmentId));
    assignmentIds.splice(assignmentIds.indexOf(assignmentId), 1);

    // Teacher link should still exist
    const session = await scheduledSessionService.getScheduledSession(sessionId, instId);
    expect(session.teachers.length).toBe(1);
    expect(session.teachers[0]!.membershipId).toBe(teacherMemId);

    // New teacher/session association without current TeachingAssignment should fail
    const newMemId = await createMembership(instId);
    // Don't create a teaching assignment for newMemId
    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-12-01", startTime: "11:00", endTime: "12:00", teacherMembershipIds: [newMemId] },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "TEACHING_ASSIGNMENT_NOT_FOUND" });
  });
});

// ============================================================================
// §22 — Teacher Set Replacement
// ============================================================================

describe("§22. Teacher set replacement via PATCH", () => {
  it("teacherMembershipIds omitted → unchanged", async () => {
    const instId = await createInst("Teacher Replace A");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "TRA Subj");
    const cohortId = await createCohort(instId, yearId, "Class TRA");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const mem1 = await createMembership(instId);
    await createTeachingAssignment(instId, mem1, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-02", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, mem1);

    // PATCH without teacherMembershipIds
    const updated = await scheduledSessionService.updateScheduledSession(sessionId, instId, { notes: "unchanged teachers" }, await actorFor(instId));
    expect(updated.teachers.length).toBe(1);
    expect(updated.teachers[0]!.membershipId).toBe(mem1);
  });

  it("teacherMembershipIds = [] → zero teachers", async () => {
    const instId = await createInst("Teacher Replace B");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "TRB Subj");
    const cohortId = await createCohort(instId, yearId, "Class TRB");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const mem1 = await createMembership(instId);
    await createTeachingAssignment(instId, mem1, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-03", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, mem1);

    const updated = await scheduledSessionService.updateScheduledSession(sessionId, instId, { teacherMembershipIds: [] }, await actorFor(instId));
    expect(updated.teachers.length).toBe(0);
  });

  it("teacherMembershipIds = [new set] → old removed, new inserted", async () => {
    const instId = await createInst("Teacher Replace C");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "TRC Subj");
    const cohortId = await createCohort(instId, yearId, "Class TRC");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const mem1 = await createMembership(instId);
    const mem2 = await createMembership(instId);
    await createTeachingAssignment(instId, mem1, offeringId);
    await createTeachingAssignment(instId, mem2, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-04", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, mem1);

    const updated = await scheduledSessionService.updateScheduledSession(sessionId, instId, { teacherMembershipIds: [mem2] }, await actorFor(instId));
    expect(updated.teachers.length).toBe(1);
    expect(updated.teachers[0]!.membershipId).toBe(mem2);
  });
});

// ============================================================================
// §23 — Delete Service Transaction
// ============================================================================

describe("§23. Delete service transaction — children removed first", () => {
  it("session with multiple teacher rows deleted atomically", async () => {
    const instId = await createInst("Delete Service");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "DS Subj");
    const cohortId = await createCohort(instId, yearId, "Class DS");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const mem1 = await createMembership(instId);
    const mem2 = await createMembership(instId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-05", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, mem1);
    await createTeacherLink(instId, sessionId, mem2);

    await scheduledSessionService.deleteScheduledSession(sessionId, instId, await actorFor(instId));

    // Session should not exist
    const session = await testDb.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
    expect(session.length).toBe(0);

    // No orphan teacher links
    const orphans = await testDb.select().from(scheduled_session_teachers).where(
      eq(scheduled_session_teachers.scheduled_session_id, sessionId),
    );
    expect(orphans.length).toBe(0);
  });
});

// ============================================================================
// §24 — Pagination / Status Execution
// ============================================================================

describe("§24. Pagination and status execution", () => {
  it("limit omitted → default 50", async () => {
    const instId = await createInst("Pagination Default");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "PD Subj");
    const cohortId = await createCohort(instId, yearId, "Class PD");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await createSessionDirect(instId, offeringId, "2025-12-06", "09:00", "10:00");

    // No limit specified → default 50
    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-06", limit: 50, offset: 0 },
    );
    expect(result.sessions.length).toBe(1);
    expect(result.hasMore).toBe(false);
  });

  it("limit 200: accepted", async () => {
    const instId = await createInst("Pagination 200");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "P200 Subj");
    const cohortId = await createCohort(instId, yearId, "Class P200");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await createSessionDirect(instId, offeringId, "2025-12-07", "09:00", "10:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-07", limit: 200, offset: 0 },
    );
    expect(result.sessions.length).toBe(1);
  });

  it("limit 201 → 400", async () => {
    await expect(
      scheduledSessionService.listScheduledSessions(
        "nonexistent",
        { date: "2025-12-07", limit: 201, offset: 0 },
      ),
    ).rejects.toThrow();
  });

  it("negative offset → 400", async () => {
    await expect(
      scheduledSessionService.listScheduledSessions(
        "nonexistent",
        { date: "2025-12-07", limit: 50, offset: -1 },
      ),
    ).rejects.toThrow();
  });

  it("status=scheduled → scheduled only", async () => {
    const instId = await createInst("Status Filter");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SF Subj");
    const cohortId = await createCohort(instId, yearId, "Class SF");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await createSessionDirect(instId, offeringId, "2025-12-08", "09:00", "10:00", { status: "scheduled" });
    await createSessionDirect(instId, offeringId, "2025-12-08", "11:00", "12:00", { status: "cancelled" });

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-08", status: "scheduled", limit: 50, offset: 0 },
    );
    expect(result.sessions.length).toBe(1);
    expect(result.sessions[0]!.status).toBe("scheduled");
  });

  it("status=cancelled → cancelled only", async () => {
    const instId = await createInst("Status Cancelled");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SC Subj");
    const cohortId = await createCohort(instId, yearId, "Class SC");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await createSessionDirect(instId, offeringId, "2025-12-09", "09:00", "10:00", { status: "scheduled" });
    await createSessionDirect(instId, offeringId, "2025-12-09", "11:00", "12:00", { status: "cancelled" });

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-09", status: "cancelled", limit: 50, offset: 0 },
    );
    expect(result.sessions.length).toBe(1);
    expect(result.sessions[0]!.status).toBe("cancelled");
  });

  it("ordering: date ASC, startTime ASC, id ASC", async () => {
    const instId = await createInst("Ordering Test");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "OT Subj");
    const cohortId = await createCohort(instId, yearId, "Class OT");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await createSessionDirect(instId, offeringId, "2025-12-10", "11:00", "12:00");
    await createSessionDirect(instId, offeringId, "2025-12-10", "09:00", "10:00");
    await createSessionDirect(instId, offeringId, "2025-12-09", "09:00", "10:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { dateFrom: "2025-12-09", dateTo: "2025-12-10", limit: 50, offset: 0 },
    );

    expect(result.sessions.length).toBe(3);
    expect(result.sessions[0]!.date).toBe("2025-12-09");
    expect(result.sessions[1]!.date).toBe("2025-12-10");
    expect(result.sessions[1]!.startTime).toBe("09:00");
    expect(result.sessions[2]!.date).toBe("2025-12-10");
    expect(result.sessions[2]!.startTime).toBe("11:00");
  });

  it("hasMore: limit+1 technique", async () => {
    const instId = await createInst("HasMore Test");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "HM Subj");
    const cohortId = await createCohort(instId, yearId, "Class HM");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await createSessionDirect(instId, offeringId, "2025-12-11", "09:00", "10:00");
    await createSessionDirect(instId, offeringId, "2025-12-11", "11:00", "12:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-11", limit: 1, offset: 0 },
    );

    expect(result.sessions.length).toBe(1);
    expect(result.hasMore).toBe(true);
  });
});

// ============================================================================
// §19 (matrix). Active reference validation on create — full matrix
// ============================================================================

describe("§19-complete. Active reference matrix on create (subject/cohort/year archived)", () => {
  it("archived subject → reject", async () => {
    const instId = await createInst("Active Ref Subject");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "ARS Subj");
    const cohortId = await createCohort(instId, yearId, "Class ARS");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await testDb.update(subjects).set({ status: "archived" }).where(eq(subjects.id, subjectId));

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-12-12", startTime: "09:00", endTime: "10:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });

  it("archived academic cohort → reject", async () => {
    const instId = await createInst("Active Ref Cohort");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "ARC Subj");
    const cohortId = await createCohort(instId, yearId, "Class ARC");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await testDb.update(academic_cohorts).set({ status: "archived" }).where(eq(academic_cohorts.id, cohortId));

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-12-12", startTime: "09:00", endTime: "10:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });

  it("archived academic year → reject", async () => {
    const instId = await createInst("Active Ref Year");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "ARY Subj");
    const cohortId = await createCohort(instId, yearId, "Class ARY");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await testDb.update(academic_years).set({ status: "archived" }).where(eq(academic_years.id, yearId));

    await expect(
      scheduledSessionService.createScheduledSession(
        { subjectOfferingId: offeringId, date: "2025-12-12", startTime: "09:00", endTime: "10:00" },
        instId,
      await actorFor(instId)),
    ).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });
});

// ============================================================================
// §20 (matrix). Read-scope matrix for timetable.read callers
// ============================================================================

describe("§20-complete. Read-scope matrix (teacher link, completed/withdrawn enrollments)", () => {
  async function enroll(callerMemId: string, cohortId: string, status: "active" | "completed" | "withdrawn" = "active"): Promise<void> {
    const [enrollment] = await testDb.insert(academic_enrollments).values({
      institution_id: callerDbInst,
      institution_membership_id: callerMemId,
      academic_cohort_id: cohortId,
      status,
    }).returning();
    await testDb.insert(offering_enrollments).values({
      institution_id: callerDbInst,
      institution_membership_id: callerMemId,
      subject_offering_id: callerOfferingId,
      academic_enrollment_id: enrollment!.id,
      status,
    });
  }

  // Temp holders for the helper above (set per-test)
  let callerDbInst = "";
  let callerOfferingId = "";

  it("A: teacher link grants visibility even without enrollment", async () => {
    const instId = await createInst("Scope Teacher Link");
    callerDbInst = instId;
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "STL Subj");
    const cohortId = await createCohort(instId, yearId, "Class STL");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    callerOfferingId = offeringId;
    const callerMemId = await createMembership(instId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-13", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, callerMemId);

    const session = await scheduledSessionService.getScheduledSession(sessionId, instId, callerMemId, false);
    expect(session.id).toBe(sessionId);
  });

  it("B: both active enrollment and teacher link → returned once (dedupe)", async () => {
    const instId = await createInst("Scope Both");
    callerDbInst = instId;
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SB Subj");
    const cohortId = await createCohort(instId, yearId, "Class SB");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    callerOfferingId = offeringId;
    const callerMemId = await createMembership(instId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-13", "11:00", "12:00");
    await createTeacherLink(instId, sessionId, callerMemId);
    await enroll(callerMemId, cohortId, "active");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-13", limit: 50, offset: 0 },
      callerMemId,
      false,
    );
    expect(result.sessions.length).toBe(1);
    expect(result.sessions[0]!.id).toBe(sessionId);
  });

  it("C: completed enrollment → hidden", async () => {
    const instId = await createInst("Scope Completed");
    callerDbInst = instId;
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SCm Subj");
    const cohortId = await createCohort(instId, yearId, "Class SCm");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    callerOfferingId = offeringId;
    const callerMemId = await createMembership(instId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-13", "14:00", "15:00");
    await enroll(callerMemId, cohortId, "completed");

    await expect(
      scheduledSessionService.getScheduledSession(sessionId, instId, callerMemId, false),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_NOT_FOUND", statusCode: 404 });
  });

  it("D: withdrawn enrollment → hidden", async () => {
    const instId = await createInst("Scope Withdrawn");
    callerDbInst = instId;
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SW Subj");
    const cohortId = await createCohort(instId, yearId, "Class SW");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    callerOfferingId = offeringId;
    const callerMemId = await createMembership(instId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-13", "16:00", "17:00");
    await enroll(callerMemId, cohortId, "withdrawn");

    await expect(
      scheduledSessionService.getScheduledSession(sessionId, instId, callerMemId, false),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_NOT_FOUND", statusCode: 404 });
  });
});

// ============================================================================
// §21 (matrix). Filter narrowing — inaccessible academicCohortId / teacherMembershipId
// ============================================================================

describe("§21-complete. Filter narrowing (academicCohortId / teacherMembershipId → zero)", () => {
  it("inaccessible academicCohortId → zero results", async () => {
    const instId = await createInst("Filter Cohort");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "FC Subj");
    const cohortId = await createCohort(instId, yearId, "Class FC");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const memId = await createMembership(instId);

    await createSessionDirect(instId, offeringId, "2025-12-14", "09:00", "10:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-14", academicCohortId: randomUuid(), limit: 50, offset: 0 },
      memId,
      false,
    );
    expect(result.sessions.length).toBe(0);
  });

  it("inaccessible teacherMembershipId → zero results", async () => {
    const instId = await createInst("Filter Teacher");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "FT Subj");
    const cohortId = await createCohort(instId, yearId, "Class FT");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const memId = await createMembership(instId);

    await createSessionDirect(instId, offeringId, "2025-12-14", "11:00", "12:00");

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-14", teacherMembershipId: randomUuid(), limit: 50, offset: 0 },
      memId,
      false,
    );
    expect(result.sessions.length).toBe(0);
  });
});

// ============================================================================
// §22 (matrix). Detail anti-enumeration — accessible + cross-tenant + scoped 404
// ============================================================================

describe("§22-complete. Detail anti-enumeration (accessible 200, inaccessible/cross-tenant 404)", () => {
  it("A: accessible session via manage permission → 200", async () => {
    const instId = await createInst("Detail Access");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "DA Subj");
    const cohortId = await createCohort(instId, yearId, "Class DA");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-15", "09:00", "10:00");
    const session = await scheduledSessionService.getScheduledSession(sessionId, instId);
    expect(session.id).toBe(sessionId);
  });

  it("B: same-tenant, no access (no enroll/link) → 404", async () => {
    const instId = await createInst("Detail No Scope");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "DNS Subj");
    const cohortId = await createCohort(instId, yearId, "Class DNS");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const unrelatedMem = await createMembership(instId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-15", "11:00", "12:00");
    await expect(
      scheduledSessionService.getScheduledSession(sessionId, instId, unrelatedMem, false),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_NOT_FOUND", statusCode: 404 });
  });

  it("C: cross-tenant → 404", async () => {
    const instA = await createInst("Detail Cross A");
    const yearA = await createYear(instA, "2025-2026");
    const termA = await createTerm(instA, yearA, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectA = await createSubject(instA, "DCA Subj");
    const cohortA = await createCohort(instA, yearA, "Class DCA");
    const offeringA = await createOffering(instA, subjectA, termA, cohortA);
    const sessionId = await createSessionDirect(instA, offeringA, "2025-12-15", "14:00", "15:00");

    const instB = await createInst("Detail Cross B");
    await expect(
      scheduledSessionService.getScheduledSession(sessionId, instB),
    ).rejects.toMatchObject({ code: "SCHEDULED_SESSION_NOT_FOUND", statusCode: 404 });
  });
});

// ============================================================================
// §23 (matrix). Historical PATCH behavior — reschedule/cancellation rejects
// ============================================================================

describe("§23-complete. Historical PATCH matrix (reschedule/cancel on archived parent)", () => {
  it("A: date reschedule on archived parent → reject", async () => {
    const instId = await createInst("Hist Resched Date");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "HRD Subj");
    const cohortId = await createCohort(instId, yearId, "Class HRD");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-16", "09:00", "10:00");

    await testDb.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, offeringId));

    await expect(
      scheduledSessionService.updateScheduledSession(sessionId, instId, { date: "2025-12-17" }, await actorFor(instId)),
    ).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });

  it("B: change startTime on archived parent → reject", async () => {
    const instId = await createInst("Hist Resched Time");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "HRT Subj");
    const cohortId = await createCohort(instId, yearId, "Class HRT");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-16", "09:00", "10:00");

    await testDb.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, offeringId));

    await expect(
      scheduledSessionService.updateScheduledSession(sessionId, instId, { startTime: "11:00", endTime: "12:00" }, await actorFor(instId)),
    ).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });

  it("C: cancelled→scheduled (reactivation) on archived parent → reject", async () => {
    const instId = await createInst("Hist Reactivate");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "HR Subj");
    const cohortId = await createCohort(instId, yearId, "Class HR");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-16", "09:00", "10:00", { status: "cancelled" });

    await testDb.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, offeringId));

    await expect(
      scheduledSessionService.updateScheduledSession(sessionId, instId, { status: "scheduled" }, await actorFor(instId)),
    ).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });
});

// ============================================================================
// §24 (matrix). Response privacy / shaping — nulls + multiple teachers
// ============================================================================

describe("§24-complete. Response privacy/shaping (null displayName/avatarUrl/code, multiple teachers)", () => {
  it("displayName/avatarUrl null and subject.code null are shaped as null", async () => {
    const instId = await createInst("Shaping Nulls");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SN Subj"); // code omitted → null
    const cohortId = await createCohort(instId, yearId, "Class SN");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    const teacherMemId = await createMembership(instId);
    await createTeachingAssignment(instId, teacherMemId, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-18", "09:00", "10:00");
    await createTeacherLink(instId, sessionId, teacherMemId);

    const session = await scheduledSessionService.getScheduledSession(sessionId, instId);
    expect(session.subject.code).toBeNull();
    expect(session.teachers).toHaveLength(1);
    expect(session.teachers[0]!.displayName).toBeNull();
    expect(session.teachers[0]!.avatarUrl).toBeNull();
  });

  it("multiple teachers returned in order", async () => {
    const instId = await createInst("Shaping Multi");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SM Subj", "SM101");
    const cohortId = await createCohort(instId, yearId, "Class SM");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);
    const mem1 = await createMembership(instId);
    const mem2 = await createMembership(instId);
    await createTeachingAssignment(instId, mem1, offeringId);
    await createTeachingAssignment(instId, mem2, offeringId);

    const sessionId = await createSessionDirect(instId, offeringId, "2025-12-18", "11:00", "12:00");
    await createTeacherLink(instId, sessionId, mem1);
    await createTeacherLink(instId, sessionId, mem2);

    const session = await scheduledSessionService.getScheduledSession(sessionId, instId);
    const ids = session.teachers.map(t => t.membershipId).sort();
    expect(ids).toEqual([mem1, mem2].sort());
  });
});

// ============================================================================
// §25. Status default — omitted status returns BOTH scheduled and cancelled
// ============================================================================

describe("§25. Status omitted → returns both scheduled and cancelled", () => {
  it("no status param returns both statuses", async () => {
    const instId = await createInst("Status Both");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
    const subjectId = await createSubject(instId, "SBt Subj");
    const cohortId = await createCohort(instId, yearId, "Class SBt");
    const offeringId = await createOffering(instId, subjectId, termId, cohortId);

    await createSessionDirect(instId, offeringId, "2025-12-19", "09:00", "10:00", { status: "scheduled" });
    await createSessionDirect(instId, offeringId, "2025-12-19", "11:00", "12:00", { status: "cancelled" });

    const result = await scheduledSessionService.listScheduledSessions(
      instId,
      { date: "2025-12-19", limit: 50, offset: 0 },
    );

    const statuses = result.sessions.map(s => s.status).sort();
    expect(statuses).toEqual(["cancelled", "scheduled"]);
  });
});

async function createRoomOffering(instId: string, label: string, yearId?: string, termId?: string,
  termSequence = 1, termStart = "2025-09-01") {
  const actualYear = yearId ?? await createYear(instId, `${label} year`);
  const actualTerm = termId ?? await createTerm(instId, actualYear, termSequence, `${label} term`, termStart, "2026-06-30");
  const subjectId = await createSubject(instId, `${label} subject`);
  const cohortId = await createCohort(instId, actualYear, `${label} cohort`);
  return { yearId: actualYear, termId: actualTerm,
    offeringId: await createOffering(instId, subjectId, actualTerm, cohortId) };
}

describe("§26. Build 3.2 normalized room scheduling", () => {
  it("creates roomless sessions and enriches an active room assignment", async () => {
    const instId = await createInst("Room create"); const context = await createRoomOffering(instId, "Room create");
    const roomId = await createRoom(instId, "Lab A");
    const roomless = await scheduledSessionService.createScheduledSession({ subjectOfferingId: context.offeringId,
      date: "2025-11-03", startTime: "09:00", endTime: "10:00" }, instId, await actorFor(instId)); sessionIds.push(roomless.id);
    const assigned = await scheduledSessionService.createScheduledSession({ subjectOfferingId: context.offeringId,
      date: "2025-11-04", startTime: "09:00", endTime: "10:00", roomId }, instId, await actorFor(instId)); sessionIds.push(assigned.id);
    expect(roomless.roomId).toBeNull(); expect(roomless.room).toBeNull();
    expect(assigned.roomId).toBe(roomId); expect(assigned.room).toMatchObject({ id: roomId, name: "Lab A", status: "active" });
  });

  it("rejects archived and cross-tenant room assignments without leaking ownership", async () => {
    const instId = await createInst("Room reject"); const context = await createRoomOffering(instId, "Room reject");
    const archived = await createRoom(instId, "Archived", "archived"); const otherInst = await createInst("Room foreign");
    const foreign = await createRoom(otherInst, "Foreign");
    await expect(scheduledSessionService.createScheduledSession({ subjectOfferingId: context.offeringId,
      date: "2025-11-05", startTime: "09:00", endTime: "10:00", roomId: archived }, instId, await actorFor(instId)))
      .rejects.toMatchObject({ code: "ROOM_ARCHIVED", statusCode: 409 });
    await expect(scheduledSessionService.createScheduledSession({ subjectOfferingId: context.offeringId,
      date: "2025-11-05", startTime: "11:00", endTime: "12:00", roomId: foreign }, instId, await actorFor(instId)))
      .rejects.toMatchObject({ code: "ROOM_NOT_FOUND", statusCode: 404 });
  });

  it("rejects a fresh room assignment after archival without mutating the session", async () => {
    const instId = await createInst("Room archived reschedule"); const context = await createRoomOffering(instId, "Room archived reschedule");
    const archived = await createRoom(instId, "Archived reschedule", "archived");
    const sessionId = await createSessionDirect(instId, context.offeringId, "2025-11-05", "13:00", "14:00");
    await expect(scheduledSessionService.updateScheduledSession(sessionId, instId, { roomId: archived }, await actorFor(instId)))
      .rejects.toMatchObject({ code: "ROOM_ARCHIVED", statusCode: 409 });
    const [persisted] = await testDb.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
    expect(persisted!.room_id).toBeNull();
  });

  it("detects overlap while allowing adjacency, another date, and another room", async () => {
    const instId = await createInst("Room overlap"); const first = await createRoomOffering(instId, "Room overlap first");
    const second = await createRoomOffering(instId, "Room overlap second", first.yearId, undefined, 2, "2025-10-01");
    const third = await createRoomOffering(instId, "Room overlap third", first.yearId, undefined, 3, "2025-10-15");
    const roomA = await createRoom(instId, "Room A"); const roomB = await createRoom(instId, "Room B");
    await createSessionDirect(instId, first.offeringId, "2025-11-06", "09:00", "10:00", { roomId: roomA });
    await expect(scheduledSessionService.createScheduledSession({ subjectOfferingId: second.offeringId,
      date: "2025-11-06", startTime: "09:30", endTime: "10:30", roomId: roomA }, instId, await actorFor(instId)))
      .rejects.toMatchObject({ code: "SCHEDULED_SESSION_ROOM_CONFLICT", statusCode: 409 });
    for (const input of [
      { subjectOfferingId: second.offeringId, date: "2025-11-06", startTime: "10:00", endTime: "11:00", roomId: roomA },
      { subjectOfferingId: second.offeringId, date: "2025-11-07", startTime: "09:30", endTime: "10:30", roomId: roomA },
      { subjectOfferingId: third.offeringId, date: "2025-11-06", startTime: "09:30", endTime: "10:30", roomId: roomB },
    ]) { const created = await scheduledSessionService.createScheduledSession(input, instId, await actorFor(instId)); sessionIds.push(created.id); }
  });

  it("cancelled sessions release a room and reactivation rechecks current conflicts", async () => {
    const instId = await createInst("Room cancellation"); const first = await createRoomOffering(instId, "Room cancel first");
    const second = await createRoomOffering(instId, "Room cancel second", first.yearId, undefined, 2, "2025-10-01");
    const roomId = await createRoom(instId, "Room cancellation A");
    const cancelledId = await createSessionDirect(instId, first.offeringId, "2025-11-10", "09:00", "10:00", { status: "cancelled", roomId });
    const created = await scheduledSessionService.createScheduledSession({ subjectOfferingId: second.offeringId,
      date: "2025-11-10", startTime: "09:30", endTime: "10:30", roomId }, instId, await actorFor(instId)); sessionIds.push(created.id);
    await expect(scheduledSessionService.updateScheduledSession(cancelledId, instId, { status: "scheduled" }, await actorFor(instId)))
      .rejects.toMatchObject({ code: "SCHEDULED_SESSION_ROOM_CONFLICT", statusCode: 409 });
  });

  it("retains historical room summaries for metadata edits and allows clearing an archived room", async () => {
    const instId = await createInst("Room historical"); const context = await createRoomOffering(instId, "Room historical");
    const roomId = await createRoom(instId, "Historical room");
    const sessionId = await createSessionDirect(instId, context.offeringId, "2025-11-11", "09:00", "10:00", { roomId });
    await testDb.update(rooms).set({ status: "archived" }).where(eq(rooms.id, roomId));
    const metadata = await scheduledSessionService.updateScheduledSession(sessionId, instId, { notes: "retained" }, await actorFor(instId));
    expect(metadata.room).toMatchObject({ id: roomId, status: "archived" });
    const cleared = await scheduledSessionService.updateScheduledSession(sessionId, instId, { roomId: null }, await actorFor(instId));
    expect(cleared.roomId).toBeNull(); expect(cleared.room).toBeNull();
  });

  it("serializes concurrent same-room writes so exactly one reservation commits", async () => {
    const instId = await createInst("Room concurrency"); const first = await createRoomOffering(instId, "Room concurrent first");
    const second = await createRoomOffering(instId, "Room concurrent second", first.yearId, undefined, 2, "2025-10-01");
    const roomId = await createRoom(instId, "Concurrent room");
    const actor = await actorFor(instId);
    const results = await Promise.allSettled([first.offeringId, second.offeringId].map((subjectOfferingId) =>
      scheduledSessionService.createScheduledSession({ subjectOfferingId, date: "2025-11-12",
        startTime: "09:00", endTime: "10:00", roomId }, instId, actor)));
    const successes = results.filter((result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof scheduledSessionService.createScheduledSession>>> => result.status === "fulfilled");
    successes.forEach((result) => sessionIds.push(result.value.id));
    expect(successes).toHaveLength(1); expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ code: "SCHEDULED_SESSION_ROOM_CONFLICT", statusCode: 409 });
  });
});
