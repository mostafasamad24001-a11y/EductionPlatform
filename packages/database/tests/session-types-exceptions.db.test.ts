import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import {
  academic_cohorts, academic_terms, academic_years, institutions,
  scheduled_session_recurrence_exceptions, scheduled_session_recurrence_rules,
  scheduled_sessions, session_types, subject_offerings, subjects,
} from "../src/schema/index.js";
import { closeTestDb, getTestDb, randomUuid } from "./helpers.js";

let db: PostgresJsDatabase<typeof schema>;
const ids = { institutions: [] as string[], years: [] as string[], terms: [] as string[], cohorts: [] as string[], subjects: [] as string[], offerings: [] as string[], rules: [] as string[], types: [] as string[] };
beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  await db.delete(scheduled_session_recurrence_exceptions).where(inArray(scheduled_session_recurrence_exceptions.institution_id, ids.institutions));
  await db.delete(scheduled_sessions).where(inArray(scheduled_sessions.institution_id, ids.institutions));
  await db.delete(scheduled_session_recurrence_rules).where(inArray(scheduled_session_recurrence_rules.institution_id, ids.institutions));
  await db.delete(session_types).where(inArray(session_types.institution_id, ids.institutions));
  if (ids.offerings.length) await db.delete(subject_offerings).where(inArray(subject_offerings.id, ids.offerings));
  if (ids.subjects.length) await db.delete(subjects).where(inArray(subjects.id, ids.subjects));
  if (ids.cohorts.length) await db.delete(academic_cohorts).where(inArray(academic_cohorts.id, ids.cohorts));
  if (ids.terms.length) await db.delete(academic_terms).where(inArray(academic_terms.id, ids.terms));
  if (ids.years.length) await db.delete(academic_years).where(inArray(academic_years.id, ids.years));
  if (ids.institutions.length) await db.delete(institutions).where(inArray(institutions.id, ids.institutions));
  await closeTestDb();
});

async function context(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `${label.toLowerCase().replace(/\W+/g, "-")}-${randomUuid().slice(0, 8)}` }).returning();
  ids.institutions.push(institution.id);
  const [year] = await db.insert(academic_years).values({ institution_id: institution.id, name: "2026", start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); ids.years.push(year.id);
  const [term] = await db.insert(academic_terms).values({ institution_id: institution.id, academic_year_id: year.id, name: "Term", sequence: 1, start_date: "2026-01-01", end_date: "2026-12-31" }).returning(); ids.terms.push(term.id);
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution.id, academic_year_id: year.id, name: "Cohort" }).returning(); ids.cohorts.push(cohort.id);
  const [subject] = await db.insert(subjects).values({ institution_id: institution.id, name: "Subject" }).returning(); ids.subjects.push(subject.id);
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution.id, academic_term_id: term.id, academic_cohort_id: cohort.id, subject_id: subject.id }).returning(); ids.offerings.push(offering.id);
  return { institutionId: institution.id, offeringId: offering.id };
}

async function rule(institutionId: string, offeringId: string, sessionTypeId: string | null = null) {
  const [row] = await db.insert(scheduled_session_recurrence_rules).values({ institution_id: institutionId, subject_offering_id: offeringId, idempotency_key: randomUuid(), frequency: "weekly", interval_weeks: 1, starts_on: "2026-09-07", occurrence_count: 1, start_time: "09:00", end_time: "10:00", generated_occurrence_count: 1, session_type_id: sessionTypeId }).returning();
  ids.rules.push(row.id); return row;
}

