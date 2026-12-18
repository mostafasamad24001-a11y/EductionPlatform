import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { closeTestDb, getTestDb, randomUuid } from "@education-template/database/tests/helpers";
import {
  academic_cohorts, academic_terms, academic_years, application_users, institution_memberships,
  institutions, rooms, scheduled_session_recurrence_rule_teachers,
  scheduled_session_recurrence_rule_weekdays, scheduled_session_recurrence_rules,
  scheduled_session_teachers, scheduled_sessions, subject_offerings, subjects,
  teaching_assignments,
} from "@education-template/database/schema";
import * as schema from "@education-template/database/schema";
import { canonicalizeRecurrence } from "./recurrence-canonical.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let testDb: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => testDb, closeDb: vi.fn() }));
const { recurrenceService } = await import("./recurrence.service.js");

let institutionId: string; let offeringId: string; let competingOfferingId: string;
let cohortId: string; let competingCohortId: string; let roomId: string; let teacherId: string;
let yearId: string; let termId: string; let competingTermId: string; let subjectId: string; let userId: string;

function recurrence(overrides: Record<string, unknown> = {}) {
  return canonicalizeRecurrence({
    subjectOfferingId: offeringId, frequency: "weekly", intervalWeeks: 1, weekdays: [1],
    startsOn: "2026-10-05", termination: { type: "occurrenceCount", occurrenceCount: 3 },
    startTime: "09:00", endTime: "10:00", teacherMembershipIds: [teacherId],
    location: null, notes: null, roomId, ...overrides,
  });
}

async function competingSession(date: string, options: { sameOffering?: boolean; teacher?: boolean } = {}) {
  const [session] = await testDb.insert(scheduled_sessions).values({
    institution_id: institutionId,
    subject_offering_id: options.sameOffering ? offeringId : competingOfferingId,
    date, start_time: options.sameOffering ? "09:00" : "09:15", end_time: "09:45", status: "scheduled", room_id: roomId,
  }).returning();
  if (options.teacher) await testDb.insert(scheduled_session_teachers).values({
    institution_id: institutionId, scheduled_session_id: session!.id,
    institution_membership_id: teacherId,
  });
  return session!;
}

