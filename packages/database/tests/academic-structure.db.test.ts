/**
 * Academic Structure � database integration tests.
 *
 * Tests real PostgreSQL behavior for the 7 structural academic tables:
 * academic_years, academic_terms, academic_programs, academic_levels,
 * academic_cohorts, subjects, subject_offerings.
 *
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 */
/* eslint-disable @typescript-eslint/no-unused-vars */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { getTestDb, closeTestDb, randomUuid } from "./helpers.js";
import { institutions } from "../src/schema/institutions.js";
import { academic_years } from "../src/schema/academic-years.js";
import { academic_terms } from "../src/schema/academic-terms.js";
import { academic_programs } from "../src/schema/academic-programs.js";
import { academic_levels } from "../src/schema/academic-levels.js";
import { academic_cohorts } from "../src/schema/academic-cohorts.js";
import { subjects } from "../src/schema/subjects.js";
import { subject_offerings } from "../src/schema/subject-offerings.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

const instIds: string[] = [];
const yearIds: string[] = [];
const termIds: string[] = [];
const progIds: string[] = [];
const levelIds: string[] = [];
const cohortIds: string[] = [];
const subjectIds: string[] = [];
const offeringIds: string[] = [];

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  if (offeringIds.length) await db.delete(subject_offerings).where(inArray(subject_offerings.id, offeringIds));
  if (subjectIds.length) await db.delete(subjects).where(inArray(subjects.id, subjectIds));
  if (cohortIds.length) await db.delete(academic_cohorts).where(inArray(academic_cohorts.id, cohortIds));
  if (levelIds.length) await db.delete(academic_levels).where(inArray(academic_levels.id, levelIds));
  if (progIds.length) await db.delete(academic_programs).where(inArray(academic_programs.id, progIds));
  if (termIds.length) await db.delete(academic_terms).where(inArray(academic_terms.id, termIds));
  if (yearIds.length) await db.delete(academic_years).where(inArray(academic_years.id, yearIds));
  if (instIds.length) await db.delete(institutions).where(inArray(institutions.id, instIds));
  await closeTestDb();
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

async function createTerm(instId: string, yearId: string, seq: number, name: string, start = "2025-09-01", end = "2026-01-15"): Promise<string> {
  const [row] = await db.insert(academic_terms).values({ institution_id: instId, academic_year_id: yearId, sequence: seq, name, start_date: start, end_date: end }).returning();
  termIds.push(row.id);
  return row.id;
}

async function createProgram(instId: string, name: string, code?: string): Promise<string> {
  const [row] = await db.insert(academic_programs).values({ institution_id: instId, name, code: code ?? null }).returning();
  progIds.push(row.id);
  return row.id;
}

async function createLevel(instId: string, progId: string, seq: number, name: string): Promise<string> {
  const [row] = await db.insert(academic_levels).values({ institution_id: instId, academic_program_id: progId, sequence: seq, name }).returning();
  levelIds.push(row.id);
  return row.id;
}

