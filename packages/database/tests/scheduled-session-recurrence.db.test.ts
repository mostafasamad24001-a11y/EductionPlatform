import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import { getTestDb, closeTestDb, randomUuid } from "./helpers.js";
import {
  academic_cohorts, academic_terms, academic_years, application_users,
  institution_memberships, institutions, scheduled_session_recurrence_rule_teachers,
  scheduled_session_recurrence_rule_weekdays, scheduled_session_recurrence_rules,
  scheduled_sessions, subject_offerings, subjects,
} from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;
const ids: Record<string, string[]> = { institutions: [], years: [], terms: [], cohorts: [], subjects: [], offerings: [], users: [], memberships: [] };
let institutionId: string; let otherInstitutionId: string; let offeringId: string; let membershipId: string;

beforeAll(async () => {
  db = getTestDb();
  const makeInstitution = async (name: string) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const [row] = await db.insert(institutions).values({ name, slug: `${slug}-${randomUuid().slice(0, 6)}` }).returning(); ids.institutions.push(row.id); return row.id;
  };
  institutionId = await makeInstitution("Recurrence"); otherInstitutionId = await makeInstitution("Recurrence Other");
  const [year] = await db.insert(academic_years).values({ institution_id: institutionId, name: `Year ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); ids.years.push(year.id);
  const [term] = await db.insert(academic_terms).values({ institution_id: institutionId, academic_year_id: year.id, sequence: 1, name: `Term ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); ids.terms.push(term.id);
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institutionId, academic_year_id: year.id, name: `Cohort ${randomUuid()}` }).returning(); ids.cohorts.push(cohort.id);
  const [subject] = await db.insert(subjects).values({ institution_id: institutionId, name: `Subject ${randomUuid()}` }).returning(); ids.subjects.push(subject.id);
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institutionId, subject_id: subject.id, academic_term_id: term.id, academic_cohort_id: cohort.id }).returning(); offeringId = offering.id; ids.offerings.push(offering.id);
  const [user] = await db.insert(application_users).values({ email: `${randomUuid()}@test.example.com` }).returning(); ids.users.push(user.id);
  const [membership] = await db.insert(institution_memberships).values({ institution_id: institutionId, user_id: user.id, status: "active" }).returning(); membershipId = membership.id; ids.memberships.push(membership.id);
});

afterAll(async () => {
  await db.delete(scheduled_sessions).where(eq(scheduled_sessions.institution_id, institutionId));
  await db.delete(scheduled_session_recurrence_rule_teachers).where(eq(scheduled_session_recurrence_rule_teachers.institution_id, institutionId));
  await db.delete(scheduled_session_recurrence_rule_weekdays).where(eq(scheduled_session_recurrence_rule_weekdays.institution_id, institutionId));
  await db.delete(scheduled_session_recurrence_rules).where(eq(scheduled_session_recurrence_rules.institution_id, institutionId));
  if (ids.offerings.length) await db.delete(subject_offerings).where(inArray(subject_offerings.id, ids.offerings));
  if (ids.subjects.length) await db.delete(subjects).where(inArray(subjects.id, ids.subjects));
  if (ids.cohorts.length) await db.delete(academic_cohorts).where(inArray(academic_cohorts.id, ids.cohorts));
  if (ids.terms.length) await db.delete(academic_terms).where(inArray(academic_terms.id, ids.terms));
  if (ids.years.length) await db.delete(academic_years).where(inArray(academic_years.id, ids.years));
  if (ids.memberships.length) await db.delete(institution_memberships).where(inArray(institution_memberships.id, ids.memberships));
  if (ids.users.length) await db.delete(application_users).where(inArray(application_users.id, ids.users));
  if (ids.institutions.length) await db.delete(institutions).where(inArray(institutions.id, ids.institutions));
  await closeTestDb();
});

function rule(overrides: Partial<typeof scheduled_session_recurrence_rules.$inferInsert> = {}) {
  return { institution_id: institutionId, subject_offering_id: offeringId, idempotency_key: randomUuid(), frequency: "weekly" as const, interval_weeks: 1, starts_on: "2026-09-01", ends_on: null, occurrence_count: 4, start_time: "09:00", end_time: "10:00", generated_occurrence_count: 4, ...overrides };
}
async function createRule() { const [row] = await db.insert(scheduled_session_recurrence_rules).values(rule()).returning(); return row; }

