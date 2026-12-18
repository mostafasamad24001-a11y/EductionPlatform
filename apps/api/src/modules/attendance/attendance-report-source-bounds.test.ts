import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  AttendanceSourceLimitExceededError,
  buildOfferingAttendanceSummary,
  buildOwnOfferingAttendanceSummary,
} from "./attendance-intelligence.read-model.js";
import { computeStudentRiskMetricsInScope } from "./attendance-risk.service.js";

const INSTITUTION_ID = "11111111-1111-4111-8111-111111111111";
const OFFERING_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_ID = "33333333-3333-4333-8333-333333333333";
const YEAR_ID = "44444444-4444-4444-8444-444444444444";
const RANGE = { from: "2026-09-01", to: "2026-09-30" };
const SOURCE_LIMIT = 2;

function mockDb(responses: unknown[][]) {
  const execute = vi.fn(async (_query: unknown): Promise<unknown[]> => responses.shift() ?? []);
  return { db: { execute } as unknown as DbExecutor, execute };
}

function compiledQuery(query: unknown) {
  return new PgDialect().sqlToQuery(
    query as Parameters<PgDialect["sqlToQuery"]>[0],
  );
}

function expectBoundedQuery(query: unknown) {
  const compiled = compiledQuery(query);
  expect(compiled.sql).toMatch(/\bLIMIT\s+\$\d+/i);
  expect(compiled.params).toContain(SOURCE_LIMIT + 1);
}

describe("attendance report source bounds", () => {
  it("bounds staff summary source rows and rejects instead of summarizing a partial set", async () => {
    const { db, execute } = mockDb([
      [{ countableSessions: 1 }],
      [{ studentMembershipId: STUDENT_ID, countableSessions: 1 }],
      Array.from({ length: SOURCE_LIMIT + 1 }, () => ({
        studentMembershipId: STUDENT_ID,
        status: "present",
      })),
    ]);

    await expect(
      buildOfferingAttendanceSummary(
        db,
        INSTITUTION_ID,
        OFFERING_ID,
        RANGE,
        "custom_range",
        false,
        [{ studentMembershipId: STUDENT_ID, displayName: "Student" }],
        SOURCE_LIMIT,
      ),
    ).rejects.toBeInstanceOf(AttendanceSourceLimitExceededError);

    expectBoundedQuery(execute.mock.calls[2]?.[0]);
  });

  it("bounds the self-only summary source rows", async () => {
    const { db, execute } = mockDb([
      [{ countableSessions: 1 }],
      Array.from({ length: SOURCE_LIMIT + 1 }, () => ({ status: "present" })),
    ]);

    await expect(
      buildOwnOfferingAttendanceSummary(
        db,
        INSTITUTION_ID,
        OFFERING_ID,
        STUDENT_ID,
        RANGE,
        SOURCE_LIMIT,
      ),
    ).rejects.toBeInstanceOf(AttendanceSourceLimitExceededError);

    expectBoundedQuery(execute.mock.calls[1]?.[0]);
  });

  it("bounds risk-metric source rows without returning a partial risk evaluation", async () => {
    const { db, execute } = mockDb([
      [{ countableSessions: 1 }],
      Array.from({ length: SOURCE_LIMIT + 1 }, () => ({ status: "present" })),
    ]);

    await expect(
      computeStudentRiskMetricsInScope(
        db,
        INSTITUTION_ID,
        STUDENT_ID,
        { academicYearId: YEAR_ID, ...RANGE },
        SOURCE_LIMIT,
      ),
    ).rejects.toBeInstanceOf(AttendanceSourceLimitExceededError);

    expectBoundedQuery(execute.mock.calls[1]?.[0]);
  });
});
