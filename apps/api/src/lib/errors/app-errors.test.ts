import { describe, it, expect } from "vitest";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PlatformAdminRequiredError,
  PlatformAdminRevokedError,
  PlatformAdminSelfRevokeForbiddenError,
  PlatformAdminTargetInactiveError,
  PlatformAdminNotFoundError,
  ApplicationUserNotFoundError,
  InstitutionNotFoundError,
  PlatformAdminAlreadyActiveError,
  PlatformAdminAlreadyRevokedError,
  PlatformAdminLastActiveError,
} from "./app-errors.js";

/**
 * Platform Admin V1 — Phase 1 error contracts (PLATFORM-ADMIN-PLAN §16).
 *
 * app-errors.ts has no direct unit suite; its classes are covered incidentally
 * by consumer tests (require-permission, platform-admin-context, map-pg-error,
 * auth-pipeline, …). Phase 1 adds eight error classes with no routes yet, so
 * their HTTP status / code / message / type contracts are frozen here instead
 * of being asserted through a route test that does not exist until Phase 3.
 */

type ErrorCtor = new () => AppError;

type ErrorCase = readonly [
  ErrorCtor,
  statusCode: number,
  code: string,
  message: string,
  name: string,
];

const cases: readonly ErrorCase[] = [
  [
    PlatformAdminSelfRevokeForbiddenError,
    403,
    "PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN",
    "Cannot revoke your own platform administrator access",
    "PlatformAdminSelfRevokeForbiddenError",
  ],
  [
    PlatformAdminTargetInactiveError,
    403,
    "PLATFORM_ADMIN_TARGET_INACTIVE",
    "Target user account is not active",
    "PlatformAdminTargetInactiveError",
  ],
  [
    PlatformAdminNotFoundError,
    404,
    "PLATFORM_ADMIN_NOT_FOUND",
    "Platform administrator not found",
    "PlatformAdminNotFoundError",
  ],
  [
    ApplicationUserNotFoundError,
    404,
    "APPLICATION_USER_NOT_FOUND",
    "Application user not found",
    "ApplicationUserNotFoundError",
  ],
  [
    InstitutionNotFoundError,
    404,
    "INSTITUTION_NOT_FOUND",
    "Institution not found",
    "InstitutionNotFoundError",
  ],
  [
    PlatformAdminAlreadyActiveError,
    409,
    "PLATFORM_ADMIN_ALREADY_ACTIVE",
    "User is already an active platform administrator",
    "PlatformAdminAlreadyActiveError",
  ],
  [
    PlatformAdminAlreadyRevokedError,
    409,
    "PLATFORM_ADMIN_ALREADY_REVOKED",
    "Platform administrator access is already revoked",
    "PlatformAdminAlreadyRevokedError",
  ],
  [
    PlatformAdminLastActiveError,
    409,
    "PLATFORM_ADMIN_LAST_ACTIVE",
    "Cannot revoke the last active platform administrator",
    "PlatformAdminLastActiveError",
  ],
];

describe("Platform Admin V1 — Phase 1 error contracts", () => {
  it("declares exactly the eight frozen error contracts with exact status, code, message, and name", () => {
    expect(cases).toHaveLength(8);
    for (const [Ctor, statusCode, code, message, name] of cases) {
      const error = new Ctor();
      expect(error).toBeInstanceOf(AppError);
      expect(error).toBeInstanceOf(Error);
      expect(error.statusCode).toBe(statusCode);
      expect(error.code).toBe(code);
      expect(error.message).toBe(message);
      expect(error.name).toBe(name);
    }
  });

  it("routes every new error through the correct AppError hierarchy", () => {
    expect(new PlatformAdminSelfRevokeForbiddenError()).toBeInstanceOf(ForbiddenError);
    expect(new PlatformAdminTargetInactiveError()).toBeInstanceOf(ForbiddenError);
    expect(new PlatformAdminNotFoundError()).toBeInstanceOf(NotFoundError);
    expect(new ApplicationUserNotFoundError()).toBeInstanceOf(NotFoundError);
    expect(new InstitutionNotFoundError()).toBeInstanceOf(NotFoundError);
    expect(new PlatformAdminAlreadyActiveError()).toBeInstanceOf(ConflictError);
    expect(new PlatformAdminAlreadyRevokedError()).toBeInstanceOf(ConflictError);
    expect(new PlatformAdminLastActiveError()).toBeInstanceOf(ConflictError);

    expect(new PlatformAdminRequiredError()).toBeInstanceOf(ForbiddenError);
    expect(new PlatformAdminRevokedError()).toBeInstanceOf(ForbiddenError);
  });

  it("keeps the pre-existing platform administrator errors unchanged", () => {
    const required = new PlatformAdminRequiredError();
    expect(required.code).toBe("PLATFORM_ADMIN_REQUIRED");
    expect(required.statusCode).toBe(403);
    expect(required.message).toBe("Platform administrator access required");
    expect(required.name).toBe("PlatformAdminRequiredError");

    const revoked = new PlatformAdminRevokedError();
    expect(revoked.code).toBe("PLATFORM_ADMIN_REVOKED");
    expect(revoked.statusCode).toBe(403);
    expect(revoked.message).toBe("Platform administrator access has been revoked");
    expect(revoked.name).toBe("PlatformAdminRevokedError");
  });

  it("emits no duplicate error codes across the new Platform Admin errors", () => {
    const codes = cases.map(([, , code]) => code);
    expect(new Set(codes).size).toBe(codes.length);

    const names = cases.map(([, , , , name]) => name);
    expect(new Set(names).size).toBe(names.length);
  });
});
