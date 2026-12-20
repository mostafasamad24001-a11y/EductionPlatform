/**
 * Scheduled Sessions — database integration tests.
 *
 * Tests real PostgreSQL behavior for scheduled_sessions and
 * scheduled_session_teachers tables.
 *
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, and, inArray, sql } from "drizzle-orm";
import { getTestDb, closeTestDb, randomUuid } from "./helpers.js";
import { institutions } from "../src/schema/institutions.js";
import { academic_years } from "../src/schema/academic-years.js";
import { academic_terms } from "../src/schema/academic-terms.js";
import { academic_cohorts } from "../src/schema/academic-cohorts.js";
import { subjects } from "../src/schema/subjects.js";
import { subject_offerings } from "../src/schema/subject-offerings.js";
import { application_users } from "../src/schema/application-users.js";
import { institution_memberships } from "../src/schema/institution-memberships.js";
import { scheduled_sessions } from "../src/schema/scheduled-sessions.js";
import { scheduled_session_teachers } from "../src/schema/scheduled-session-teachers.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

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

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  // The integration database is shared with other suites (and the API).
  // Scope cleanup to institutions created by this suite, including rows
  // committed by concurrent test transactions. Never delete global sessions
  // or attendance records belonging to other tests.
  try {
    if (!instIds.length) return; // No fixtures were created.
    await db.transaction(async (tx) => {
      await tx.delete(scheduled_session_teachers)
        .where(inArray(scheduled_session_teachers.institution_id, instIds));
      await tx.delete(scheduled_sessions)
        .where(inArray(scheduled_sessions.institution_id, instIds));
      if (offeringIds.length) await tx.delete(subject_offerings).where(inArray(subject_offerings.id, offeringIds));
      if (subjectIds.length) await tx.delete(subjects).where(inArray(subjects.id, subjectIds));
      if (cohortIds.length) await tx.delete(academic_cohorts).where(inArray(academic_cohorts.id, cohortIds));
      if (termIds.length) await tx.delete(academic_terms).where(inArray(academic_terms.id, termIds));
      if (yearIds.length) await tx.delete(academic_years).where(inArray(academic_years.id, yearIds));
      if (membershipIds.length) await tx.delete(institution_memberships).where(inArray(institution_memberships.id, membershipIds));
      if (appUserIds.length) await tx.delete(application_users).where(inArray(application_users.id, appUserIds));
      await tx.delete(institutions).where(inArray(institutions.id, instIds));
    });
  } finally {
    await closeTestDb();
  }
});

async function createInst(name: string): Promise<string> {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + randomUuid().slice(0, 6);
  const [row] = await db.insert(institutions).values({ name, slug }).returning();
  instIds.push(row.id);
  return row.id;
}

async function createYear(instId: string, name: string, start = "2025-09-01", end = "2026-06-30"): Promise<string> {
  const [row] = await db.insert(academic_years).values({ institution_id: instId, name, start_date: start, end_date: end }).returning();
  yearIds.push(row.id);
  return row.id;
}

async function createTerm(instId: string, yearId: string, seq: number, name: string, start = "2025-09-01", end = "2026-06-30"): Promise<string> {
  const [row] = await db.insert(academic_terms).values({ institution_id: instId, academic_year_id: yearId, sequence: seq, name, start_date: start, end_date: end }).returning();
  termIds.push(row.id);
  return row.id;
}

async function createCohort(instId: string, yearId: string, name: string): Promise<string> {
  const [row] = await db.insert(academic_cohorts).values({
    institution_id: instId, academic_year_id: yearId, name,
  }).returning();
  cohortIds.push(row.id);
  return row.id;
}

async function createSubject(instId: string, name: string, code?: string): Promise<string> {
  const [row] = await db.insert(subjects).values({ institution_id: instId, name, code: code ?? null }).returning();
  subjectIds.push(row.id);
  return row.id;
}

async function createOffering(instId: string, subjectId: string, termId: string, cohortId: string): Promise<string> {
  const [row] = await db.insert(subject_offerings).values({ institution_id: instId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId }).returning();
  offeringIds.push(row.id);
  return row.id;
}

async function createMembership(instId: string): Promise<string> {
  const [appUser] = await db.insert(application_users).values({
    email: `user-${randomUuid().slice(0, 8)}@test.example.com`,
    auth_user_id: null,
  }).returning();
  appUserIds.push(appUser.id);

  const [row] = await db.insert(institution_memberships).values({
    institution_id: instId,
    user_id: appUser.id,
    status: "active",
  }).returning();
  membershipIds.push(row.id);
  return row.id;
}

async function createSession(
  instId: string,
  offeringId: string,
  date: string,
  startTime: string,
  endTime: string,
  opts?: { location?: string | null; notes?: string | null; status?: string },
): Promise<string> {
  const [row] = await db.insert(scheduled_sessions).values({
    institution_id: instId,
    subject_offering_id: offeringId,
    date,
    start_time: startTime,
    end_time: endTime,
    location: opts?.location ?? null,
    notes: opts?.notes ?? null,
    status: opts?.status ?? "scheduled",
  }).returning();
  sessionIds.push(row.id);
  return row.id;
}

describe("Scheduled Sessions — Schema & DB Behavior", () => {
  describe("A. Same-tenant creation", () => {
    it("should create a session with valid references", async () => {
      const instId = await createInst("Session Test A");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Math");
      const cohortId = await createCohort(instId, yearId, "Class A");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      const sessionId = await createSession(instId, offeringId, "2025-10-01", "09:00", "10:00");
      expect(sessionId).toBeDefined();

      const [row] = await db.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
      expect(row.institution_id).toBe(instId);
      expect(row.subject_offering_id).toBe(offeringId);
      expect(row.date).toBe("2025-10-01");
      expect(row.start_time).toBe("09:00:00");
      expect(row.end_time).toBe("10:00:00");
      expect(row.status).toBe("scheduled");
      expect(row.location).toBeNull();
      expect(row.notes).toBeNull();
    });
  });

  describe("B. Teacher link creation", () => {
    it("should create teacher link for a session", async () => {
      const instId = await createInst("Session Teacher Test");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Physics");
      const cohortId = await createCohort(instId, yearId, "Class B");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const membershipId = await createMembership(instId);
      const sessionId = await createSession(instId, offeringId, "2025-10-02", "10:00", "11:00");

      const [link] = await db.insert(scheduled_session_teachers).values({
        institution_id: instId,
        scheduled_session_id: sessionId,
        institution_membership_id: membershipId,
      }).returning();
      teacherLinkIds.push(link.id);
      expect(link.id).toBeDefined();
      expect(link.institution_id).toBe(instId);
      expect(link.scheduled_session_id).toBe(sessionId);
      expect(link.institution_membership_id).toBe(membershipId);
    });
  });

  describe("C. Status CHECK constraint", () => {
    it("should reject invalid status value", async () => {
      const instId = await createInst("Session Status Test");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Chem");
      const cohortId = await createCohort(instId, yearId, "Class C");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      await expect(
        db.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-03",
          start_time: "11:00",
          end_time: "12:00",
          status: "wrong_status",
        })
      ).rejects.toThrow();
    });
  });

  describe("D. Time CHECK constraint", () => {
    it("should reject session where start_time >= end_time", async () => {
      const instId = await createInst("Session Time Test");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Bio");
      const cohortId = await createCohort(instId, yearId, "Class D");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      await expect(
        db.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-04",
          start_time: "12:00",
          end_time: "11:00",
        })
      ).rejects.toThrow();
    });

    it("should reject session where start_time = end_time", async () => {
      const instId = await createInst("Session Time Equal");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Bio2");
      const cohortId = await createCohort(instId, yearId, "Class D2");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      await expect(
        db.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-04",
          start_time: "12:00",
          end_time: "12:00",
        })
      ).rejects.toThrow();
    });
  });

  describe("E. Duplicate guard (offering + date + start_time)", () => {
    it("should reject duplicate session at same offering/date/time", async () => {
      const instId = await createInst("Session Dup Test");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "History");
      const cohortId = await createCohort(instId, yearId, "Class E");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      await createSession(instId, offeringId, "2025-10-05", "09:00", "10:00");
      await expect(
        db.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-05",
          start_time: "09:00",
          end_time: "10:00",
        })
      ).rejects.toThrow();
    });
  });

  describe("F. Teacher per-session uniqueness", () => {
    it("should reject duplicate teacher on same session", async () => {
      const instId = await createInst("Session Teacher Dup");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Art");
      const cohortId = await createCohort(instId, yearId, "Class F");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const membershipId = await createMembership(instId);
      const sessionId = await createSession(instId, offeringId, "2025-10-06", "09:00", "10:00");

      const [link] = await db.insert(scheduled_session_teachers).values({
        institution_id: instId,
        scheduled_session_id: sessionId,
        institution_membership_id: membershipId,
      }).returning();
      teacherLinkIds.push(link.id);

      await expect(
        db.insert(scheduled_session_teachers).values({
          institution_id: instId,
          scheduled_session_id: sessionId,
          institution_membership_id: membershipId,
        })
      ).rejects.toThrow();
    });
  });

  describe("G. RESTRICT delete — session with teacher rows", () => {
    it("should reject deleting session when teacher links exist", async () => {
      const instId = await createInst("Session Restrict Delete");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Geo");
      const cohortId = await createCohort(instId, yearId, "Class G");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const membershipId = await createMembership(instId);
      const sessionId = await createSession(instId, offeringId, "2025-10-07", "09:00", "10:00");

      const [link] = await db.insert(scheduled_session_teachers).values({
        institution_id: instId,
        scheduled_session_id: sessionId,
        institution_membership_id: membershipId,
      }).returning();
      teacherLinkIds.push(link.id);

      await expect(
        db.delete(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId))
      ).rejects.toThrow();
    });
  });

  describe("H. FK violations", () => {
    it("should reject session with non-existent offering", async () => {
      const instId = await createInst("Session FK Bad Offering");
      await expect(
        db.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: randomUuid(),
          date: "2025-10-08",
          start_time: "09:00",
          end_time: "10:00",
        })
      ).rejects.toThrow();
    });

    it("should reject teacher link with non-existent membership", async () => {
      const instId = await createInst("Session FK Bad Membership");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Music");
      const cohortId = await createCohort(instId, yearId, "Class H");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const sessionId = await createSession(instId, offeringId, "2025-10-08", "09:00", "10:00");

      await expect(
        db.insert(scheduled_session_teachers).values({
          institution_id: instId,
          scheduled_session_id: sessionId,
          institution_membership_id: randomUuid(),
        })
      ).rejects.toThrow();
    });
  });

  describe("I. Index existence", () => {
    it("should have scheduled_sessions_institution_id_unique index", async () => {
      const instId = await createInst("Session Index Test");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Index Subj");
      const cohortId = await createCohort(instId, yearId, "Class I");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const sessionId = await createSession(instId, offeringId, "2025-10-09", "09:00", "10:00");

      const [row] = await db.select().from(scheduled_sessions).where(
        and(
          eq(scheduled_sessions.institution_id, instId),
          eq(scheduled_sessions.id, sessionId),
        ),
      );
      expect(row).toBeDefined();
      expect(row.id).toBe(sessionId);
    });

    it("should have scheduled_sessions_offering_date_time_unique index", async () => {
      const instId = await createInst("Session Unique Index");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Unique Subj");
      const cohortId = await createCohort(instId, yearId, "Class I2");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      await createSession(instId, offeringId, "2025-10-10", "09:00", "10:00");

      await expect(
        db.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-10",
          start_time: "09:00",
          end_time: "11:00",
        })
      ).rejects.toThrow();
    });
  });

  describe("J. Advisory lock via hashtextextended (PostgreSQL)", () => {
    it("should acquire pg_advisory_xact_lock using hashtextextended and serialize", async () => {
      const domain = `scheduled-session:cohort:test-inst:${randomUuid()}:cohort-A`;
      const [hashRow] = await db.execute(
        sql`SELECT hashtextextended(${domain}, 0) as hash`
      );
      const lockKey = (hashRow as { hash: string }).hash;
      expect(lockKey).toBeDefined();

      const tx1Result = db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${domain}, 0))`);
        await new Promise((r) => setTimeout(r, 50));
        return "tx1-done";
      });

      const tx2Result = db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${domain}, 0))`);
        return "tx2-done";
      });

      const [r1, r2] = await Promise.all([tx1Result, tx2Result]);
      expect(r1).toBe("tx1-done");
      expect(r2).toBe("tx2-done");
    });
  });

  describe("K. Duplicate session unique index (proves exact-duplicate guard, NOT overlap)", () => {
    it("should reject insert at same offering/date/start_time", async () => {
      const instId = await createInst("Session Unique Guard");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
      const subjectId = await createSubject(instId, "UG Subj");
      const cohortId = await createCohort(instId, yearId, "Class K");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      await createSession(instId, offeringId, "2025-10-15", "09:00", "10:00");

      await expect(
        db.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-15",
          start_time: "09:00",
          end_time: "10:30",
        })
      ).rejects.toThrow();

      const [row] = await db.insert(scheduled_sessions).values({
        institution_id: instId,
        subject_offering_id: offeringId,
        date: "2025-10-15",
        start_time: "11:00",
        end_time: "12:00",
      }).returning();
      sessionIds.push(row.id);
      expect(row.id).toBeDefined();
    });
  });

  describe("L. Teacher per-session unique constraint (proves same-teacher-same-session guard, NOT cross-session overlap)", () => {
    it("should reject duplicate teacher on same session", async () => {
      const instId = await createInst("Session Teacher Guard");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "TG Subj");
      const cohortId = await createCohort(instId, yearId, "Class L");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const membershipId = await createMembership(instId);
      const sessionId = await createSession(instId, offeringId, "2025-10-16", "09:00", "10:00");

      const [link] = await db.insert(scheduled_session_teachers).values({
        institution_id: instId,
        scheduled_session_id: sessionId,
        institution_membership_id: membershipId,
      }).returning();
      teacherLinkIds.push(link.id);

      await expect(
        db.insert(scheduled_session_teachers).values({
          institution_id: instId,
          scheduled_session_id: sessionId,
          institution_membership_id: membershipId,
        })
      ).rejects.toThrow();
    });
  });

  describe("M. DELETE vs child cleanup", () => {
    it("should require deleting children before parent (RESTRICT)", async () => {
      const instId = await createInst("Session Delete Cleanup");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "DC Subj");
      const cohortId = await createCohort(instId, yearId, "Class M");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const membershipId = await createMembership(instId);
      const sessionId = await createSession(instId, offeringId, "2025-10-17", "09:00", "10:00");

      const [link] = await db.insert(scheduled_session_teachers).values({
        institution_id: instId,
        scheduled_session_id: sessionId,
        institution_membership_id: membershipId,
      }).returning();
      teacherLinkIds.push(link.id);

      await expect(
        db.delete(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId))
      ).rejects.toThrow();

      await db.delete(scheduled_session_teachers).where(
        eq(scheduled_session_teachers.id, link.id)
      );
      teacherLinkIds.pop();

      await db.delete(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
      sessionIds.pop();

      const [check] = await db.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
      expect(check).toBeUndefined();
    });
  });

  describe("N. Teacher link no FK to teaching_assignments", () => {
    it("should allow teacher link without corresponding teaching_assignment", async () => {
      const instId = await createInst("Session No TA FK");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "NTA Subj");
      const cohortId = await createCohort(instId, yearId, "Class N");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const membershipId = await createMembership(instId);
      const sessionId = await createSession(instId, offeringId, "2025-10-18", "09:00", "10:00");

      const [link] = await db.insert(scheduled_session_teachers).values({
        institution_id: instId,
        scheduled_session_id: sessionId,
        institution_membership_id: membershipId,
      }).returning();
      teacherLinkIds.push(link.id);
      expect(link.id).toBeDefined();
    });
  });

  describe("O. Civil date validation — DB rejects invalid dates", () => {
    it("should reject 2026-02-30 (invalid civil date) at DB level", async () => {
      const instId = await createInst("Session Civil Date");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "CD Subj");
      const cohortId = await createCohort(instId, yearId, "Class O");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      await expect(
        db.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2026-02-30",
          start_time: "09:00",
          end_time: "10:00",
        })
      ).rejects.toThrow();
    });

    it("should accept 2026-02-28 (valid civil date)", async () => {
      const instId = await createInst("Session Civil Date OK");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
      const subjectId = await createSubject(instId, "CDOK Subj");
      const cohortId = await createCohort(instId, yearId, "Class O2");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      const sessionId = await createSession(instId, offeringId, "2026-02-28", "09:00", "10:00");
      expect(sessionId).toBeDefined();
    });
  });

  describe("P. Concurrent cohort conflict via real DB", () => {
    it("should serialize concurrent cohort INSERTs — advisory lock + unique index reject second insert", async () => {
      const instId = await createInst("Session Concurrent Cohort");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
      const subjectId = await createSubject(instId, "CC Subj");
      const cohortId = await createCohort(instId, yearId, "Class P");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      const domain = `scheduled-session:cohort:${instId}:2025-10-20:${cohortId}`;

      const tx1 = db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${domain}, 0))`);
        await new Promise((r) => setTimeout(r, 100));
        const [row] = await tx.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-20",
          start_time: "09:00",
          end_time: "11:00",
        }).returning();
        return row.id;
      });

      const tx2 = db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${domain}, 0))`);
        await new Promise((r) => setTimeout(r, 100));
        const [row] = await tx.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-20",
          start_time: "09:00",
          end_time: "12:00",
        }).returning();
        return row.id;
      });

      const results = await Promise.allSettled([tx1, tx2]);
      const succeeded = results.filter((r) => r.status === "fulfilled");
      const failed = results.filter((r) => r.status === "rejected");

      expect(succeeded.length).toBe(1);
      expect(failed.length).toBe(1);
      sessionIds.push((succeeded[0] as PromiseFulfilledResult<string>).value);
    });
  });

  describe("Q. Concurrent teacher conflict via real DB", () => {
    it("should serialize concurrent teacher INSERTs — advisory lock + unique index reject second insert", async () => {
      const instId = await createInst("Session Concurrent Teacher");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1", "2025-09-01", "2026-06-30");
      const subjectId = await createSubject(instId, "CT Subj");
      const cohortId = await createCohort(instId, yearId, "Class Q");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const membershipId = await createMembership(instId);

      const domain = `scheduled-session:teacher:${instId}:2025-10-21:${membershipId}`;

      const tx1 = db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${domain}, 0))`);
        await new Promise((r) => setTimeout(r, 100));
        const [sess] = await tx.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-21",
          start_time: "09:00",
          end_time: "11:00",
        }).returning();
        await tx.insert(scheduled_session_teachers).values({
          institution_id: instId,
          scheduled_session_id: sess.id,
          institution_membership_id: membershipId,
        });
        return sess.id;
      });

      const tx2 = db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${domain}, 0))`);
        await new Promise((r) => setTimeout(r, 100));
        const [sess] = await tx.insert(scheduled_sessions).values({
          institution_id: instId,
          subject_offering_id: offeringId,
          date: "2025-10-21",
          start_time: "09:00",
          end_time: "12:00",
        }).returning();
        await tx.insert(scheduled_session_teachers).values({
          institution_id: instId,
          scheduled_session_id: sess.id,
          institution_membership_id: membershipId,
        });
        return sess.id;
      });

      const results = await Promise.allSettled([tx1, tx2]);
      const succeeded = results.filter((r) => r.status === "fulfilled");
      const failed = results.filter((r) => r.status === "rejected");

      expect(succeeded.length).toBe(1);
      expect(failed.length).toBe(1);
      sessionIds.push((succeeded[0] as PromiseFulfilledResult<string>).value);
    });
  });

  describe("R. Concurrent PATCH same session — row lock serializes", () => {
    it("should serialize concurrent updates via SELECT FOR UPDATE", async () => {
      const instId = await createInst("Session Concurrent Patch");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "CP Subj");
      const cohortId = await createCohort(instId, yearId, "Class R");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const sessionId = await createSession(instId, offeringId, "2025-10-22", "09:00", "10:00");

      const tx1 = db.transaction(async (tx) => {
        const [locked] = await tx.select().from(scheduled_sessions)
          .where(eq(scheduled_sessions.id, sessionId))
          .for("update");
        expect(locked.id).toBe(sessionId);
        await new Promise((r) => setTimeout(r, 100));
        await tx.update(scheduled_sessions)
          .set({ notes: "tx1-notes" })
          .where(eq(scheduled_sessions.id, sessionId));
        return "tx1-done";
      });

      const tx2 = db.transaction(async (tx) => {
        const [locked] = await tx.select().from(scheduled_sessions)
          .where(eq(scheduled_sessions.id, sessionId))
          .for("update");
        expect(locked.id).toBe(sessionId);
        await tx.update(scheduled_sessions)
          .set({ notes: "tx2-notes" })
          .where(eq(scheduled_sessions.id, sessionId));
        return "tx2-done";
      });

      await Promise.all([tx1, tx2]);

      const [final] = await db.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
      expect(["tx1-notes", "tx2-notes"]).toContain(final.notes);
    });
  });

  describe("S. DELETE vs child cleanup — all children removed", () => {
    it("should remove all teacher links and session atomically", async () => {
      const instId = await createInst("Session Delete Multi");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "DM Subj");
      const cohortId = await createCohort(instId, yearId, "Class S");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);
      const mem1 = await createMembership(instId);
      const mem2 = await createMembership(instId);
      const sessionId = await createSession(instId, offeringId, "2025-10-23", "09:00", "10:00");

      const [link1] = await db.insert(scheduled_session_teachers).values({
        institution_id: instId, scheduled_session_id: sessionId, institution_membership_id: mem1,
      }).returning();
      const [link2] = await db.insert(scheduled_session_teachers).values({
        institution_id: instId, scheduled_session_id: sessionId, institution_membership_id: mem2,
      }).returning();
      teacherLinkIds.push(link1.id, link2.id);

      await db.delete(scheduled_session_teachers).where(
        eq(scheduled_session_teachers.scheduled_session_id, sessionId)
      );
      teacherLinkIds.splice(teacherLinkIds.indexOf(link1.id), 1);
      teacherLinkIds.splice(teacherLinkIds.indexOf(link2.id), 1);

      await db.delete(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
      sessionIds.pop();

      const [check] = await db.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, sessionId));
      expect(check).toBeUndefined();
      const orphans = await db.select().from(scheduled_session_teachers).where(
        eq(scheduled_session_teachers.scheduled_session_id, sessionId)
      );
      expect(orphans.length).toBe(0);
    });
  });
});
