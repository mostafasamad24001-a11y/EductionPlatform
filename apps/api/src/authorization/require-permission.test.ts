import { describe, it, expect, vi, beforeEach } from "vitest";
import { requirePermission } from "./require-permission.js";
import {
  AuthorizationContextRequiredError,
  PermissionDeniedError,
} from "../lib/errors/app-errors.js";
import { parsePermissionKey, PERMISSION_KEYS } from "@education-template/shared";
import type { FastifyRequest, FastifyReply } from "fastify";
import type { AuthorizationContext } from "./authorization-context.js";

describe("requirePermission", () => {
  let mockRequest: Partial<FastifyRequest>;
  let mockReply: Partial<FastifyReply>;

  beforeEach(() => {
    mockRequest = {};
    mockReply = {};
    vi.clearAllMocks();
  });

  it("existing permission → passes (no throw)", async () => {
    const authCtx: AuthorizationContext = {
      roles: ["student"],
      permissions: new Set([
        parsePermissionKey("content.read"),
        parsePermissionKey("users.read"),
      ]),
    };
    mockRequest.authorization = authCtx;

    const handler = requirePermission(parsePermissionKey("content.read"));

    await expect(
      handler(mockRequest as FastifyRequest, mockReply as FastifyReply),
    ).resolves.toBeUndefined();
  });

  it("missing permission → throws PermissionDeniedError", async () => {
    const authCtx: AuthorizationContext = {
      roles: ["student"],
      permissions: new Set([parsePermissionKey("content.read")]),
    };
    mockRequest.authorization = authCtx;

    const handler = requirePermission(parsePermissionKey("users.manage"));

    await expect(
      handler(mockRequest as FastifyRequest, mockReply as FastifyReply),
    ).rejects.toThrow(PermissionDeniedError);
  });

  it("no authorization context → throws AuthorizationContextRequiredError", async () => {
    const handler = requirePermission(parsePermissionKey("content.read"));

    await expect(
      handler(mockRequest as FastifyRequest, mockReply as FastifyReply),
    ).rejects.toThrow(AuthorizationContextRequiredError);
  });

  it("empty permissions set → any permission denied", async () => {
    const authCtx: AuthorizationContext = {
      roles: [],
      permissions: new Set(),
    };
    mockRequest.authorization = authCtx;

    const handler = requirePermission(parsePermissionKey("content.read"));

    await expect(
      handler(mockRequest as FastifyRequest, mockReply as FastifyReply),
    ).rejects.toThrow(PermissionDeniedError);
  });

  it("student has content.read but not users.manage", async () => {
    const studentPerms = new Set([
      parsePermissionKey("users.read"),
      parsePermissionKey("assignments.read"),
      parsePermissionKey("assignments.submit"),
      parsePermissionKey("assessments.read"),
      parsePermissionKey("assessments.take"),
      parsePermissionKey("grades.read_own"),
      parsePermissionKey("content.read"),
      parsePermissionKey("timetable.read"),
      parsePermissionKey("notifications.read"),
    ]);

    mockRequest.authorization = {
      roles: ["student"],
      permissions: studentPerms,
    };

    // Should pass
    const contentReadHandler = requirePermission(parsePermissionKey("content.read"));
    await expect(
      contentReadHandler(mockRequest as FastifyRequest, mockReply as FastifyReply),
    ).resolves.toBeUndefined();

    // Should fail
    const usersManageHandler = requirePermission(parsePermissionKey("users.manage"));
    await expect(
      usersManageHandler(mockRequest as FastifyRequest, mockReply as FastifyReply),
    ).rejects.toThrow(PermissionDeniedError);
  });

  it("unknown permission string is rejected at compile-time boundary (runtime parsePermissionKey)", async () => {
    // This proves that parsePermissionKey validates at runtime.
    // A literal "made.up.permission" would fail Zod parse.
    expect(() => parsePermissionKey("made.up.permission")).toThrow();
  });

  it("all 26 approved keys parse successfully", () => {
    for (const key of PERMISSION_KEYS) {
      const parsed = parsePermissionKey(key);
      expect(parsed).toBe(key);
    }
  });

  it("arbitrary unknown key is rejected", () => {
    expect(() => parsePermissionKey("unknown.permission")).toThrow();
    expect(() => parsePermissionKey("users.delete")).toThrow();
    expect(() => parsePermissionKey("")).toThrow();
    expect(() => parsePermissionKey("USERS.READ")).toThrow();
  });
});