beforeAll(async () => {
  testDb = getTestDb();
  const [institution] = await testDb.insert(institutions).values({ name: "Recurrence Rooms", slug: `recurrence-rooms-${randomUuid().slice(0, 6)}` }).returning(); institutionId = institution!.id;
  const [year] = await testDb.insert(academic_years).values({ institution_id: institutionId, name: `Year ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); yearId = year!.id;
  const [term] = await testDb.insert(academic_terms).values({ institution_id: institutionId, academic_year_id: yearId, sequence: 1, name: `Term ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); termId = term!.id;
  const [competingTerm] = await testDb.insert(academic_terms).values({ institution_id: institutionId, academic_year_id: yearId, sequence: 2, name: `Term ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); competingTermId = competingTerm!.id;
  const [cohort, competingCohort] = await testDb.insert(academic_cohorts).values([
    { institution_id: institutionId, academic_year_id: yearId, name: `Cohort ${randomUuid()}` },
    { institution_id: institutionId, academic_year_id: yearId, name: `Cohort ${randomUuid()}` },
  ]).returning(); cohortId = cohort!.id; competingCohortId = competingCohort!.id;
  const [subject] = await testDb.insert(subjects).values({ institution_id: institutionId, name: `Subject ${randomUuid()}` }).returning(); subjectId = subject!.id;
  const [offering, competingOffering] = await testDb.insert(subject_offerings).values([
    { institution_id: institutionId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId },
    { institution_id: institutionId, subject_id: subjectId, academic_term_id: competingTermId, academic_cohort_id: competingCohortId },
  ]).returning(); offeringId = offering!.id; competingOfferingId = competingOffering!.id;
  const [user] = await testDb.insert(application_users).values({ email: `${randomUuid()}@test.example.com`, display_name: "Room Teacher" }).returning(); userId = user!.id;
  const [membership] = await testDb.insert(institution_memberships).values({ institution_id: institutionId, user_id: userId, status: "active" }).returning(); teacherId = membership!.id;
  await testDb.insert(teaching_assignments).values({ institution_id: institutionId, institution_membership_id: teacherId, subject_offering_id: offeringId });
  const [room] = await testDb.insert(rooms).values({ institution_id: institutionId, name: "Recurrence Room" }).returning(); roomId = room!.id;
});

beforeEach(async () => {
  await testDb.delete(scheduled_session_teachers).where(eq(scheduled_session_teachers.institution_id, institutionId));
  await testDb.delete(scheduled_sessions).where(eq(scheduled_sessions.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rule_teachers).where(eq(scheduled_session_recurrence_rule_teachers.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rule_weekdays).where(eq(scheduled_session_recurrence_rule_weekdays.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rules).where(eq(scheduled_session_recurrence_rules.institution_id, institutionId));
  await testDb.update(rooms).set({ status: "active" }).where(eq(rooms.id, roomId));
});

afterAll(async () => {
  if (!testDb || !institutionId) return;
  await testDb.delete(scheduled_session_teachers).where(eq(scheduled_session_teachers.institution_id, institutionId));
  await testDb.delete(scheduled_sessions).where(eq(scheduled_sessions.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rule_teachers).where(eq(scheduled_session_recurrence_rule_teachers.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rule_weekdays).where(eq(scheduled_session_recurrence_rule_weekdays.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rules).where(eq(scheduled_session_recurrence_rules.institution_id, institutionId));
  await testDb.delete(teaching_assignments).where(eq(teaching_assignments.institution_id, institutionId));
  await testDb.delete(rooms).where(eq(rooms.institution_id, institutionId));
  await testDb.delete(subject_offerings).where(eq(subject_offerings.institution_id, institutionId));
  await testDb.delete(subjects).where(eq(subjects.id, subjectId));
  await testDb.delete(academic_cohorts).where(eq(academic_cohorts.institution_id, institutionId));
  await testDb.delete(academic_terms).where(eq(academic_terms.institution_id, institutionId));
  await testDb.delete(academic_years).where(eq(academic_years.id, yearId));
  const { audit_logs: _al } = await import("@education-template/database/schema");
  await testDb.transaction(async (tx) => { // audit_logs_cleanup_tx
    await tx.delete(_al).where(eq(_al.institution_id, institutionId));
  });
  await testDb.delete(institution_memberships).where(eq(institution_memberships.id, teacherId));
  await testDb.delete(application_users).where(eq(application_users.id, userId));
  await testDb.delete(institutions).where(eq(institutions.id, institutionId));
  await closeTestDb();
});

describe("recurrence room live PostgreSQL behavior", () => {
  it("returns every clean room occurrence and canGenerate=true", async () => {
    await expect(recurrenceService.preview(institutionId, recurrence())).resolves.toEqual({
      occurrenceCount: 3, canGenerate: true, occurrences: [
        { date: "2026-10-05", conflicts: [] }, { date: "2026-10-12", conflicts: [] }, { date: "2026-10-19", conflicts: [] },
      ],
    });
  });

  it("reports only room on the occupied date and retains clean occurrences", async () => {
    await competingSession("2026-10-12");
    await expect(recurrenceService.preview(institutionId, recurrence())).resolves.toEqual({
      occurrenceCount: 3, canGenerate: false, occurrences: [
        { date: "2026-10-05", conflicts: [] }, { date: "2026-10-12", conflicts: ["room"] }, { date: "2026-10-19", conflicts: [] },
      ],
    });
  });

  it("orders duplicate, cohort, teacher, and room conflicts deterministically", async () => {
    await competingSession("2026-10-05", { sameOffering: true, teacher: true });
    const result = await recurrenceService.preview(institutionId, recurrence());
    expect(result.occurrences[0]).toEqual({ date: "2026-10-05", conflicts: ["duplicate", "cohort", "teacher", "room"] });
  });

  it("generates room provenance on the rule and every session", async () => {
    const result = await recurrenceService.create(institutionId, randomUuid(), recurrence(), createTestActor({ institutionId, actorMembershipId: teacherId }));
    expect(result.idempotentReplay).toBe(false); expect(result.scheduledSessionIds).toHaveLength(3);
    const [rule] = await testDb.select().from(scheduled_session_recurrence_rules).where(eq(scheduled_session_recurrence_rules.id, result.recurrenceRule.id));
    const sessions = await testDb.select().from(scheduled_sessions).where(eq(scheduled_sessions.recurrence_rule_id, result.recurrenceRule.id));
    expect(rule!.room_id).toBe(roomId); expect(sessions).toHaveLength(3);
    expect(sessions.every((session) => session.room_id === roomId)).toBe(true);
  });

  it("returns ROOM_CONFLICT and atomically rolls back every recurrence child", async () => {
    await competingSession("2026-10-12"); const key = randomUuid();
    await expect(recurrenceService.create(institutionId, key, recurrence(), createTestActor({ institutionId, actorMembershipId: teacherId }))).rejects.toMatchObject({ code: "SCHEDULED_SESSION_ROOM_CONFLICT", statusCode: 409 });
    const rules = await testDb.select().from(scheduled_session_recurrence_rules).where(and(eq(scheduled_session_recurrence_rules.institution_id, institutionId), eq(scheduled_session_recurrence_rules.idempotency_key, key)));
    expect(rules).toHaveLength(0);
    const generated = await testDb.select().from(scheduled_sessions).where(and(eq(scheduled_sessions.institution_id, institutionId), eq(scheduled_sessions.subject_offering_id, offeringId)));
    expect(generated).toHaveLength(0);
    expect(await testDb.select().from(scheduled_session_recurrence_rule_weekdays).where(eq(scheduled_session_recurrence_rule_weekdays.institution_id, institutionId))).toHaveLength(0);
    expect(await testDb.select().from(scheduled_session_recurrence_rule_teachers).where(eq(scheduled_session_recurrence_rule_teachers.institution_id, institutionId))).toHaveLength(0);
  });

  it("preserves duplicate precedence over a simultaneous room conflict", async () => {
    await competingSession("2026-10-05", { sameOffering: true, teacher: true });
    await expect(recurrenceService.create(institutionId, randomUuid(), recurrence(), createTestActor({ institutionId, actorMembershipId: teacherId }))).rejects.toMatchObject({ code: "SCHEDULED_SESSION_DUPLICATE", statusCode: 409 });
  });

  it("replays an archived room without active-room, conflict, or regeneration work", async () => {
    const key = randomUuid(); const created = await recurrenceService.create(institutionId, key, recurrence(), createTestActor({ institutionId, actorMembershipId: teacherId }));
    await testDb.update(rooms).set({ status: "archived" }).where(eq(rooms.id, roomId));
    await competingSession("2026-10-12");
    const replay = await recurrenceService.create(institutionId, key, recurrence(), createTestActor({ institutionId, actorMembershipId: teacherId }));
    expect(replay.idempotentReplay).toBe(true); expect(replay.recurrenceRule.id).toBe(created.recurrenceRule.id);
    expect(replay.scheduledSessionIds).toEqual(created.scheduledSessionIds);
    const rows = await testDb.select().from(scheduled_sessions).where(eq(scheduled_sessions.recurrence_rule_id, created.recurrenceRule.id));
    expect(rows).toHaveLength(3);
  });

  it("reconstructs persisted null roomId for same-key replay", async () => {
    const key = randomUuid(); const definition = recurrence({ roomId: null, startsOn: "2026-11-02" });
    const created = await recurrenceService.create(institutionId, key, definition, createTestActor({ institutionId, actorMembershipId: teacherId }));
    const replay = await recurrenceService.create(institutionId, key, definition, createTestActor({ institutionId, actorMembershipId: teacherId }));
    expect(created.recurrenceRule.roomId).toBeNull(); expect(replay.idempotentReplay).toBe(true);
    expect(replay.recurrenceRule.id).toBe(created.recurrenceRule.id);
  });
});