describe("Build 3.3 session type database contract", () => {
  it("has the exact privacy-safe columns, indexes, checks, and institution FK", async () => {
    const columns = await db.execute<{ column_name: string }>(sql`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='session_types' ORDER BY ordinal_position`);
    expect(columns.map((row) => row.column_name)).toEqual(["id", "institution_id", "name", "code", "status", "created_at", "updated_at"]);
    const indexes = await db.execute<{ indexname: string }>(sql`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='session_types' ORDER BY indexname`);
    expect(indexes.map((row) => row.indexname)).toEqual(["session_types_code_ci_unique", "session_types_institution_id_unique", "session_types_list_idx", "session_types_name_ci_unique", "session_types_pkey"]);
    const constraints = await db.execute<{ name: string; type: string }>(sql`SELECT conname AS name, contype AS type FROM pg_constraint WHERE conrelid='session_types'::regclass AND contype IN ('f','p','c') ORDER BY conname`);
    expect(constraints.map((row) => [row.name, row.type])).toEqual([
      ["session_types_institution_id_institutions_id_fk", "f"],
      ["session_types_pkey", "p"],
      ["session_types_status_check", "c"],
    ]);
  });

  it("enforces active/archive status and tenant-scoped case-insensitive identity", async () => {
    const first = await context("Type first"); const second = await context("Type second");
    const [created] = await db.insert(session_types).values({ institution_id: first.institutionId, name: "Lecture", code: "LEC", status: "archived" }).returning(); ids.types.push(created.id);
    await expect(db.insert(session_types).values({ institution_id: first.institutionId, name: "lecture" })).rejects.toThrow();
    await expect(db.insert(session_types).values({ institution_id: first.institutionId, name: "Seminar", code: "lec" })).rejects.toThrow();
    const [other] = await db.insert(session_types).values({ institution_id: second.institutionId, name: "lecture", code: "lec" }).returning(); ids.types.push(other.id);
    await expect(db.execute(sql`INSERT INTO session_types (institution_id,name,status) VALUES (${first.institutionId}, 'Bad', 'inactive')`)).rejects.toThrow();
  });

  it("enforces tenant-safe nullable session and recurrence type references with RESTRICT history", async () => {
    const first = await context("Type fk first"); const second = await context("Type fk second");
    const [type] = await db.insert(session_types).values({ institution_id: first.institutionId, name: "Lab" }).returning(); ids.types.push(type.id);
    await rule(first.institutionId, first.offeringId, type.id);
    await expect(rule(second.institutionId, second.offeringId, type.id)).rejects.toThrow();
    await expect(db.delete(session_types).where(and(eq(session_types.institution_id, first.institutionId), eq(session_types.id, type.id)))).rejects.toThrow();
    await expect(rule(second.institutionId, second.offeringId, null)).resolves.toBeDefined();
  });
});

describe("Build 3.3 recurrence exception database contract", () => {
  it("stores one checked projection per intended occurrence and permits a tombstone without a session", async () => {
    const value = await context("Exception projection"); const recurrence = await rule(value.institutionId, value.offeringId);
    await db.insert(scheduled_session_recurrence_exceptions).values({ institution_id: value.institutionId, recurrence_rule_id: recurrence.id, recurrence_occurrence_date: "2026-09-07", kind: "deleted" });
    await expect(db.insert(scheduled_session_recurrence_exceptions).values({ institution_id: value.institutionId, recurrence_rule_id: recurrence.id, recurrence_occurrence_date: "2026-09-07", kind: "modified" })).rejects.toThrow();
    await expect(db.execute(sql`INSERT INTO scheduled_session_recurrence_exceptions (institution_id,recurrence_rule_id,recurrence_occurrence_date,kind) VALUES (${value.institutionId}, ${recurrence.id}, '2026-09-14', 'invalid')`)).rejects.toThrow();
  });

  it("has exact columns/indexes and no scheduled-session pointer or FK", async () => {
    const columns = await db.execute<{ column_name: string }>(sql`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='scheduled_session_recurrence_exceptions' ORDER BY ordinal_position`);
    expect(columns.map((row) => row.column_name)).toEqual(["id", "institution_id", "recurrence_rule_id", "recurrence_occurrence_date", "kind", "created_at", "updated_at"]);
    const indexes = await db.execute<{ indexname: string }>(sql`SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='scheduled_session_recurrence_exceptions' ORDER BY indexname`);
    expect(indexes.map((row) => row.indexname)).toEqual(["scheduled_session_recurrence_exceptions_pkey", "ssre_institution_id_unique", "ssre_rule_occurrence_unique"]);
    const foreignKeys = await db.execute<{ name: string }>(sql`SELECT conname AS name FROM pg_constraint WHERE conrelid='scheduled_session_recurrence_exceptions'::regclass AND contype='f' ORDER BY conname`);
    expect(foreignKeys.map((row) => row.name)).toEqual(["scheduled_session_recurrence_exceptions_institution_id_institut", "ssre_institution_recurrence_rule_fk"]);
  });
});