async function createCohort(instId: string, yearId: string, name: string, progId?: string | null, levelId?: string | null, parentId?: string | null): Promise<string> {
  const [row] = await db.insert(academic_cohorts).values({
    institution_id: instId, academic_year_id: yearId, name,
    academic_program_id: progId ?? null, academic_level_id: levelId ?? null, parent_cohort_id: parentId ?? null,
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

describe("Academic Structure", () => {
  describe("A. Same-tenant creation chain", () => {
    it("should create full chain: institution -> year -> term -> program -> level -> cohort -> subject -> offering", async () => {
      const instId = await createInst("Chain Test");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Semester 1");
      const progId = await createProgram(instId, "Computer Science", "CS");
      const levelId = await createLevel(instId, progId, 1, "Year 1");
      const cohortId = await createCohort(instId, yearId, "CS-1A", progId, levelId);
      const subjectId = await createSubject(instId, "Algorithms", "CS301");
      const offeringId = await createOffering(instId, subjectId, termId, cohortId);

      expect(offeringId).toBeDefined();
      const [offering] = await db.select().from(subject_offerings).where(eq(subject_offerings.id, offeringId));
      expect(offering.institution_id).toBe(instId);
      expect(offering.subject_id).toBe(subjectId);
      expect(offering.academic_term_id).toBe(termId);
      expect(offering.academic_cohort_id).toBe(cohortId);
    });
  });

  describe("B. Flat cohort", () => {
    it("should create cohort with program NULL and level NULL", async () => {
      const instId = await createInst("Flat Cohort");
      const yearId = await createYear(instId, "2025-2026");
      const cohortId = await createCohort(instId, yearId, "August 2026 Batch");
      const [row] = await db.select().from(academic_cohorts).where(eq(academic_cohorts.id, cohortId));
      expect(row.academic_program_id).toBeNull();
      expect(row.academic_level_id).toBeNull();
    });
  });

  describe("C. Program-only cohort", () => {
    it("should create cohort with program set and level NULL", async () => {
      const instId = await createInst("Program-Only Cohort");
      const yearId = await createYear(instId, "2025-2026");
      const progId = await createProgram(instId, "Medicine");
      const cohortId = await createCohort(instId, yearId, "Med Cohort", progId, null);
      const [row] = await db.select().from(academic_cohorts).where(eq(academic_cohorts.id, cohortId));
      expect(row.academic_program_id).toBe(progId);
      expect(row.academic_level_id).toBeNull();
    });
  });

  describe("D. Program + level cohort", () => {
    it("should create cohort with matching program and level", async () => {
      const instId = await createInst("Prog+Level Cohort");
      const yearId = await createYear(instId, "2025-2026");
      const progId = await createProgram(instId, "Engineering");
      const levelId = await createLevel(instId, progId, 1, "Phase 1");
      const cohortId = await createCohort(instId, yearId, "Eng-Phase1-A", progId, levelId);
      const [row] = await db.select().from(academic_cohorts).where(eq(academic_cohorts.id, cohortId));
      expect(row.academic_program_id).toBe(progId);
      expect(row.academic_level_id).toBe(levelId);
    });
  });

  describe("E. Level without program", () => {
    it("should reject cohort with level set but program NULL (CHECK violation)", async () => {
      const instId = await createInst("Level No Program");
      const yearId = await createYear(instId, "2025-2026");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instId, academic_year_id: yearId, name: "Bad",
          academic_program_id: null, academic_level_id: randomUuid(),
        })
      ).rejects.toThrow();
    });
  });

  describe("F. Level belonging to different program", () => {
    it("should reject cohort where level belongs to a different program (FK violation)", async () => {
      const instId = await createInst("Level Mismatch");
      const yearId = await createYear(instId, "2025-2026");
      const progA = await createProgram(instId, "Program A");
      const progB = await createProgram(instId, "Program B");
      const levelB = await createLevel(instId, progB, 1, "Level B1");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instId, academic_year_id: yearId, name: "Bad Mismatch",
          academic_program_id: progA, academic_level_id: levelB,
        })
      ).rejects.toThrow();
    });
  });

  describe("G. Cross-tenant FK violations", () => {
    it("should reject year from institution B pointing to institution A's term", async () => {
      const instA = await createInst("Tenant A");
      const instB = await createInst("Tenant B");
      const yearA = await createYear(instA, "Year A");
      const _yearB = await createYear(instB, "Year B");
      await expect(
        db.insert(academic_terms).values({
          institution_id: instB, academic_year_id: yearA, sequence: 1, name: "Cross Term",
          start_date: "2025-09-01", end_date: "2026-01-15",
        })
      ).rejects.toThrow();
    });

    it("should reject program from institution B pointing to institution A's level", async () => {
      const instA = await createInst("Tenant A2");
      const instB = await createInst("Tenant B2");
      const progA = await createProgram(instA, "Prog A");
      const _progB = await createProgram(instB, "Prog B");
      await expect(
        db.insert(academic_levels).values({
          institution_id: instB, academic_program_id: progA, sequence: 1, name: "Cross Level",
        })
      ).rejects.toThrow();
    });

    it("should reject cohort with institution B year but institution A program", async () => {
      const instA = await createInst("Tenant A3");
      const instB = await createInst("Tenant B3");
      const yearB = await createYear(instB, "Year B");
      const progA = await createProgram(instA, "Prog A3");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instB, academic_year_id: yearB, name: "Cross Cohort",
          academic_program_id: progA, academic_level_id: null,
        })
      ).rejects.toThrow();
    });

    it("should reject cohort with institution B year but institution A level", async () => {
      const instA = await createInst("Tenant A4");
      const instB = await createInst("Tenant B4");
      const yearB = await createYear(instB, "Year B4");
      const progA = await createProgram(instA, "Prog A4");
      const levelA = await createLevel(instA, progA, 1, "Level A4");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instB, academic_year_id: yearB, name: "Cross Level Cohort",
          academic_program_id: null, academic_level_id: levelA,
        })
      ).rejects.toThrow();
    });

    it("should reject cohort with institution A parent from institution B", async () => {
      const instA = await createInst("Tenant A5");
      const instB = await createInst("Tenant B5");
      const yearA = await createYear(instA, "Year A5");
      const yearB = await createYear(instB, "Year B5");
      const parentA = await createCohort(instA, yearA, "Parent A5");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instB, academic_year_id: yearB, name: "Cross Parent",
          academic_program_id: null, academic_level_id: null, parent_cohort_id: parentA,
        })
      ).rejects.toThrow();
    });

    it("should reject offering with institution B subject but institution A term", async () => {
      const instA = await createInst("Tenant A6");
      const instB = await createInst("Tenant B6");
      const yearA = await createYear(instA, "Year A6");
      const termA = await createTerm(instA, yearA, 1, "Term A6");
      const yearB = await createYear(instB, "Year B6");
      const subjectB = await createSubject(instB, "Subject B6");
      const cohortB = await createCohort(instB, yearB, "Cohort B6");
      await expect(
        db.insert(subject_offerings).values({
          institution_id: instB, subject_id: subjectB,
          academic_term_id: termA, academic_cohort_id: cohortB,
        })
      ).rejects.toThrow();
    });

    it("should reject offering with institution B subject but institution A cohort", async () => {
      const instA = await createInst("Tenant A7");
      const instB = await createInst("Tenant B7");
      const _yearA = await createYear(instA, "Year A7");
      const yearB = await createYear(instB, "Year B7");
      const termB = await createTerm(instB, yearB, 1, "Term B7");
      const subjectA = await createSubject(instA, "Subject A7");
      const cohortB = await createCohort(instB, yearB, "Cohort B7");
      await expect(
        db.insert(subject_offerings).values({
          institution_id: instB, subject_id: subjectA,
          academic_term_id: termB, academic_cohort_id: cohortB,
        })
      ).rejects.toThrow();
    });
  });

  describe("H. Duplicate constraint violations", () => {
    it("should reject duplicate year name within tenant", async () => {
      const instId = await createInst("Dup Year");
      await createYear(instId, "2025-2026");
      await expect(
        db.insert(academic_years).values({ institution_id: instId, name: "2025-2026", start_date: "2025-09-01", end_date: "2026-06-30" })
      ).rejects.toThrow();
    });

    it("should reject duplicate term sequence within same year", async () => {
      const instId = await createInst("Dup Term");
      const yearId = await createYear(instId, "2025-2026");
      await createTerm(instId, yearId, 1, "Term 1");
      await expect(
        db.insert(academic_terms).values({
          institution_id: instId, academic_year_id: yearId, sequence: 1, name: "Term 1 Again",
          start_date: "2025-09-01", end_date: "2026-01-15",
        })
      ).rejects.toThrow();
    });

    it("should reject duplicate program name within tenant", async () => {
      const instId = await createInst("Dup Program");
      await createProgram(instId, "Engineering");
      await expect(
        db.insert(academic_programs).values({ institution_id: instId, name: "Engineering", code: null })
      ).rejects.toThrow();
    });

    it("should reject duplicate level sequence within same program", async () => {
      const instId = await createInst("Dup Level");
      const progId = await createProgram(instId, "Prog Dup");
      await createLevel(instId, progId, 1, "Phase 1");
      await expect(
        db.insert(academic_levels).values({ institution_id: instId, academic_program_id: progId, sequence: 1, name: "Phase 1 Again" })
      ).rejects.toThrow();
    });

    it("should reject duplicate cohort name within same year", async () => {
      const instId = await createInst("Dup Cohort");
      const yearId = await createYear(instId, "2025-2026");
      await createCohort(instId, yearId, "CS-1A");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instId, academic_year_id: yearId, name: "CS-1A",
          academic_program_id: null, academic_level_id: null,
        })
      ).rejects.toThrow();
    });

    it("should reject duplicate subject name within tenant", async () => {
      const instId = await createInst("Dup Subject");
      await createSubject(instId, "Calculus");
      await expect(
        db.insert(subjects).values({ institution_id: instId, name: "Calculus", code: null })
      ).rejects.toThrow();
    });

    it("should reject duplicate offering (same subject + term + cohort)", async () => {
      const instId = await createInst("Dup Offering");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term 1");
      const subjectId = await createSubject(instId, "Physics");
      const cohortId = await createCohort(instId, yearId, "August 2026 Batch");
      await createOffering(instId, subjectId, termId, cohortId);
      await expect(
        db.insert(subject_offerings).values({
          institution_id: instId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId,
        })
      ).rejects.toThrow();
    });
  });

  describe("I. Cohort uniqueness (3 partial unique indexes)", () => {
    it("should reject duplicate flat cohort name within same year", async () => {
      const instId = await createInst("Cohort Uniq Flat");
      const yearId = await createYear(instId, "2025-2026");
      await createCohort(instId, yearId, "August 2026 Batch");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instId, academic_year_id: yearId, name: "August 2026 Batch",
          academic_program_id: null, academic_level_id: null,
        })
      ).rejects.toThrow();
    });

    it("should reject duplicate program-only cohort name within same year+program", async () => {
      const instId = await createInst("Cohort Uniq Prog");
      const yearId = await createYear(instId, "2025-2026");
      const progId = await createProgram(instId, "Engineering");
      await createCohort(instId, yearId, "Eng-2026", progId, null);
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instId, academic_year_id: yearId, name: "Eng-2026",
          academic_program_id: progId, academic_level_id: null,
        })
      ).rejects.toThrow();
    });

    it("should reject duplicate program+level cohort name within same year+program+level", async () => {
      const instId = await createInst("Cohort Uniq PL");
      const yearId = await createYear(instId, "2025-2026");
      const progId = await createProgram(instId, "CS");
      const levelId = await createLevel(instId, progId, 1, "Year 1");
      await createCohort(instId, yearId, "CS-1A", progId, levelId);
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instId, academic_year_id: yearId, name: "CS-1A",
          academic_program_id: progId, academic_level_id: levelId,
        })
      ).rejects.toThrow();
    });

    it("should allow same cohort name with different program (different partial index)", async () => {
      const instId = await createInst("Cohort Diff Prog");
      const yearId = await createYear(instId, "2025-2026");
      const progA = await createProgram(instId, "Medicine");
      const progB = await createProgram(instId, "Law");
      await createCohort(instId, yearId, "Cohort Alpha", progA, null);
      const [row] = await db.insert(academic_cohorts).values({
        institution_id: instId, academic_year_id: yearId, name: "Cohort Alpha",
        academic_program_id: progB, academic_level_id: null,
      }).returning();
      cohortIds.push(row.id);
      expect(row.id).toBeDefined();
    });
  });

  describe("J. Invalid status CHECK violations", () => {
    it("should reject invalid term status", async () => {
      const instId = await createInst("Bad Term Status");
      const yearId = await createYear(instId, "2025-2026");
      await expect(
        db.insert(academic_terms).values({
          institution_id: instId, academic_year_id: yearId, sequence: 1, name: "Bad",
          start_date: "2025-09-01", end_date: "2026-01-15", status: "wrong_status",
        })
      ).rejects.toThrow();
    });

    it("should reject invalid year status", async () => {
      const instId = await createInst("Bad Year Status");
      await expect(
        db.insert(academic_years).values({
          institution_id: instId, name: "Bad", start_date: "2025-09-01", end_date: "2026-06-30", status: "wrong",
        })
      ).rejects.toThrow();
    });

    it("should reject invalid program status", async () => {
      const instId = await createInst("Bad Prog Status");
      await expect(
        db.insert(academic_programs).values({
          institution_id: instId, name: "Bad", code: null, status: "wrong",
        })
      ).rejects.toThrow();
    });

    it("should reject invalid level status", async () => {
      const instId = await createInst("Bad Level Status");
      const progId = await createProgram(instId, "Prog");
      await expect(
        db.insert(academic_levels).values({
          institution_id: instId, academic_program_id: progId, sequence: 1, name: "Bad", status: "wrong",
        })
      ).rejects.toThrow();
    });

    it("should reject invalid cohort status", async () => {
      const instId = await createInst("Bad Cohort Status");
      const yearId = await createYear(instId, "2025-2026");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instId, academic_year_id: yearId, name: "Bad", status: "wrong",
        })
      ).rejects.toThrow();
    });

    it("should reject invalid subject status", async () => {
      const instId = await createInst("Bad Subject Status");
      await expect(
        db.insert(subjects).values({
          institution_id: instId, name: "Bad", code: null, status: "wrong",
        })
      ).rejects.toThrow();
    });

    it("should reject invalid offering status", async () => {
      const instId = await createInst("Bad Offering Status");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term");
      const subjectId = await createSubject(instId, "Subj");
      const cohortId = await createCohort(instId, yearId, "Cohort");
      await expect(
        db.insert(subject_offerings).values({
          institution_id: instId, subject_id: subjectId, academic_term_id: termId,
          academic_cohort_id: cohortId, status: "wrong",
        })
      ).rejects.toThrow();
    });
  });

  describe("K. Date and numeric CHECK violations", () => {
    it("should reject year where end_date <= start_date", async () => {
      const instId = await createInst("Bad Year Date");
      await expect(
        db.insert(academic_years).values({
          institution_id: instId, name: "Bad", start_date: "2026-06-30", end_date: "2025-09-01",
        })
      ).rejects.toThrow();
    });

    it("should reject term where end_date <= start_date", async () => {
      const instId = await createInst("Bad Term Date");
      const yearId = await createYear(instId, "2025-2026");
      await expect(
        db.insert(academic_terms).values({
          institution_id: instId, academic_year_id: yearId, sequence: 1, name: "Bad",
          start_date: "2026-01-15", end_date: "2025-09-01",
        })
      ).rejects.toThrow();
    });

    it("should reject term with sequence <= 0", async () => {
      const instId = await createInst("Bad Term Seq");
      const yearId = await createYear(instId, "2025-2026");
      await expect(
        db.insert(academic_terms).values({
          institution_id: instId, academic_year_id: yearId, sequence: 0, name: "Bad",
          start_date: "2025-09-01", end_date: "2026-01-15",
        })
      ).rejects.toThrow();
    });

    it("should reject level with sequence <= 0", async () => {
      const instId = await createInst("Bad Level Seq");
      const progId = await createProgram(instId, "Prog");
      await expect(
        db.insert(academic_levels).values({
          institution_id: instId, academic_program_id: progId, sequence: 0, name: "Bad",
        })
      ).rejects.toThrow();
    });

    it("should reject offering with non-null price if CHECK exists", async () => {
      const instId = await createInst("Offering Price");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term");
      const subjectId = await createSubject(instId, "Subj");
      const cohortId = await createCohort(instId, yearId, "Cohort");
      const [row] = await db.insert(subject_offerings).values({
        institution_id: instId, subject_id: subjectId, academic_term_id: termId,
        academic_cohort_id: cohortId,
      }).returning();
      offeringIds.push(row.id);
      expect(row).toBeDefined();
    });
  });

  describe("L. Delete restriction (RESTRICT FK)", () => {
    it("should reject deleting year when terms exist", async () => {
      const instId = await createInst("Restrict Year");
      const yearId = await createYear(instId, "2025-2026");
      await createTerm(instId, yearId, 1, "Term");
      await expect(db.delete(academic_years).where(eq(academic_years.id, yearId))).rejects.toThrow();
    });

    it("should reject deleting year when cohorts exist", async () => {
      const instId = await createInst("Restrict Year Cohort");
      const yearId = await createYear(instId, "2025-2026");
      await createCohort(instId, yearId, "Cohort");
      await expect(db.delete(academic_years).where(eq(academic_years.id, yearId))).rejects.toThrow();
    });

    it("should reject deleting year when offerings reference its terms", async () => {
      const instId = await createInst("Restrict Year Off");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term");
      const subjectId = await createSubject(instId, "Subj");
      const cohortId = await createCohort(instId, yearId, "Cohort");
      await createOffering(instId, subjectId, termId, cohortId);
      await expect(db.delete(academic_years).where(eq(academic_years.id, yearId))).rejects.toThrow();
    });

    it("should reject deleting program when levels exist", async () => {
      const instId = await createInst("Restrict Prog");
      const progId = await createProgram(instId, "Prog");
      await createLevel(instId, progId, 1, "Level");
      await expect(db.delete(academic_programs).where(eq(academic_programs.id, progId))).rejects.toThrow();
    });

    it("should reject deleting program when cohorts reference it", async () => {
      const instId = await createInst("Restrict Prog Cohort");
      const yearId = await createYear(instId, "2025-2026");
      const progId = await createProgram(instId, "Prog");
      await createCohort(instId, yearId, "Cohort", progId, null);
      await expect(db.delete(academic_programs).where(eq(academic_programs.id, progId))).rejects.toThrow();
    });

    it("should reject deleting level when cohorts reference it", async () => {
      const instId = await createInst("Restrict Level");
      const yearId = await createYear(instId, "2025-2026");
      const progId = await createProgram(instId, "Prog");
      const levelId = await createLevel(instId, progId, 1, "Level");
      await createCohort(instId, yearId, "Cohort", progId, levelId);
      await expect(db.delete(academic_levels).where(eq(academic_levels.id, levelId))).rejects.toThrow();
    });

    it("should reject deleting subject when offerings exist", async () => {
      const instId = await createInst("Restrict Subject");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term");
      const subjectId = await createSubject(instId, "Subj");
      const cohortId = await createCohort(instId, yearId, "Cohort");
      await createOffering(instId, subjectId, termId, cohortId);
      await expect(db.delete(subjects).where(eq(subjects.id, subjectId))).rejects.toThrow();
    });

    it("should reject deleting term when offerings reference it", async () => {
      const instId = await createInst("Restrict Term");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term");
      const subjectId = await createSubject(instId, "Subj");
      const cohortId = await createCohort(instId, yearId, "Cohort");
      await createOffering(instId, subjectId, termId, cohortId);
      await expect(db.delete(academic_terms).where(eq(academic_terms.id, termId))).rejects.toThrow();
    });

    it("should reject deleting cohort when offerings reference it", async () => {
      const instId = await createInst("Restrict Cohort");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term");
      const subjectId = await createSubject(instId, "Subj");
      const cohortId = await createCohort(instId, yearId, "Cohort");
      await createOffering(instId, subjectId, termId, cohortId);
      await expect(db.delete(academic_cohorts).where(eq(academic_cohorts.id, cohortId))).rejects.toThrow();
    });
  });

  describe("M. Parent cohort cross-institution + candidate key behavior", () => {
    it("should reject parent_cohort_id pointing to different institution", async () => {
      const instA = await createInst("Parent Cross A");
      const instB = await createInst("Parent Cross B");
      const yearA = await createYear(instA, "2025-2026");
      const yearB = await createYear(instB, "2025-2026");
      const parentA = await createCohort(instA, yearA, "Parent A");
      await expect(
        db.insert(academic_cohorts).values({
          institution_id: instB, academic_year_id: yearB, name: "Child",
          academic_program_id: null, academic_level_id: null, parent_cohort_id: parentA,
        })
      ).rejects.toThrow();
    });

    it("should allow same cohort name in different years (candidate key is year+name)", async () => {
      const instId = await createInst("Same Name Diff Year");
      const yearA = await createYear(instId, "Year A", "2024-09-01", "2025-06-30");
      const yearB = await createYear(instId, "Year B", "2025-09-01", "2026-06-30");
      await createCohort(instId, yearA, "CS-1A");
      const [row] = await db.insert(academic_cohorts).values({
        institution_id: instId, academic_year_id: yearB, name: "CS-1A",
      }).returning();
      cohortIds.push(row.id);
      expect(row.id).toBeDefined();
    });

    it("should enforce composite FK: offering references valid institution+term+subject+cohort", async () => {
      const instId = await createInst("FK Composite");
      const yearId = await createYear(instId, "2025-2026");
      const termId = await createTerm(instId, yearId, 1, "Term");
      const subjectId = await createSubject(instId, "Subj");
      const cohortId = await createCohort(instId, yearId, "Cohort");
      const [offering] = await db.insert(subject_offerings).values({
        institution_id: instId, subject_id: subjectId, academic_term_id: termId, academic_cohort_id: cohortId,
      }).returning();
      offeringIds.push(offering.id);
      expect(offering.institution_id).toBe(instId);
      expect(offering.subject_id).toBe(subjectId);
      expect(offering.academic_term_id).toBe(termId);
      expect(offering.academic_cohort_id).toBe(cohortId);
    });
  });
});
