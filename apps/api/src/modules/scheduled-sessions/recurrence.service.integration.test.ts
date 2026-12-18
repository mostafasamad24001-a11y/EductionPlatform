import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { getTestDb, closeTestDb, randomUuid } from "@education-template/database/tests/helpers";
import {
  academic_cohorts, academic_terms, academic_years, application_users, institution_memberships,
  institutions, scheduled_session_recurrence_rule_teachers, scheduled_session_recurrence_rule_weekdays,
  scheduled_session_recurrence_exceptions, scheduled_session_recurrence_rules, scheduled_session_teachers,
  scheduled_sessions, session_types, subject_offerings, subjects, teaching_assignments,
} from "@education-template/database/schema";
import * as schema from "@education-template/database/schema";
import { canonicalizeRecurrence } from "./recurrence-canonical.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let testDb: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => testDb, closeDb: vi.fn() }));
const { recurrenceService } = await import("./recurrence.service.js");
const { scheduledSessionService } = await import("./scheduled-session.service.js");

let institutionId: string; let offeringId: string; let membershipId: string; let assignmentId: string;
let yearId: string; let termId: string; let cohortId: string; let subjectId: string; let userId: string;

beforeAll(async () => {
  testDb = getTestDb();
  const [institution] = await testDb.insert(institutions).values({ name: "Recurrence Service", slug: `recurrence-service-${randomUuid().slice(0, 6)}` }).returning(); institutionId = institution!.id;
  const [year] = await testDb.insert(academic_years).values({ institution_id: institutionId, name: `Year ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); yearId = year!.id;
  const [term] = await testDb.insert(academic_terms).values({ institution_id: institutionId, academic_year_id: yearId, sequence: 1, name: `Term ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); termId = term!.id;
  const [cohort] = await testDb.insert(academic_cohorts).values({ institution_id: institutionId, academic_year_id: yearId, name: `Cohort ${randomUuid()}` }).returning(); cohortId = cohort!.id;
  const [subject] = await testDb.insert(subjects).values({ institution_id: institutionId, name: `Subject ${randomUuid()}` }).returning(); subjectId = subject!.id;
  const [offering] = await testDb.insert(subject_offerings).values({ institution_id: institutionId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId }).returning(); offeringId = offering!.id;
  const [user] = await testDb.insert(application_users).values({ email: `${randomUuid()}@test.example.com`, display_name: "Historical Teacher" }).returning(); userId = user!.id;
  const [membership] = await testDb.insert(institution_memberships).values({ institution_id: institutionId, user_id: userId, status: "active" }).returning(); membershipId = membership!.id;
  const [assignment] = await testDb.insert(teaching_assignments).values({ institution_id: institutionId, institution_membership_id: membershipId, subject_offering_id: offeringId }).returning(); assignmentId = assignment!.id;
});

afterAll(async () => {
  if (!testDb || !institutionId) return;
  await testDb.delete(scheduled_session_recurrence_exceptions).where(eq(scheduled_session_recurrence_exceptions.institution_id, institutionId));
  await testDb.delete(scheduled_session_teachers).where(eq(scheduled_session_teachers.institution_id, institutionId));
  await testDb.delete(scheduled_sessions).where(eq(scheduled_sessions.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rule_teachers).where(eq(scheduled_session_recurrence_rule_teachers.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rule_weekdays).where(eq(scheduled_session_recurrence_rule_weekdays.institution_id, institutionId));
  await testDb.delete(scheduled_session_recurrence_rules).where(eq(scheduled_session_recurrence_rules.institution_id, institutionId));
  await testDb.delete(session_types).where(eq(session_types.institution_id, institutionId));
  await testDb.delete(teaching_assignments).where(eq(teaching_assignments.institution_id, institutionId));
  await testDb.delete(subject_offerings).where(eq(subject_offerings.id, offeringId));
  await testDb.delete(subjects).where(eq(subjects.id, subjectId));
  await testDb.delete(academic_cohorts).where(eq(academic_cohorts.id, cohortId));
  await testDb.delete(academic_terms).where(eq(academic_terms.id, termId));
  await testDb.delete(academic_years).where(eq(academic_years.id, yearId));
  const { audit_logs: _al } = await import("@education-template/database/schema");
  await testDb.transaction(async (tx) => { // audit_logs_cleanup_tx
    await tx.delete(_al).where(eq(_al.institution_id, institutionId));
  });
  await testDb.delete(institution_memberships).where(eq(institution_memberships.id, membershipId));
  await testDb.delete(application_users).where(eq(application_users.id, userId));
  await testDb.delete(institutions).where(eq(institutions.id, institutionId));
  await closeTestDb();
});

function definition(startTime = "09:00") {
  return canonicalizeRecurrence({ subjectOfferingId: offeringId, frequency: "weekly", intervalWeeks: 1,
    weekdays: [1], startsOn: "2026-09-07", termination: { type: "occurrenceCount", occurrenceCount: 3 },
    startTime, endTime: startTime === "09:00" ? "10:00" : "12:00", teacherMembershipIds: [membershipId], location: " Room 1 ", notes: " " });
}

describe("recurrence service live PostgreSQL behavior", () => {
  const key = randomUuid(); let ruleId = ""; let originalIds: string[] = [];
  it("previews every clean intended date in order", async () => {
    const result = await recurrenceService.preview(institutionId, definition());
    expect(result).toEqual({ occurrenceCount: 3, canGenerate: true, occurrences: [
      { date: "2026-09-07", conflicts: [] }, { date: "2026-09-14", conflicts: [] }, { date: "2026-09-21", conflicts: [] },
    ] });
  });
  it("atomically creates concrete sessions with immutable provenance and teachers", async () => {
    const result = await recurrenceService.create(institutionId, key, definition(), createTestActor({ institutionId, actorMembershipId: membershipId }));
    ruleId = result.recurrenceRule.id; originalIds = result.scheduledSessionIds;
    expect(result.idempotentReplay).toBe(false); expect(originalIds).toHaveLength(3);
    const rows = await testDb.select().from(scheduled_sessions)
      .where(eq(scheduled_sessions.recurrence_rule_id, ruleId))
      .orderBy(asc(scheduled_sessions.recurrence_occurrence_date));
    expect(rows.map((row) => row.recurrence_occurrence_date)).toEqual(["2026-09-07", "2026-09-14", "2026-09-21"]);
    expect(rows.every((row) => row.recurrence_occurrence_date === row.date)).toBe(true);
    const links = await testDb.select().from(scheduled_session_teachers).where(eq(scheduled_session_teachers.institution_id, institutionId));
    expect(links).toHaveLength(3);
  });
  it("replays before current validation after TeachingAssignment removal", async () => {
    await testDb.delete(teaching_assignments).where(eq(teaching_assignments.id, assignmentId));
    const result = await recurrenceService.create(institutionId, key, definition(), createTestActor({ institutionId, actorMembershipId: membershipId }));
    expect(result.idempotentReplay).toBe(true); expect(result.scheduledSessionIds).toEqual(originalIds);
  });
  it("returns exact mismatch error even after current domain state changed", async () => {
    await expect(recurrenceService.create(institutionId, key, definition("11:00"), createTestActor({ institutionId, actorMembershipId: membershipId }))).rejects.toMatchObject({ code: "SCHEDULED_SESSION_RECURRENCE_IDEMPOTENCY_KEY_REUSED", statusCode: 409 });
  });
  it("does not recreate individually deleted occurrences, including an empty replay", async () => {
    await testDb.delete(scheduled_session_teachers).where(eq(scheduled_session_teachers.institution_id, institutionId));
    await testDb.delete(scheduled_sessions).where(eq(scheduled_sessions.id, originalIds[0]!));
    const partial = await recurrenceService.create(institutionId, key, definition(), createTestActor({ institutionId, actorMembershipId: membershipId }));
    expect(partial.scheduledSessionIds).toHaveLength(2); expect(partial.generatedOccurrenceCount).toBe(3);
    await testDb.delete(scheduled_sessions).where(and(eq(scheduled_sessions.institution_id, institutionId), eq(scheduled_sessions.recurrence_rule_id, ruleId)));
    const empty = await recurrenceService.create(institutionId, key, definition(), createTestActor({ institutionId, actorMembershipId: membershipId }));
    expect(empty.scheduledSessionIds).toEqual([]); expect(empty.generatedOccurrenceCount).toBe(3);
  });
  it("keeps archived rules and inactive stored teachers readable", async () => {
    await testDb.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, offeringId));
    await testDb.update(institution_memberships).set({ status: "suspended" }).where(eq(institution_memberships.id, membershipId));
    const listed = await recurrenceService.list(institutionId, 50, 0);
    const detail = await recurrenceService.detail(institutionId, ruleId);
    expect(listed.recurrenceRules.map((item) => item.id)).toContain(ruleId);
    expect(detail.teachers).toEqual([{ membershipId, displayName: "Historical Teacher", avatarUrl: null }]);
  });
  it("serializes concurrent same-key generation into one stored result", async () => {
    await testDb.update(subject_offerings).set({ status: "active" }).where(eq(subject_offerings.id, offeringId));
    await testDb.update(institution_memberships).set({ status: "active" }).where(eq(institution_memberships.id, membershipId));
    const [assignment] = await testDb.insert(teaching_assignments).values({ institution_id: institutionId, institution_membership_id: membershipId, subject_offering_id: offeringId }).returning(); assignmentId = assignment!.id;
    const concurrentKey = randomUuid();
    const results = await Promise.all([recurrenceService.create(institutionId, concurrentKey, definition("11:00"), createTestActor({ institutionId, actorMembershipId: membershipId })), recurrenceService.create(institutionId, concurrentKey, definition("11:00"), createTestActor({ institutionId, actorMembershipId: membershipId }))]);
    expect(new Set(results.map((result) => result.recurrenceRule.id)).size).toBe(1);
    expect(results.filter((result) => result.idempotentReplay)).toHaveLength(1);
  }, 30000);

  it("persists type provenance, derives legacy history, reconciles projections, tombstones delete, and replays without current type validation", async () => {
    const [type] = await testDb.insert(session_types).values({ institution_id: institutionId, name: `Lecture ${randomUuid()}` }).returning();
    const typed = canonicalizeRecurrence({ ...definition("11:00"), startTime: "13:00", endTime: "14:00",
      termination: { type: "occurrenceCount", occurrenceCount: 4 }, sessionTypeId: type!.id });
    const typedKey = randomUuid();
    const created = await recurrenceService.create(institutionId, typedKey, typed, createTestActor({ institutionId, actorMembershipId: membershipId }));
    expect(created.scheduledSessionIds).toHaveLength(4);
    const generated = await testDb.select().from(scheduled_sessions)
      .where(eq(scheduled_sessions.recurrence_rule_id, created.recurrenceRule.id));
    expect(generated.every((session) => session.session_type_id === type!.id)).toBe(true);

    await testDb.update(session_types).set({ status: "archived" }).where(eq(session_types.id, type!.id));
    await expect(recurrenceService.create(institutionId, typedKey, typed, createTestActor({ institutionId, actorMembershipId: membershipId }))).resolves.toMatchObject({
      idempotentReplay: true,
      scheduledSessionIds: created.scheduledSessionIds,
    });
    await expect(recurrenceService.create(institutionId, randomUuid(), typed, createTestActor({ institutionId, actorMembershipId: membershipId }))).rejects.toMatchObject({
      code: "SESSION_TYPE_ARCHIVED", statusCode: 409,
    });

    const firstId = created.scheduledSessionIds[0]!;
    await scheduledSessionService.updateScheduledSession(firstId, institutionId, { status: "cancelled" }, createTestActor({ institutionId, actorMembershipId: membershipId }));
    await expect(scheduledSessionService.updateScheduledSession(firstId, institutionId, { status: "scheduled" }, createTestActor({ institutionId, actorMembershipId: membershipId })))
      .rejects.toMatchObject({ code: "SESSION_TYPE_ARCHIVED", statusCode: 409 });
    await testDb.update(session_types).set({ status: "active" }).where(eq(session_types.id, type!.id));
    await scheduledSessionService.updateScheduledSession(firstId, institutionId, { status: "scheduled" }, createTestActor({ institutionId, actorMembershipId: membershipId }));
    await scheduledSessionService.updateScheduledSession(firstId, institutionId, { location: "Changed location" }, createTestActor({ institutionId, actorMembershipId: membershipId }));

    await testDb.update(scheduled_sessions).set({ date: "2026-09-15" })
      .where(eq(scheduled_sessions.id, created.scheduledSessionIds[1]!));
    await testDb.update(scheduled_sessions).set({ status: "cancelled" })
      .where(eq(scheduled_sessions.id, created.scheduledSessionIds[2]!));
    await testDb.update(scheduled_sessions).set({ notes: "Legacy note" })
      .where(eq(scheduled_sessions.id, created.scheduledSessionIds[3]!));
    await testDb.insert(scheduled_session_recurrence_exceptions).values({ institution_id: institutionId,
      recurrence_rule_id: created.recurrenceRule.id, recurrence_occurrence_date: "2026-09-14", kind: "modified" });
    const beforeRead = await testDb.select().from(scheduled_session_recurrence_exceptions)
      .where(eq(scheduled_session_recurrence_exceptions.recurrence_rule_id, created.recurrenceRule.id));
    const history = await recurrenceService.detail(institutionId, created.recurrenceRule.id);
    expect(history.occurrences.map((item) => item.state)).toEqual(["modified", "rescheduled", "cancelled", "modified"]);
    const afterRead = await testDb.select().from(scheduled_session_recurrence_exceptions)
      .where(eq(scheduled_session_recurrence_exceptions.recurrence_rule_id, created.recurrenceRule.id));
    expect(afterRead).toEqual(beforeRead);
    await testDb.delete(scheduled_session_teachers).where(eq(scheduled_session_teachers.scheduled_session_id, created.scheduledSessionIds[3]!));
    await testDb.delete(scheduled_sessions).where(eq(scheduled_sessions.id, created.scheduledSessionIds[3]!));
    const missing = await recurrenceService.detail(institutionId, created.recurrenceRule.id);
    expect(missing.occurrences[3]).toMatchObject({ state: "untracked_missing", scheduledSessionId: null });

    await scheduledSessionService.updateScheduledSession(firstId, institutionId, { location: "Room 1" }, createTestActor({ institutionId, actorMembershipId: membershipId }));
    const restored = await recurrenceService.detail(institutionId, created.recurrenceRule.id);
    expect(restored.occurrences[0]!.state).toBe("normal");
    await Promise.all([
      scheduledSessionService.updateScheduledSession(firstId, institutionId, { notes: "Concurrent A" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
      scheduledSessionService.updateScheduledSession(firstId, institutionId, { notes: "Concurrent B" }, createTestActor({ institutionId, actorMembershipId: membershipId })),
    ]);
    const projection = await testDb.select().from(scheduled_session_recurrence_exceptions).where(and(
      eq(scheduled_session_recurrence_exceptions.recurrence_rule_id, created.recurrenceRule.id),
      eq(scheduled_session_recurrence_exceptions.recurrence_occurrence_date, "2026-09-07"),
    ));
    expect(projection).toHaveLength(1); expect(projection[0]!.kind).toBe("modified");
    await scheduledSessionService.updateScheduledSession(firstId, institutionId, { notes: null }, createTestActor({ institutionId, actorMembershipId: membershipId }));
    expect((await recurrenceService.detail(institutionId, created.recurrenceRule.id)).occurrences[0]!.state).toBe("normal");
    await scheduledSessionService.deleteScheduledSession(firstId, institutionId, createTestActor({ institutionId, actorMembershipId: membershipId }));
    const deleted = await recurrenceService.detail(institutionId, created.recurrenceRule.id);
    expect(deleted.occurrences[0]).toMatchObject({ state: "deleted", scheduledSessionId: null, currentDate: null });
    const replay = await recurrenceService.create(institutionId, typedKey, typed, createTestActor({ institutionId, actorMembershipId: membershipId }));
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.scheduledSessionIds).not.toContain(firstId);
    const tombstone = await testDb.select().from(scheduled_session_recurrence_exceptions).where(and(
      eq(scheduled_session_recurrence_exceptions.recurrence_rule_id, created.recurrenceRule.id),
      eq(scheduled_session_recurrence_exceptions.recurrence_occurrence_date, "2026-09-07"),
    ));
    expect(tombstone).toHaveLength(1); expect(tombstone[0]!.kind).toBe("deleted");
  }, 120000);
});
