import { describe, it, expect } from "vitest";
import { mapPgError } from "./map-pg-error.js";
import {
  ConflictError,
  BadRequestError,
  ScheduledSessionDuplicateError,
  InstitutionSlugConflictError,
  PlatformAdminAlreadyActiveError,
} from "./app-errors.js";

/**
 * mapPgError — duplicate (23505) constraint_name correction.
 *
 * Postgres.js 3.4.x exposes the constraint name on `constraint_name` (not
 * `constraint`). Known indexes map to their domain-specific errors
 * (scheduled-session duplicates, institution slug conflicts, platform
 * administrator duplicates); every other 23505 stays a generic ConflictError.
 */
describe("mapPgError — duplicate constraint mapping", () => {
  it("maps 23505 + scheduled_sessions_offering_date_time_unique to ScheduledSessionDuplicateError (409 / SCHEDULED_SESSION_DUPLICATE)", () => {
    const err = {
      code: "23505",
      constraint_name: "scheduled_sessions_offering_date_time_unique",
    };
    try {
      mapPgError(err);
      expect.unreachable("mapPgError should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(ScheduledSessionDuplicateError);
      const appError = e as ScheduledSessionDuplicateError;
      expect(appError.code).toBe("SCHEDULED_SESSION_DUPLICATE");
      expect(appError.statusCode).toBe(409);
      expect(appError).toBeInstanceOf(ConflictError);
    }
  });

  it("maps 23505 + scheduled_sessions_recurrence_rule_occurrence_unique to the same duplicate error", () => {
    try {
      mapPgError({ code: "23505", constraint_name: "scheduled_sessions_recurrence_rule_occurrence_unique" });
      expect.unreachable("mapPgError should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ScheduledSessionDuplicateError);
      expect((error as ScheduledSessionDuplicateError).code).toBe("SCHEDULED_SESSION_DUPLICATE");
      expect((error as ScheduledSessionDuplicateError).statusCode).toBe(409);
    }
  });

  it("keeps other 23505 unique violations as generic ConflictError (CONFLICT / 409)", () => {
    const err = {
      code: "23505",
      constraint_name: "some_other_unique_constraint",
    };
    try {
      mapPgError(err);
      expect.unreachable("mapPgError should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictError);
      expect(e).not.toBeInstanceOf(ScheduledSessionDuplicateError);
      const conflict = e as ConflictError;
      expect(conflict.code).toBe("CONFLICT");
      expect(conflict.statusCode).toBe(409);
    }
  });

  it("keeps 23505 with no constraint_name as generic ConflictError", () => {
    const err = { code: "23505" };
    try {
      mapPgError(err);
      expect.unreachable("mapPgError should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictError);
      expect(e).not.toBeInstanceOf(ScheduledSessionDuplicateError);
    }
  });

  it("rethrows unknown / non-code errors unchanged", () => {
    const sentinel = new Error("some unknown error");
    expect(() => mapPgError(sentinel)).toThrowError(sentinel);

    const noCode: unknown = { message: "no code" };
    let thrown: unknown;
    try {
      mapPgError(noCode);
      expect.unreachable("mapPgError should have thrown");
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBe(noCode);
  });

  it("does not misclassify other Postgres codes", () => {
    const fk = { code: "23503" };
    expect(() => mapPgError(fk)).toThrowError(ConflictError);

    const check = { code: "23514" };
    try {
      mapPgError(check);
      expect.unreachable("mapPgError should have thrown");
    } catch (e) {
      const appError = e as BadRequestError;
      expect(appError.code).toBe("CHECK_VIOLATION");
      expect(appError.statusCode).toBe(400);
    }
  });
});

/**
 * Phase 3 — Prompt 3: the institutions slug unique index maps to the
 * domain-specific INSTITUTION_SLUG_CONFLICT (409), and the platform
 * administrators active index maps to PLATFORM_ADMIN_ALREADY_ACTIVE (409).
 * Every other 23505 remains a generic CONFLICT.
 */
describe("mapPgError — platform institution and administrator constraints", () => {
  it("maps 23505 + institutions_slug_idx to InstitutionSlugConflictError (409 / INSTITUTION_SLUG_CONFLICT)", () => {
    const err = {
      code: "23505",
      constraint_name: "institutions_slug_idx",
    };
    try {
      mapPgError(err);
      expect.unreachable("mapPgError should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(InstitutionSlugConflictError);
      const slugError = e as InstitutionSlugConflictError;
      expect(slugError.code).toBe("INSTITUTION_SLUG_CONFLICT");
      expect(slugError.statusCode).toBe(409);
      expect(slugError).toBeInstanceOf(ConflictError);
    }
  });

  it("maps PostgreSQL errors nested under a query error cause", () => {
    const wrapped = new Error("query failed", {
      cause: {
        code: "23505",
        constraint_name: "institutions_slug_idx",
      },
    });

    expect(() => mapPgError(wrapped)).toThrowError(InstitutionSlugConflictError);
  });

  it("maps 23505 + platform_administrators_user_id_active_idx to PlatformAdminAlreadyActiveError (409 / PLATFORM_ADMIN_ALREADY_ACTIVE)", () => {
    const err = {
      code: "23505",
      constraint_name: "platform_administrators_user_id_active_idx",
    };
    try {
      mapPgError(err);
      expect.unreachable("mapPgError should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(PlatformAdminAlreadyActiveError);
      const adminError = e as PlatformAdminAlreadyActiveError;
      expect(adminError.code).toBe("PLATFORM_ADMIN_ALREADY_ACTIVE");
      expect(adminError.statusCode).toBe(409);
    }
  });

  it("keeps a slug-shaped 23505 without constraint_name as generic CONFLICT", () => {
    const err = { code: "23505" };
    try {
      mapPgError(err);
      expect.unreachable("mapPgError should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictError);
      expect(e).not.toBeInstanceOf(InstitutionSlugConflictError);
      expect((e as ConflictError).code).toBe("CONFLICT");
    }
  });
});