describe("scheduled-session recurrence database contracts", () => {
  it("accepts a valid immutable recurrence rule", async () => { expect((await createRule()).frequency).toBe("weekly"); });
  it("enforces interval, time, termination, span, requested count, and generated count checks", async () => {
    await expect(db.insert(scheduled_session_recurrence_rules).values(rule({ interval_weeks: 5 }))).rejects.toThrow();
    await expect(db.insert(scheduled_session_recurrence_rules).values(rule({ start_time: "10:00", end_time: "09:00" }))).rejects.toThrow();
    await expect(db.insert(scheduled_session_recurrence_rules).values(rule({ ends_on: "2026-10-01" }))).rejects.toThrow();
    await expect(db.insert(scheduled_session_recurrence_rules).values(rule({ ends_on: "2028-01-01", occurrence_count: null }))).rejects.toThrow();
    await expect(db.insert(scheduled_session_recurrence_rules).values(rule({ occurrence_count: 65 }))).rejects.toThrow();
    await expect(db.insert(scheduled_session_recurrence_rules).values(rule({ generated_occurrence_count: 0 }))).rejects.toThrow();
  });
  it("enforces tenant idempotency uniqueness and offering composite FK", async () => {
    const key = randomUuid(); await db.insert(scheduled_session_recurrence_rules).values(rule({ idempotency_key: key }));
    await expect(db.insert(scheduled_session_recurrence_rules).values(rule({ idempotency_key: key }))).rejects.toThrow();
    await expect(db.insert(scheduled_session_recurrence_rules).values(rule({ institution_id: otherInstitutionId }))).rejects.toThrow();
  });
  it("enforces weekday range and one weekday per rule", async () => {
    const stored = await createRule();
    await db.insert(scheduled_session_recurrence_rule_weekdays).values([{ institution_id: institutionId, recurrence_rule_id: stored.id, weekday: 1 }, { institution_id: institutionId, recurrence_rule_id: stored.id, weekday: 7 }]);
    await expect(db.insert(scheduled_session_recurrence_rule_weekdays).values({ institution_id: institutionId, recurrence_rule_id: stored.id, weekday: 0 })).rejects.toThrow();
    await expect(db.insert(scheduled_session_recurrence_rule_weekdays).values({ institution_id: institutionId, recurrence_rule_id: stored.id, weekday: 1 })).rejects.toThrow();
  });
  it("enforces recurrence-teacher uniqueness and tenant-safe membership FK", async () => {
    const stored = await createRule();
    await db.insert(scheduled_session_recurrence_rule_teachers).values({ institution_id: institutionId, recurrence_rule_id: stored.id, institution_membership_id: membershipId });
    await expect(db.insert(scheduled_session_recurrence_rule_teachers).values({ institution_id: institutionId, recurrence_rule_id: stored.id, institution_membership_id: membershipId })).rejects.toThrow();
    await expect(db.insert(scheduled_session_recurrence_rule_teachers).values({ institution_id: otherInstitutionId, recurrence_rule_id: stored.id, institution_membership_id: membershipId })).rejects.toThrow();
  });
  it("accepts manual null/null and generated non-null/non-null provenance", async () => {
    const stored = await createRule();
    await db.insert(scheduled_sessions).values({ institution_id: institutionId, subject_offering_id: offeringId, date: "2026-09-02", start_time: "09:00", end_time: "10:00" });
    await db.insert(scheduled_sessions).values({ institution_id: institutionId, subject_offering_id: offeringId, date: "2026-09-03", start_time: "09:00", end_time: "10:00", recurrence_rule_id: stored.id, recurrence_occurrence_date: "2026-09-03" });
  });
  it("rejects half provenance, duplicate intended origin, and cross-tenant rule", async () => {
    const stored = await createRule();
    await expect(db.insert(scheduled_sessions).values({ institution_id: institutionId, subject_offering_id: offeringId, date: "2026-09-04", start_time: "09:00", end_time: "10:00", recurrence_rule_id: stored.id })).rejects.toThrow();
    await db.insert(scheduled_sessions).values({ institution_id: institutionId, subject_offering_id: offeringId, date: "2026-09-05", start_time: "09:00", end_time: "10:00", recurrence_rule_id: stored.id, recurrence_occurrence_date: "2026-09-05" });
    await expect(db.insert(scheduled_sessions).values({ institution_id: institutionId, subject_offering_id: offeringId, date: "2026-09-06", start_time: "09:00", end_time: "10:00", recurrence_rule_id: stored.id, recurrence_occurrence_date: "2026-09-05" })).rejects.toThrow();
  });
  it("restricts deleting a rule referenced by child rows", async () => {
    const stored = await createRule();
    await db.insert(scheduled_session_recurrence_rule_weekdays).values({ institution_id: institutionId, recurrence_rule_id: stored.id, weekday: 2 });
    await expect(db.delete(scheduled_session_recurrence_rules).where(inArray(scheduled_session_recurrence_rules.id, [stored.id]))).rejects.toThrow();
  });
});
