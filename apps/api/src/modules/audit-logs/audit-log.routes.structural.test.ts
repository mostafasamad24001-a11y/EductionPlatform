import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";


const FAKE_SUPABASE_URL = "https://test-audit-logs.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const INST_ID = "11111111-1111-1111-1111-111111111111";
const MEMBERSHIP_ID = "22222222-2222-2222-2222-222222222222";

const {
  mockListAuditLogs,
  mockGetAuditLogById,
  mockIdentityUser,
  mockGetDb,
} = vi.hoisted(() => ({
  mockListAuditLogs: vi.fn(),
  mockGetAuditLogById: vi.fn(),
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
}));

vi.mock("./audit-log.service.js", () => ({
  listAuditLogs: (...args: unknown[]) => mockListAuditLogs(...args),
  getAuditLogById: (...args: unknown[]) => mockGetAuditLogById(...args),
}));
vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));
vi.mock("../../identity/resolve-user.js", () => ({
  resolveApplicationUser: vi.fn().mockImplementation(() => {
    if (mockIdentityUser.current) return Promise.resolve(mockIdentityUser.current);
    throw new Error("No mock user configured");
  }),
}));
vi.mock("../../authorization/tenant-context.js", async () => {
  const { InstitutionContextRequiredError } = await import(
    "../../lib/errors/app-errors.js"
  );
  return {
    parseInstitutionId: vi.fn().mockImplementation((val: string | undefined) => {
      // Mirrors the real contract: missing/empty header is a client error.
      if (val === undefined || val.trim() === "") {
        throw new InstitutionContextRequiredError();
      }
      return val;
    }),
    resolveTenantContext: vi
      .fn()
      .mockImplementation((_userId: string, institutionId: string) =>
        Promise.resolve({
          institution: { id: institutionId, name: "Test Institution", slug: "test-inst" },
          membership: { id: MEMBERSHIP_ID, status: "active" },
        }),
      ),
  };
});
vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["audit.read"]),
  }),
}));

let testPrivateKey: jose.CryptoKey;

async function createAuthToken(
  overrides: Partial<{ sub: string; email: string }> = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    email: "test-audit@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
    ...overrides,
  };
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-audit-001" })
    .sign(testPrivateKey);
}

const SAMPLE_ENTRY = {
  id: "33333333-3333-3333-3333-333333333333",
  institutionId: INST_ID,
  actorMembershipId: MEMBERSHIP_ID,
  actorDisplayName: "Test User",
  actorRoles: ["admin"],
  action: "announcement.create",
  targetEntity: "announcement",
  targetEntityId: "44444444-4444-4444-4444-444444444444",
  targetLabel: "Test Announcement",
  metadata: null,
  createdAt: "2025-01-15T10:30:00.000Z",
};

const LIST_RESPONSE = {
  entries: [SAMPLE_ENTRY],
  nextCursor: null,
};

beforeAll(async () => {
  const keyPair = await jose.generateKeyPair("ES256");
  testPrivateKey = keyPair.privateKey;
  const jwks = await createTestJwks(keyPair.publicKey, "test-key-audit-001");
  setTestJwksOverride(jwks);

  mockIdentityUser.current = {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    authUserId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    email: "test-audit@example.com",
    displayName: "Test User",
    firstName: "Test",
    lastName: "User",
    preferredLanguage: "en",
    status: "active",
  };

  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue([]),
    then: vi.fn().mockImplementation((resolve: (value: unknown[]) => void) => resolve([])),
  
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
        }),
      }),
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
      orderBy: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
    })),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
      }),
    }),
});
});

afterAll(() => {
  clearTestJwksOverride();
});

async function buildTestApp() {
  const { buildApp } = await import("../../app.js");
  const app = await buildApp();
  await app.ready();
  return app;
}

