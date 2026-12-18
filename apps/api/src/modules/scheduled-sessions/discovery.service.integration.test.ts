/**
 * Scheduled Sessions — Discovery Service/Repository Integration Tests.
 *
 * Real service + repository behavior against a live PostgreSQL database
 * (NOT mocked). Proof of offering discovery + teacher browse + exact
 * eligibility queries, including the active-chain filter, ordering, privacy,
 * and pagination (limit+1 → hasMore, no COUNT(*)).
 *
 * NOTE: the frozen schema limits each institution-term to a single ACTIVE
 * offering (unique subject_offerings_institution_term_status_idx on
 * institution_id, academic_term_id, status). Tests therefore use a distinct
 * term per offering within a tenant.
 *
 * Requires TEST_DATABASE_URL and DB_TEST_CONFIRMATION=development.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { inArray } from "drizzle-orm";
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
} from "@education-template/database/schema";
import * as schema from "@education-template/database/schema";

let testDb: PostgresJsDatabase<typeof schema>;

vi.mock("../../lib/db/database.js", () => ({
  getDb: () => testDb,
  closeDb: vi.fn(),
}));

const { discoveryService } = await import("./discovery.service.js");

const instIds: string[] = [];
const yearIds: string[] = [];
const termIds: string[] = [];
const cohortIds: string[] = [];
const subjectIds: string[] = [];
const offeringIds: string[] = [];
const appUserIds: string[] = [];
const membershipIds: string[] = [];
const assignmentIds: string[] = [];

beforeAll(async () => {
  testDb = getTestDb();
});

afterAll(async () => {
  if (assignmentIds.length)
    await testDb!.delete(teaching_assignments).where(inArray(teaching_assignments.id, assignmentIds)).catch(() => {});
  if (offeringIds.length)
    await testDb!.delete(subject_offerings).where(inArray(subject_offerings.id, offeringIds)).catch(() => {});
  if (subjectIds.length)
    await testDb!.delete(subjects).where(inArray(subjects.id, subjectIds)).catch(() => {});
  if (cohortIds.length)
    await testDb!.delete(academic_cohorts).where(inArray(academic_cohorts.id, cohortIds)).catch(() => {});
  if (termIds.length)
    await testDb!.delete(academic_terms).where(inArray(academic_terms.id, termIds)).catch(() => {});
  if (yearIds.length)
    await testDb!.delete(academic_years).where(inArray(academic_years.id, yearIds)).catch(() => {});
  if (membershipIds.length)
    await testDb!.delete(institution_memberships).where(inArray(institution_memberships.id, membershipIds)).catch(() => {});
  if (appUserIds.length)
    await testDb!.delete(application_users).where(inArray(application_users.id, appUserIds)).catch(() => {});
  if (instIds.length)
    await testDb!.delete(institutions).where(inArray(institutions.id, instIds)).catch(() => {});
  await closeTestDb();
});

// ---------------------------------------------------------------------------
// Helpers (display-name aware)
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

async function createCohort(instId: string, yearId: string, name: string, status: "active" | "archived" = "active"): Promise<string> {
  const [row] = await testDb.insert(academic_cohorts).values({ institution_id: instId, academic_year_id: yearId, name, status }).returning();
  cohortIds.push(row!.id);
  return row!.id;
}

async function createSubject(instId: string, name: string, code?: string, status: "active" | "archived" = "active"): Promise<string> {
  const [row] = await testDb.insert(subjects).values({ institution_id: instId, name, code: code ?? null, status }).returning();
  subjectIds.push(row!.id);
  return row!.id;
}

async function createOffering(instId: string, subjectId: string, termId: string, cohortId: string): Promise<string> {
  const [row] = await testDb.insert(subject_offerings).values({ institution_id: instId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId }).returning();
  offeringIds.push(row!.id);
  return row!.id;
}

async function createMember(
  instId: string,
  opts: { displayName?: string | null; avatarUrl?: string | null; status?: "active" | "suspended" | "archived" } = {},
): Promise<string> {
  const [appUser] = await testDb.insert(application_users).values({
    email: `user-${randomUuid().slice(0, 8)}@test.example.com`,
    auth_user_id: null,
    display_name: opts.displayName ?? null,
    avatar_url: opts.avatarUrl ?? null,
  }).returning();
  appUserIds.push(appUser!.id);
  const [row] = await testDb.insert(institution_memberships).values({
    institution_id: instId,
    user_id: appUser!.id,
    status: opts.status ?? "active",
  }).returning();
  membershipIds.push(row!.id);
  return row!.id;
}

async function createAssignment(instId: string, membershipId: string, subjectOfferingId: string): Promise<string> {
  const [row] = await testDb.insert(teaching_assignments).values({
    institution_id: instId,
    institution_membership_id: membershipId,
    subject_offering_id: subjectOfferingId,
  }).returning();
  assignmentIds.push(row!.id);
  return row!.id;
}

// ============================================================================
// §Offering discovery — live query proof
// ============================================================================

describe("Discovery — offering browse (live active-chain + ordering + paging)", () => {
  it("returns response shape and respects limit (no COUNT), limit+1 hasMore", async () => {
    const instId = await createInst("Off Disc Shape");
    const yearId = await createYear(instId, "2025-2026");
    const term1 = await createTerm(instId, yearId, 1, "Term 1");
    const term2 = await createTerm(instId, yearId, 2, "Term 2");
    const cohortA = await createCohort(instId, yearId, "Class A");
    const cohortB = await createCohort(instId, yearId, "Class B");
    const subjA = await createSubject(instId, "Mathematics", "MATH101");
    await createOffering(instId, subjA, term1, cohortA);
    await createOffering(instId, subjA, term2, cohortB);

    const result = await discoveryService.discoverOfferings(instId, { limit: 1, offset: 0 });
    expect(result.offerings).toHaveLength(1);
    expect(result.limit).toBe(1);
    expect(result.offset).toBe(0);
    expect(result.hasMore).toBe(true); // 2 rows exist, 1 requested → hasMore

    const item = result.offerings[0]!;
    expect(item.subjectOfferingId).toBeDefined();
    expect(item.subject).toMatchObject({ code: "MATH101", name: "Mathematics" });
    expect(item.cohort).toMatchObject({ name: "Class A" });
    expect(item.term).toMatchObject({ name: "Term 1" });
    expect(item.academicYear).toMatchObject({ name: "2025-2026" });

    const page2 = await discoveryService.discoverOfferings(instId, { limit: 1, offset: 1 });
    expect(page2.offerings).toHaveLength(1);
    expect(page2.hasMore).toBe(false);
    expect(page2.offerings[0]!.term.name).toBe("Term 2");
  }, 60000);

  it("orders by subject.name ASC, cohort.name ASC, term.name ASC", async () => {
    const instId = await createInst("Off Disc Order");
    const yearId = await createYear(instId, "2025-2026");
    const t = (seq: number, name: string) => createTerm(instId, yearId, seq, name);
    const t1 = await t(1, "Alpha Term");
    const t2 = await t(2, "Beta Term");
    const t3 = await t(3, "Gamma Term");
    const t4 = await t(4, "Delta Term");
    const t5 = await t(5, "Epsilon Term");
    const cohortA = await createCohort(instId, yearId, "Alpha Cohort");
    const cohortB = await createCohort(instId, yearId, "Beta Cohort");
    const cohortC = await createCohort(instId, yearId, "Gamma Cohort");
    const cohortD = await createCohort(instId, yearId, "Delta Cohort");
    const cohortE = await createCohort(instId, yearId, "Epsilon Cohort");
    const subjAlpha = await createSubject(instId, "Alpha Subject");
    const subjBeta = await createSubject(instId, "Beta Subject");
    const subjZulu = await createSubject(instId, "Zulu Subject");

    await createOffering(instId, subjZulu, t5, cohortE);
    await createOffering(instId, subjAlpha, t1, cohortA);
    await createOffering(instId, subjAlpha, t2, cohortB);
    await createOffering(instId, subjAlpha, t3, cohortC);
    await createOffering(instId, subjBeta, t4, cohortD);

    const result = await discoveryService.discoverOfferings(instId, { limit: 50, offset: 0 });
    const keys = result.offerings.map((o) => `${o.subject.name}|${o.cohort.name}|${o.term.name}`);
    expect(keys).toEqual([
      "Alpha Subject|Alpha Cohort|Alpha Term",
      "Alpha Subject|Beta Cohort|Beta Term",
      "Alpha Subject|Gamma Cohort|Gamma Term",
      "Beta Subject|Delta Cohort|Delta Term",
      "Zulu Subject|Epsilon Cohort|Epsilon Term",
    ]);
  }, 60000);

  it("search matches subject.name, subject.code, cohort.name case-insensitively", async () => {
    const instId = await createInst("Off Disc Search");
    const yearId = await createYear(instId, "2025-2026");
    const term1 = await createTerm(instId, yearId, 1, "Term 1");
    const term2 = await createTerm(instId, yearId, 2, "Term 2");
    const cohortMatch = await createCohort(instId, yearId, "Advanced Physics Class");
    const cohortOther = await createCohort(instId, yearId, "Basic Math Class");
    const subjMath = await createSubject(instId, "Mathematics", "MATH101");
    const subjChem = await createSubject(instId, "Chemistry", "CHEM202");

    await createOffering(instId, subjMath, term1, cohortOther);
    await createOffering(instId, subjChem, term2, cohortMatch);

    const byName = await discoveryService.discoverOfferings(instId, { q: "math", limit: 50, offset: 0 });
    expect(byName.offerings.map((o) => o.subject.name)).toContain("Mathematics");

    const byCode = await discoveryService.discoverOfferings(instId, { q: "chem202", limit: 50, offset: 0 });
    expect(byCode.offerings.map((o) => o.subject.name)).toContain("Chemistry");

    const byCohort = await discoveryService.discoverOfferings(instId, { q: "advanced physics", limit: 50, offset: 0 });
    expect(byCohort.offerings.map((o) => o.cohort.name)).toContain("Advanced Physics Class");
  }, 60000);

  it("null subject.code is never matched by search on code", async () => {
    const instId = await createInst("Off Disc NullCode");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const cohortId = await createCohort(instId, yearId, "Class NullCode");
    const subj = await createSubject(instId, "No Code Subject"); // code = null
    await createOffering(instId, subj, termId, cohortId);

    const byInstitution = await discoveryService.discoverOfferings(instId, { limit: 50, offset: 0 });
    expect(byInstitution.offerings).toHaveLength(1);

    const searched = await discoveryService.discoverOfferings(instId, { q: "missing-code", limit: 50, offset: 0 });
    expect(searched.offerings).toHaveLength(0);
  }, 60000);

  it("blank q means no search — returns all active offerings", async () => {
    const instId = await createInst("Off Disc BlankQ");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const cohortId = await createCohort(instId, yearId, "Class BlankQ");
    const subj = await createSubject(instId, "Blank Q Subject");
    await createOffering(instId, subj, termId, cohortId);

    const result = await discoveryService.discoverOfferings(instId, { q: "   ", limit: 50, offset: 0 });
    expect(result.offerings.map((o) => o.subject.name)).toContain("Blank Q Subject");
  }, 60000);

  it("excludes offerings whose subject/cohort is archived (active-chain)", async () => {
    const instId = await createInst("Off Disc Inactive");
    const yearId = await createYear(instId, "2025-2026");
    const term1 = await createTerm(instId, yearId, 1, "Term 1");
    const term2 = await createTerm(instId, yearId, 2, "Term 2");
    const term3 = await createTerm(instId, yearId, 3, "Term 3");
    const cohortActive = await createCohort(instId, yearId, "Class Active");
    const cohortArchived = await createCohort(instId, yearId, "Class Archived", "archived");
    const cohortThird = await createCohort(instId, yearId, "Class Third");
    const subjActive = await createSubject(instId, "Active Subject");
    const subjArchived = await createSubject(instId, "Archived Subject", undefined, "archived");

    await createOffering(instId, subjActive, term1, cohortActive);
    await createOffering(instId, subjActive, term2, cohortArchived); // archived cohort → excluded
    await createOffering(instId, subjArchived, term3, cohortThird); // archived subject → excluded

    const result = await discoveryService.discoverOfferings(instId, { limit: 50, offset: 0 });
    expect(result.offerings).toHaveLength(1);
    expect(result.offerings[0]!.cohort.name).toBe("Class Active");
    expect(result.offerings[0]!.subject.name).toBe("Active Subject");
  }, 60000);

  it("isolates by tenant — another institution's offerings never returned", async () => {
    const instA = await createInst("Off Disc Tenant A");
    const instB = await createInst("Off Disc Tenant B");
    const yearA = await createYear(instA, "2025-2026");
    const yearB = await createYear(instB, "2025-2026");
    const termA = await createTerm(instA, yearA, 1, "Term A");
    const termB = await createTerm(instB, yearB, 1, "Term B");
    const cohortA = await createCohort(instA, yearA, "Class A");
    const cohortB = await createCohort(instB, yearB, "Class B");
    const subjA = await createSubject(instA, "A Subject");
    const subjB = await createSubject(instB, "B Subject");
    await createOffering(instA, subjA, termA, cohortA);
    await createOffering(instB, subjB, termB, cohortB);

    const forA = await discoveryService.discoverOfferings(instA, { limit: 50, offset: 0 });
    const forB = await discoveryService.discoverOfferings(instB, { limit: 50, offset: 0 });
    expect(forA.offerings).toHaveLength(1);
    expect(forA.offerings[0]!.subject.name).toBe("A Subject");
    expect(forB.offerings[0]!.subject.name).toBe("B Subject");
  }, 60000);
});

// ============================================================================
// §Teacher browse — live query proof
// ============================================================================

describe("Discovery — teacher browse (current TA + active membership + ordering)", () => {
  it("returns only currently-eligible teachers with current teaching assignment on the offering", async () => {
    const instId = await createInst("Teach Browse");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const cohortId = await createCohort(instId, yearId, "Class TB");
    const subjId = await createSubject(instId, "TB Subject");
    const offeringId = await createOffering(instId, subjId, termId, cohortId);

    const withTA = await createMember(instId, { displayName: "Alice" });
    const noTA = await createMember(instId, { displayName: "Noone" });
    await createAssignment(instId, withTA, offeringId);

    const { teachers } = await discoveryService.browseTeachers(instId, offeringId, { limit: 50, offset: 0 });
    const ids = teachers.map((t) => t.membershipId);
    expect(ids).toContain(withTA);
    expect(ids).not.toContain(noTA); // no teaching assignment → ineligible
    const alice = teachers.find((t) => t.membershipId === withTA)!;
    expect(alice.displayName).toBe("Alice");
    expect(alice.avatarUrl).toBeNull();
  }, 60000);

  it("excludes suspended/archived memberships even with an assignment", async () => {
    const instId = await createInst("Teach Browse Inactive");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const cohortId = await createCohort(instId, yearId, "Class TBI");
    const subjId = await createSubject(instId, "TBI Subject");
    const offeringId = await createOffering(instId, subjId, termId, cohortId);

    const active = await createMember(instId, { displayName: "Active" });
    const suspended = await createMember(instId, { displayName: "Suspended", status: "suspended" });
    await createAssignment(instId, active, offeringId);
    await createAssignment(instId, suspended, offeringId);

    const { teachers } = await discoveryService.browseTeachers(instId, offeringId, { limit: 50, offset: 0 });
    const ids = teachers.map((t) => t.membershipId);
    expect(ids).toContain(active);
    expect(ids).not.toContain(suspended);
  }, 60000);

  it("isolates by tenant and offering — only same offering + same institution", async () => {
    const instA = await createInst("Teach Browse TenantA");
    const instB = await createInst("Teach Browse TenantB");
    const yearA = await createYear(instA, "2025-2026");
    const yearB = await createYear(instB, "2025-2026");
    const termA = await createTerm(instA, yearA, 1, "Term A");
    const termA2 = await createTerm(instA, yearA, 2, "Term A2");
    const termB = await createTerm(instB, yearB, 1, "Term B");
    const cohortA = await createCohort(instA, yearA, "Class A");
    const cohortC = await createCohort(instA, yearA, "Class C");
    const cohortB = await createCohort(instB, yearB, "Class B");
    const subjA = await createSubject(instA, "A Subj");
    const subjB = await createSubject(instB, "B Subj");
    const offA = await createOffering(instA, subjA, termA, cohortA);
    const offA2 = await createOffering(instA, subjA, termA2, cohortC);
    const offB = await createOffering(instB, subjB, termB, cohortB);

    const teacherA = await createMember(instA, { displayName: "TA" });
    const teacherB = await createMember(instB, { displayName: "TB" });
    await createAssignment(instA, teacherA, offA);
    await createAssignment(instA, teacherA, offA2);
    await createAssignment(instB, teacherB, offB);

    const forA = await discoveryService.browseTeachers(instA, offA, { limit: 50, offset: 0 });
    expect(forA.teachers.map((t) => t.membershipId)).toEqual([teacherA]);

    const forA2 = await discoveryService.browseTeachers(instA, offA2, { limit: 50, offset: 0 });
    expect(forA2.teachers.map((t) => t.membershipId)).toEqual([teacherA]);

    const forB = await discoveryService.browseTeachers(instB, offB, { limit: 50, offset: 0 });
    expect(forB.teachers.map((t) => t.membershipId)).toEqual([teacherB]);
  }, 60000);

  it("named displayName search matches only non-null displayName, NULL always unfiltered", async () => {
    const instId = await createInst("Teach Browse Search");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const cohortId = await createCohort(instId, yearId, "Class Search");
    const subjId = await createSubject(instId, "Search Subj");
    const offeringId = await createOffering(instId, subjId, termId, cohortId);

    const carol = await createMember(instId, { displayName: "Carol Johnson" });
    const nullName = await createMember(instId, { displayName: null, avatarUrl: "https://x/a.png" });
    await createAssignment(instId, carol, offeringId);
    await createAssignment(instId, nullName, offeringId);

    const matched = await discoveryService.browseTeachers(instId, offeringId, { q: "johnson", limit: 50, offset: 0 });
    expect(matched.teachers.map((t) => t.membershipId)).toEqual([carol]);

    const all = await discoveryService.browseTeachers(instId, offeringId, { limit: 50, offset: 0 });
    const allIds = all.teachers.map((t) => t.membershipId);
    expect(allIds).toHaveLength(2);
    const nullIdx = all.teachers.findIndex((t) => t.membershipId === nullName);
    const carolIdx = all.teachers.findIndex((t) => t.membershipId === carol);
    expect(carolIdx).toBeLessThan(nullIdx); // displayName ASC NULLS LAST
    const nullTeacher = all.teachers[nullIdx]!;
    expect(nullTeacher.displayName).toBeNull();
    expect(nullTeacher.avatarUrl).toBe("https://x/a.png");
  }, 60000);

  it("orders by displayName ASC NULLS LAST, then membershipId ASC; paging with limit+1 hasMore", async () => {
    const instId = await createInst("Teach Browse Order");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const cohortId = await createCohort(instId, yearId, "Class Order");
    const subjId = await createSubject(instId, "Order Subj");
    const offeringId = await createOffering(instId, subjId, termId, cohortId);

    const zed = await createMember(instId, { displayName: "Zed" });
    const alpha = await createMember(instId, { displayName: "Alpha" });
    const nullA = await createMember(instId, { displayName: null });
    await createAssignment(instId, zed, offeringId);
    await createAssignment(instId, alpha, offeringId);
    await createAssignment(instId, nullA, offeringId);

    const page1 = await discoveryService.browseTeachers(instId, offeringId, { limit: 2, offset: 0 });
    expect(page1.teachers.map((t) => t.displayName)).toEqual(["Alpha", "Zed"]);
    expect(page1.hasMore).toBe(true);

    const page2 = await discoveryService.browseTeachers(instId, offeringId, { limit: 2, offset: 2 });
    expect(page2.teachers.map((t) => t.displayName)).toEqual([null]);
    expect(page2.hasMore).toBe(false);
  }, 60000);
});

// ============================================================================
// §Teacher exact eligibility — live query proof
// ============================================================================

describe("Discovery — teacher exact eligibility (dedupe/sort + current-only)", () => {
  it("returns ONLY currently-eligible requested IDs, deduplicated and sorted by membershipId", async () => {
    const instId = await createInst("Teach Exact");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const cohortId = await createCohort(instId, yearId, "Class Exact");
    const subjId = await createSubject(instId, "Exact Subj");
    const offeringId = await createOffering(instId, subjId, termId, cohortId);

    const eligible = await createMember(instId, { displayName: "Eligible" });
    const suspended = await createMember(instId, { displayName: "Suspended", status: "suspended" });
    const neverAssigned = await createMember(instId, { displayName: "Never" });
    await createAssignment(instId, eligible, offeringId);
    await createAssignment(instId, suspended, offeringId); // suspended → ineligible

    const result = await discoveryService.resolveEligibleTeachers(
      instId,
      offeringId,
      [neverAssigned, eligible, suspended, eligible, neverAssigned],
    );
    expect(result.map((t) => t.membershipId)).toEqual([eligible]);
    expect(result[0]!.displayName).toBe("Eligible");
  }, 60000);

  it("requested ID with assignment on a DIFFERENT offering or tenant is omitted", async () => {
    const instA = await createInst("Teach Exact TenantA");
    const instB = await createInst("Teach Exact TenantB");
    const yearA = await createYear(instA, "2025-2026");
    const yearB = await createYear(instB, "2025-2026");
    const termA = await createTerm(instA, yearA, 1, "Term A");
    const termA2 = await createTerm(instA, yearA, 2, "Term A2");
    const termB = await createTerm(instB, yearB, 1, "Term B");
    const cohortA = await createCohort(instA, yearA, "Class A");
    const cohortC = await createCohort(instA, yearA, "Class C");
    const cohortB = await createCohort(instB, yearB, "Class B");
    const subjA = await createSubject(instA, "A Subj");
    const subjB = await createSubject(instB, "B Subj");
    const offA1 = await createOffering(instA, subjA, termA, cohortA);
    const offA2 = await createOffering(instA, subjA, termA2, cohortC);
    const offB = await createOffering(instB, subjB, termB, cohortB);

    const teacherA = await createMember(instA, { displayName: "TA" });
    const teacherB = await createMember(instB, { displayName: "TB" });
    await createAssignment(instA, teacherA, offA1);
    await createAssignment(instA, teacherA, offA2);
    await createAssignment(instB, teacherB, offB);

    // teacherA HAS current assignment on offA2 → included
    const forA2 = await discoveryService.resolveEligibleTeachers(instA, offA2, [teacherA, teacherB]);
    expect(forA2.map((t) => t.membershipId)).toEqual([teacherA]);

    // teacherB is foreign-tenant → never returned
    const forA1 = await discoveryService.resolveEligibleTeachers(instA, offA1, [teacherA, teacherB]);
    expect(forA1.map((t) => t.membershipId)).toEqual([teacherA]);
  }, 60000);

  it("empty requested set → empty result (no query)", async () => {
    const instId = await createInst("Teach Exact Empty");
    const result = await discoveryService.resolveEligibleTeachers(instId, randomUuid(), []);
    expect(result).toEqual([]);
  }, 60000);

  it("response is an array ONLY (no paging metadata) — service returns eligible list directly", async () => {
    const instId = await createInst("Teach Exact Shape");
    const yearId = await createYear(instId, "2025-2026");
    const termId = await createTerm(instId, yearId, 1, "Term 1");
    const cohortId = await createCohort(instId, yearId, "Class Shape");
    const subjId = await createSubject(instId, "Shape Subj");
    const offeringId = await createOffering(instId, subjId, termId, cohortId);
    const m1 = await createMember(instId, { displayName: "M1" });
    const m2 = await createMember(instId, { displayName: "M2" });
    await createAssignment(instId, m1, offeringId);
    await createAssignment(instId, m2, offeringId);

    const result = await discoveryService.resolveEligibleTeachers(instId, offeringId, [m2, m1]);
    expect(Array.isArray(result)).toBe(true);
    expect(result.map((t) => t.membershipId)).toEqual([m1, m2].sort());
    const record = result as unknown as Record<string, unknown>;
    expect(record.limit).toBeUndefined();
    expect(record.hasMore).toBeUndefined();
  }, 60000);
});
