import { describe, expect, it, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { studentHandlers } from "./assessment-management.service.student.js";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("../../lib/db/database.js", () => ({ getDb }));

describe("student assessment lookup parameters", () => {
  it("binds scalar IDs for all five related lookups and retains institution scope", async () => {
    const institutionId = "11111111-1111-4111-8111-111111111111";
    const date = new Date("2026-01-01T00:00:00Z");
    const rows: unknown[][] = [
      [{
        id: "assessment-a", subject_offering_id: "offering-a", title: "Quiz", status: "published",
        opens_at: null, due_at: null, closes_at: null, time_limit_minutes: null, max_attempts: 3,
        created_at: date, updated_at: date, attempts_used: 1, has_in_progress_attempt: true,
      }],
      [{ id: "offering-a", subject_id: "subject-a", academic_cohort_id: "cohort-a", academic_term_id: "term-a" }],
      [{ id: "subject-a", name: "Math", code: "MATH" }],
      [{ id: "cohort-a", name: "Year 1" }],
      [{ id: "term-a", name: "Term 1", academic_year_id: "year-a" }],
      [{ id: "year-a", name: "2026" }],
    ];
    const conditions: SQL[] = [];
    const select = vi.fn(() => {
      const result = Promise.resolve(rows.shift() ?? []);
      const query = {
        from: () => query,
        where: (condition: SQL) => { conditions.push(condition); return query; },
        orderBy: () => query,
        limit: () => query,
        offset: () => query,
        then: result.then.bind(result),
      };
      return query;
    });
    getDb.mockReturnValue({ select });
    const result = await studentHandlers.listStudentAssessments(
      institutionId, "membership-a", { limit: 20, offset: 0 },
    );
    expect(result.assessments).toHaveLength(1);
    expect(result.assessments[0]).toMatchObject({
      attemptsUsed: 1,
      attemptsRemaining: 2,
      hasInProgressAttempt: true,
      canStart: false,
    });
    expect(select).toHaveBeenCalledTimes(6);
    const dialect = new PgDialect();
    const baseFilter = dialect.sqlToQuery(conditions[0]!);
    expect(baseFilter.sql).toContain("EXISTS");
    expect(baseFilter.sql).toContain("offering_enrollments");
    expect(baseFilter.params).toContain("membership-a");
    const lookups = conditions.slice(1).map(condition => dialect.sqlToQuery(condition));
    expect(lookups.map(query => query.params)).toEqual([
      [institutionId, "offering-a"],
      [institutionId, "subject-a"],
      [institutionId, "cohort-a"],
      [institutionId, "term-a"],
      [institutionId, "year-a"],
    ]);
    for (const query of lookups) {
      expect(query.sql).toContain(" in (");
      expect(query.sql).toContain('"institution_id" = $1');
      expect(query.sql).not.toContain("ANY");
      expect(query.params.some(Array.isArray)).toBe(false);
    }
  });
});