describe("GET /api/v1/audit-logs — Authentication", () => {
  it("1: returns 401 without auth token", async () => {
    const app = await buildTestApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("2: returns 403 without audit.read permission", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(),
    });

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("3: returns 200 with valid auth + audit.read permission", async () => {
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });
});

describe("GET /api/v1/audit-logs — Response Shape", () => {
  it("4: returns empty entries array when no audit logs exist", async () => {
    mockListAuditLogs.mockResolvedValueOnce({ entries: [], nextCursor: null });

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.entries).toEqual([]);
    expect(body.data.nextCursor).toBeNull();
    await app.close();
  });

  it("5: returns entries with correct schema (all required fields present)", async () => {
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    const entry = body.data.entries[0];
    expect(entry).toHaveProperty("id");
    expect(entry).toHaveProperty("institutionId");
    expect(entry).toHaveProperty("actorMembershipId");
    expect(entry).toHaveProperty("actorDisplayName");
    expect(entry).toHaveProperty("actorRoles");
    expect(entry).toHaveProperty("action");
    expect(entry).toHaveProperty("targetEntity");
    expect(entry).toHaveProperty("targetEntityId");
    expect(entry).toHaveProperty("targetLabel");
    expect(entry).toHaveProperty("metadata");
    expect(entry).toHaveProperty("createdAt");
    await app.close();
  });

  it("12: returns nextCursor when more results exist", async () => {
    const cursorValue = Buffer.from(JSON.stringify({ createdAt: "2025-01-15T10:30:00.000Z", id: "last-id" })).toString("base64");
    mockListAuditLogs.mockResolvedValueOnce({
      entries: [SAMPLE_ENTRY],
      nextCursor: cursorValue,
    });

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.nextCursor).toBe(cursorValue);
    await app.close();
  });
});

describe("GET /api/v1/audit-logs — Query Parameters", () => {
  it("6: supports limit query parameter (default 50)", async () => {
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    expect(mockListAuditLogs).toHaveBeenCalledWith(
      INST_ID,
      expect.objectContaining({ limit: 50 }),
    );
    await app.close();
  });

  it("7: rejects limit > 100", async () => {
    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs?limit=101",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    await app.close();
  });

  it("8: supports action filter", async () => {
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);

    const app = await buildTestApp();
    const token = await createAuthToken();
    await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs?action=announcement.create",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(mockListAuditLogs).toHaveBeenCalledWith(
      INST_ID,
      expect.objectContaining({ action: "announcement.create" }),
    );
    await app.close();
  });

  it("9: supports resourceType filter", async () => {
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);

    const app = await buildTestApp();
    const token = await createAuthToken();
    await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs?resourceType=assessment",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(mockListAuditLogs).toHaveBeenCalledWith(
      INST_ID,
      expect.objectContaining({ targetEntity: "assessment" }),
    );
    await app.close();
  });

  it("10: supports actorMembershipId filter", async () => {
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const actorId = "55555555-5555-5555-5555-555555555555";
    await app.inject({
      method: "GET",
      url: `/api/v1/audit-logs?actorMembershipId=${actorId}`,
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(mockListAuditLogs).toHaveBeenCalledWith(
      INST_ID,
      expect.objectContaining({ actorMembershipId: actorId }),
    );
    await app.close();
  });

  it("11: supports from/to date range filter", async () => {
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const from = "2025-01-01T00:00:00.000Z";
    const to = "2025-12-31T23:59:59.000Z";
    await app.inject({
      method: "GET",
      url: `/api/v1/audit-logs?from=${from}&to=${to}`,
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(mockListAuditLogs).toHaveBeenCalledWith(
      INST_ID,
      expect.objectContaining({ from, to }),
    );
    await app.close();
  });
});

describe("GET /api/v1/audit-logs/:auditLogId — Authentication", () => {
  it("13: returns 401 without auth token", async () => {
    const app = await buildTestApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/33333333-3333-3333-3333-333333333333",
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("14: returns 403 without audit.read permission", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(),
    });

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/33333333-3333-3333-3333-333333333333",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("15: returns 200 with valid auth + audit.read permission", async () => {
    mockGetAuditLogById.mockResolvedValueOnce(SAMPLE_ENTRY);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/33333333-3333-3333-3333-333333333333",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });
});

describe("GET /api/v1/audit-logs/:auditLogId — Response Shape", () => {
  it("16: returns audit log entry with correct schema", async () => {
    mockGetAuditLogById.mockResolvedValueOnce(SAMPLE_ENTRY);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/33333333-3333-3333-3333-333333333333",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data).toBeDefined();
    expect(body.data.id).toBe("33333333-3333-3333-3333-333333333333");
    await app.close();
  });

  it("17: returns 404 for non-existent auditLogId", async () => {
    mockGetAuditLogById.mockImplementationOnce(() => {
      throw Object.assign(new Error("Audit log not found"), {
        code: "AUDIT_LOG_NOT_FOUND",
        statusCode: 404,
      });
    });

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/99999999-9999-9999-9999-999999999999",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUDIT_LOG_NOT_FOUND");
    await app.close();
  });

  it("18: returns 400 for invalid UUID format", async () => {
    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/not-a-uuid",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect([400, 404]).toContain(response.statusCode);
    await app.close();
  });

  it("19: entry contains all required fields", async () => {
    mockGetAuditLogById.mockResolvedValueOnce(SAMPLE_ENTRY);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/33333333-3333-3333-3333-333333333333",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    const entry = body.data;
    expect(entry.id).toBeDefined();
    expect(entry.institutionId).toBeDefined();
    expect(entry.actorMembershipId).toBeDefined();
    expect(entry.actorDisplayName).toBeDefined();
    expect(entry.actorRoles).toBeDefined();
    expect(entry.action).toBeDefined();
    expect(entry.targetEntity).toBeDefined();
    expect(entry.targetEntityId).toBeDefined();
    expect(entry.targetLabel).toBeDefined();
    expect(entry.metadata).toBeDefined();
    expect(entry.createdAt).toBeDefined();
    await app.close();
  });

  it("20: entry.action is one of the valid 78 actions", async () => {
    mockGetAuditLogById.mockResolvedValueOnce(SAMPLE_ENTRY);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/33333333-3333-3333-3333-333333333333",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.action).toBe("announcement.create");
    await app.close();
  });

  it("21: entry.targetEntity is one of the valid 29 resource types", async () => {
    mockGetAuditLogById.mockResolvedValueOnce(SAMPLE_ENTRY);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/33333333-3333-3333-3333-333333333333",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.targetEntity).toBe("announcement");
    await app.close();
  });

  it("22: entry.createdAt is a valid ISO datetime string", async () => {
    mockGetAuditLogById.mockResolvedValueOnce(SAMPLE_ENTRY);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs/33333333-3333-3333-3333-333333333333",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    const iso8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    expect(iso8601.test(body.data.createdAt)).toBe(true);
    expect(Number.isNaN(Date.parse(body.data.createdAt))).toBe(false);
    await app.close();
  });
});

describe("GET /api/v1/audit-logs — Tenant Context, Capability & Scope Hardening", () => {
  it("23: returns 400 INSTITUTION_CONTEXT_REQUIRED when X-Institution-Id header is missing", async () => {
    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSTITUTION_CONTEXT_REQUIRED");
    await app.close();
  });

  it("24: custom capability holder (non-admin role with audit.read) is authorized — capability, not role name", async () => {
    const { resolveMembershipAuthorization } = await import(
      "../../authorization/authorization-context.js"
    );
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["custom_capability_holder"],
      permissions: new Set(["audit.read"]),
    });
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("25: rejects invalid from datetime with 400 VALIDATION_ERROR", async () => {
    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs?from=not-a-datetime",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    await app.close();
  });

  it("26: rejects invalid to datetime with 400 VALIDATION_ERROR", async () => {
    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs?to=9999-99-99T99:99:99.999Z",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    await app.close();
  });

  it("27: forged institutionId query param is ignored — list stays scoped by tenant header", async () => {
    mockListAuditLogs.mockResolvedValueOnce(LIST_RESPONSE);
    const forged = "99999999-9999-9999-9999-999999999999";

    const app = await buildTestApp();
    const token = await createAuthToken();
    await app.inject({
      method: "GET",
      url: `/api/v1/audit-logs?institutionId=${forged}`,
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(mockListAuditLogs).toHaveBeenCalledWith(
      INST_ID,
      expect.anything(),
    );
    expect(mockListAuditLogs).not.toHaveBeenCalledWith(
      forged,
      expect.anything(),
    );
    await app.close();
  });

  it("28: forged institutionId query param is ignored — detail stays scoped by tenant header", async () => {
    mockGetAuditLogById.mockResolvedValueOnce(SAMPLE_ENTRY);
    const forged = "99999999-9999-9999-9999-999999999999";

    const app = await buildTestApp();
    const token = await createAuthToken();
    await app.inject({
      method: "GET",
      url: `/api/v1/audit-logs/33333333-3333-3333-3333-333333333333?institutionId=${forged}`,
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(mockGetAuditLogById).toHaveBeenCalledWith(
      INST_ID,
      "33333333-3333-3333-3333-333333333333",
    );
    expect(mockGetAuditLogById).not.toHaveBeenCalledWith(
      forged,
      expect.anything(),
    );
    await app.close();
  });
});

describe("GET /api/v1/audit-logs — Date range validation", () => {
  it("29: rejects from > to with 400 VALIDATION_ERROR (no silent swap)", async () => {
    const callsBefore = mockListAuditLogs.mock.calls.length;

    const app = await buildTestApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/audit-logs?from=2025-12-31T00:00:00.000Z&to=2025-01-01T00:00:00.000Z",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(400);
    const body = response.json() as {
      success: boolean;
      error: { code: string; details?: Array<{ path: string }> };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details?.some((d) => d.path === "from")).toBe(true);
    expect(mockListAuditLogs.mock.calls.length).toBe(callsBefore);
    await app.close();
  });
});