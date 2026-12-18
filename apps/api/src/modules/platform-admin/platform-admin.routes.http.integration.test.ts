import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as jose from "jose";
import type { FastifyInstance } from "fastify";
import {
  grantPlatformAdministratorResponseSchema,
  listPlatformAdministratorsResponseSchema,
  listPlatformInstitutionsResponseSchema,
  platformInstitutionDetailResponseSchema,
  revokePlatformAdministratorResponseSchema,
} from "@education-template/shared";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../../auth/jwt-verify.js";
import {
  ApplicationUserNotFoundError,
  InstitutionNotFoundError,
  InstitutionSlugConflictError,
  InvalidInstitutionTransitionError,
  PlatformAdminAlreadyActiveError,
  PlatformAdminAlreadyRevokedError,
  PlatformAdminLastActiveError,
  PlatformAdminNotFoundError,
  PlatformAdminSelfRevokeForbiddenError,
  PlatformAdminTargetInactiveError,
} from "../../lib/errors/app-errors.js";

/**
 * Platform Admin V1 — operational HTTP contract (plan §38.1 + Phase 3
 * institution lifecycle and Prompt 4 search/sort, 63 tests).
 *
 * Full request pipeline via Fastify `app.inject`:
 *   bearer parse → JWT verify → requireIdentity → requirePlatformAdmin →
 *   [MUTATION rate limit] → route.
 *
 * Style follows the repository's HTTP integration convention (26 existing
 * `*.http.integration.test.ts` files): the auth pipeline runs against a fake
 * `getDb` chain and the module services are mocked, so this file asserts the
 * *contract* (status codes, error codes, envelope, Zod parsing, preHandler
 * discipline, query coercion). Behavioural proof lives in
 * `platform-institution-lifecycle.test.ts`, `platform-admin.service.test.ts`
 * and the live-PostgreSQL `platform-admin.concurrency.integration.test.ts`.
 */

const FAKE_SUPABASE_URL = "https://test-platform-admin.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const INSTITUTION_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const {
  mockAdminService,
  mockInstitutionService,
  mockDbState,
  mockGetDb,
} = vi.hoisted(() => ({
  mockAdminService: { list: vi.fn(), grant: vi.fn(), revoke: vi.fn() },
  mockInstitutionService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    transition: vi.fn(),
  },
  mockDbState: {
    user: null as Record<string, unknown> | null,
    platformAdmin: null as Record<string, unknown> | null,
  },
  mockGetDb: vi.fn(),
}));

vi.mock("./platform-admin.service.js", () => ({
  platformAdminService: mockAdminService,
}));
vi.mock("./platform-institution.service.js", () => ({
  platformInstitutionService: mockInstitutionService,
}));
vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));
vi.mock("../../authorization/require-tenant.js", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../authorization/require-tenant.js")
  >();
  return { ...actual, requireTenant: vi.fn(actual.requireTenant) };
});

const { requireTenant } =
  await import("../../authorization/require-tenant.js");

/**
 * Fake Drizzle chain for the application-user lookup. Platform-admin status
 * now comes from the request-bound database helper below, not a table query.
 */
function buildFakeDb() {
  let pending: "user" | "platformAdmin" | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: any = {};
  db.select = vi.fn((projection: Record<string, unknown>) => {
    pending = projection && "authUserId" in projection ? "user" : "platformAdmin";
    return db;
  });
  db.from = vi.fn(() => db);
  db.where = vi.fn(() => db);
  db.innerJoin = vi.fn(() => db);
  db.orderBy = vi.fn(() => db);
  db.limit = vi.fn(() => {
    const kind = pending;
    pending = null;
    return Promise.resolve(
      kind === "user" && mockDbState.user ? [mockDbState.user] : [],
    );
  });
  db.execute = vi.fn(() =>
    Promise.resolve(
      mockDbState.platformAdmin
        ? [
            {
              mapped_application_user_id: mockDbState.platformAdmin.userId,
              platform_administrator_id: mockDbState.platformAdmin.id,
              status: mockDbState.platformAdmin.status,
              granted_at: mockDbState.platformAdmin.grantedAt,
            },
          ]
        : [],
    ),
  );
  return db;
}

const ADMIN_ITEM = {
  id: ADMIN_ID,
  applicationUserId: USER_ID,
  status: "active",
  grantedAt: "2026-01-01T00:00:00.000Z",
  revokedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  user: { email: "admin@example.com", displayName: null, status: "active" },
};

const INSTITUTION_ITEM = {
  id: INSTITUTION_ID,
  name: "Test Institution",
  slug: "test-institution",
  status: "active",
  defaultLanguage: "en",
  timezone: "UTC",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  configReady: true,
};

let testPrivateKey: jose.CryptoKey;
let app: FastifyInstance;
const originalSupabaseUrl = process.env["SUPABASE_URL"];

async function createAuthToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new jose.SignJWT({
    sub: "123e4567-e89b-12d3-a456-426614174000",
    email: "platform-admin@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
  })
    .setProtectedHeader({ alg: "ES256", kid: "test-key-platform-admin" })
    .sign(testPrivateKey);
}

function activeAdminRow() {
  return {
    id: ADMIN_ID,
    userId: USER_ID,
    status: "active",
    grantedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

async function authHeaders() {
  return { authorization: `Bearer ${await createAuthToken()}` };
}

beforeEach(async () => {
  vi.clearAllMocks();
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  setTestJwksOverride(await createTestJwks(publicKey, "test-key-platform-admin"));
  process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

  mockDbState.user = {
    id: USER_ID,
    authUserId: "123e4567-e89b-12d3-a456-426614174000",
    email: "platform-admin@example.com",
    displayName: "Platform Admin",
    preferredLanguage: "en",
    status: "active",
  };
  mockDbState.platformAdmin = activeAdminRow();
  mockGetDb.mockReturnValue(buildFakeDb());

  mockAdminService.list.mockResolvedValue({
    items: [ADMIN_ITEM],
    total: 1,
    limit: 20,
    offset: 0,
    hasMore: false,
  });
  mockAdminService.grant.mockResolvedValue({ administrator: ADMIN_ITEM, created: true });
  mockAdminService.revoke.mockResolvedValue({ administrator: ADMIN_ITEM });
  mockInstitutionService.list.mockResolvedValue({
    items: [INSTITUTION_ITEM],
    total: 1,
    limit: 20,
    offset: 0,
    hasMore: false,
  });
  mockInstitutionService.getById.mockResolvedValue({
    institution: INSTITUTION_ITEM,
  });
  mockInstitutionService.create.mockResolvedValue({
    institution: INSTITUTION_ITEM,
  });
  mockInstitutionService.transition.mockResolvedValue({
    institution: INSTITUTION_ITEM,
  });

  const { buildApp } = await import("../../app.js");
  app = await buildApp();
});

afterEach(async () => {
  if (app) await app.close();
  clearTestJwksOverride();
  vi.clearAllMocks();
  if (originalSupabaseUrl === undefined) {
    delete process.env["SUPABASE_URL"];
  } else {
    process.env["SUPABASE_URL"] = originalSupabaseUrl;
  }
});

// ---------------------------------------------------------------------------
// List administrators (7)
// ---------------------------------------------------------------------------

describe("GET /api/v1/platform/administrators", () => {
  it("1: active admin → 200 with items/total/limit/offset/hasMore", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: unknown;
    }>();
    expect(body.success).toBe(true);
    expect(() => listPlatformAdministratorsResponseSchema.parse(body.data)).not.toThrow();
    expect(body.data).toMatchObject({ total: 1, limit: 20, offset: 0, hasMore: false });
  });

  it("2: no token → 401 AUTH_MISSING_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators",
    });
    expect(response.statusCode).toBe(401);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "AUTH_MISSING_TOKEN",
    );
  });

  it("3: authenticated non-admin → 403 PLATFORM_ADMIN_REQUIRED", async () => {
    mockDbState.platformAdmin = null;
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REQUIRED",
    );
  });

  it("4: revoked admin → 403 PLATFORM_ADMIN_REVOKED", async () => {
    mockDbState.platformAdmin = { ...activeAdminRow(), status: "revoked" };
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REVOKED",
    );
  });

  it("5: status=active filter is coerced by the shared query schema", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators?status=active",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockAdminService.list).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      status: "active",
    });
  });

  it("6: status=revoked filter is coerced by the shared query schema", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators?status=revoked",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockAdminService.list).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      status: "revoked",
    });
  });

  it("7: limit/offset pagination flows through with hasMore and total", async () => {
    mockAdminService.list.mockResolvedValue({
      items: [ADMIN_ITEM, { ...ADMIN_ITEM, applicationUserId: USER_ID }],
      total: 5,
      limit: 2,
      offset: 4,
      hasMore: true,
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators?limit=2&offset=4",
      headers: await authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(mockAdminService.list).toHaveBeenCalledWith({
      limit: 2,
      offset: 4,
      status: undefined,
    });
    expect(response.json<{ data: { hasMore: boolean; total: number } }>().data).toEqual(
      expect.objectContaining({ hasMore: true, total: 5, limit: 2, offset: 4 }),
    );
  });
});

// ---------------------------------------------------------------------------
// Grant (10)
// ---------------------------------------------------------------------------

describe("POST /api/v1/platform/administrators", () => {
  it("8: grant never-granted active user → 201 created=true", async () => {
    mockAdminService.grant.mockResolvedValue({ administrator: ADMIN_ITEM, created: true });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(201);
    const body = response.json<{ data: { created: boolean } }>();
    expect(body.data.created).toBe(true);
  });

  it("9: unknown application user → 404 APPLICATION_USER_NOT_FOUND", async () => {
    mockAdminService.grant.mockRejectedValue(new ApplicationUserNotFoundError());
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "APPLICATION_USER_NOT_FOUND",
    );
  });

  it("10: suspended application user → 403 PLATFORM_ADMIN_TARGET_INACTIVE", async () => {
    mockAdminService.grant.mockRejectedValue(new PlatformAdminTargetInactiveError());
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_TARGET_INACTIVE",
    );
  });

  it("11: already an active administrator → 409 PLATFORM_ADMIN_ALREADY_ACTIVE", async () => {
    mockAdminService.grant.mockRejectedValue(new PlatformAdminAlreadyActiveError());
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_ALREADY_ACTIVE",
    );
  });

  it("12: revoked user → 200 regrant created=false with the same id", async () => {
    mockAdminService.grant.mockResolvedValue({ administrator: ADMIN_ITEM, created: false });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ data: { created: boolean; administrator: { id: string } } }>();
    expect(body.data.created).toBe(false);
    expect(body.data.administrator.id).toBe(ADMIN_ID);
  });

  it("13: invalid body → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: "not-a-uuid" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockAdminService.grant).not.toHaveBeenCalled();
  });

  it("14: grant without token → 401", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(401);
  });

  it("15: grant as non-admin → 403", async () => {
    mockDbState.platformAdmin = null;
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REQUIRED",
    );
    expect(mockAdminService.grant).not.toHaveBeenCalled();
  });

  it("16: grant as revoked admin → 403", async () => {
    mockDbState.platformAdmin = { ...activeAdminRow(), status: "revoked" };
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REVOKED",
    );
  });

  it("17: grant response is parsed by the shared Zod response schema", async () => {
    const ok = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(ok.statusCode).toBe(201);
    expect(() =>
      grantPlatformAdministratorResponseSchema.parse(ok.json<{ data: unknown }>().data),
    ).not.toThrow();

    mockAdminService.grant.mockResolvedValue({
      administrator: { ...ADMIN_ITEM, grantedAt: "not-an-instant" },
      created: true,
    });
    const rejected = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
  });
});

// ---------------------------------------------------------------------------
// Revoke (10)
// ---------------------------------------------------------------------------

describe("POST /api/v1/platform/administrators/:platformAdministratorId/revoke", () => {
  const revokeUrl = `/api/v1/platform/administrators/${ADMIN_ID}/revoke`;

  it("18: revoke active non-self non-last → 200", async () => {
    const response = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockAdminService.revoke).toHaveBeenCalledWith(ADMIN_ID, USER_ID);
  });

  it("19: self-revoke → 403 PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN", async () => {
    mockAdminService.revoke.mockRejectedValue(
      new PlatformAdminSelfRevokeForbiddenError(),
    );
    const response = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN",
    );
  });

  it("20: last active administrator → 409 PLATFORM_ADMIN_LAST_ACTIVE", async () => {
    mockAdminService.revoke.mockRejectedValue(new PlatformAdminLastActiveError());
    const response = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_LAST_ACTIVE",
    );
  });

  it("21: already revoked → 409 PLATFORM_ADMIN_ALREADY_REVOKED", async () => {
    mockAdminService.revoke.mockRejectedValue(new PlatformAdminAlreadyRevokedError());
    const response = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_ALREADY_REVOKED",
    );
  });

  it("22: unknown id → 404 PLATFORM_ADMIN_NOT_FOUND", async () => {
    mockAdminService.revoke.mockRejectedValue(new PlatformAdminNotFoundError());
    const response = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_NOT_FOUND",
    );
  });

  it("23: revoke without token → 401", async () => {
    const response = await app.inject({ method: "POST", url: revokeUrl });
    expect(response.statusCode).toBe(401);
    expect(mockAdminService.revoke).not.toHaveBeenCalled();
  });

  it("24: revoke as non-admin → 403", async () => {
    mockDbState.platformAdmin = null;
    const response = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(mockAdminService.revoke).not.toHaveBeenCalled();
  });

  it("25: revoke as revoked admin → 403", async () => {
    mockDbState.platformAdmin = { ...activeAdminRow(), status: "revoked" };
    const response = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REVOKED",
    );
  });

  it("26: invalid uuid param → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators/not-a-uuid/revoke",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockAdminService.revoke).not.toHaveBeenCalled();
  });

  it("27: revoke response is parsed by the shared Zod response schema", async () => {
    const ok = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(ok.statusCode).toBe(200);
    expect(() =>
      revokePlatformAdministratorResponseSchema.parse(ok.json<{ data: unknown }>().data),
    ).not.toThrow();

    mockAdminService.revoke.mockResolvedValue({
      administrator: { ...ADMIN_ITEM, revokedAt: "not-an-instant" },
    });
    const rejected = await app.inject({
      method: "POST",
      url: revokeUrl,
      headers: await authHeaders(),
    });
    expect(rejected.statusCode).toBe(400);
    expect(rejected.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
  });
});

// ---------------------------------------------------------------------------
// Institutions (13)
// ---------------------------------------------------------------------------

describe("GET /api/v1/platform/institutions", () => {
  it("28: list institutions → 200 with items and total", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ data: unknown }>();
    expect(() => listPlatformInstitutionsResponseSchema.parse(body.data)).not.toThrow();
    expect(body.data).toMatchObject({ total: 1, limit: 20, offset: 0, hasMore: false });
  });

  it("29: list institutions honours limit/offset", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions?limit=5&offset=10",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockInstitutionService.list).toHaveBeenCalledWith({
      limit: 5,
      offset: 10,
      status: undefined,
      search: undefined,
      sortBy: "createdAt",
      sortDirection: "desc",
    });
  });

  it("30: list institutions status filter", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions?status=archived",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockInstitutionService.list).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      status: "archived",
      search: undefined,
      sortBy: "createdAt",
      sortDirection: "desc",
    });
  });

  it("31: list institutions as non-admin → 403", async () => {
    mockDbState.platformAdmin = null;
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(mockInstitutionService.list).not.toHaveBeenCalled();
  });

  it("32: list institutions without token → 401", async () => {
    const response = await app.inject({ method: "GET", url: "/api/v1/platform/institutions" });
    expect(response.statusCode).toBe(401);
  });

  it("33: institution detail → 200", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/institutions/${INSTITUTION_ID}`,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ data: unknown }>();
    expect(() => platformInstitutionDetailResponseSchema.parse(body.data)).not.toThrow();
    expect(body.data).toMatchObject({ institution: { id: INSTITUTION_ID } });
  });

  it("34: unknown institution id → 404 INSTITUTION_NOT_FOUND", async () => {
    mockInstitutionService.getById.mockRejectedValue(new InstitutionNotFoundError());
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/institutions/${INSTITUTION_ID}`,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "INSTITUTION_NOT_FOUND",
    );
  });

  // -------------------------------------------------------------------------
  // Search, sort and config readiness — Phase 3, Prompt 4
  // -------------------------------------------------------------------------

  it("58: search passthrough — service receives the trimmed term", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions?search=%20lifecycle-smoke%20",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockInstitutionService.list).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      status: undefined,
      search: "lifecycle-smoke",
      sortBy: "createdAt",
      sortDirection: "desc",
    });
  });

  it("59: sortBy/sortDirection passthrough with explicit direction", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions?sortBy=name&sortDirection=asc",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockInstitutionService.list).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      status: undefined,
      search: undefined,
      sortBy: "name",
      sortDirection: "asc",
    });
  });

  it("60: invalid sortBy → 400 VALIDATION_ERROR, service not called", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions?sortBy=bogus",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockInstitutionService.list).not.toHaveBeenCalled();
  });

  it("61: invalid sortDirection → 400 VALIDATION_ERROR, service not called", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions?sortDirection=sideways",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockInstitutionService.list).not.toHaveBeenCalled();
  });

  it("62: search longer than 100 characters → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/institutions?search=${"x".repeat(101)}`,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockInstitutionService.list).not.toHaveBeenCalled();
  });

  it("63: list response exposes configReady per institution", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ data: { items: { configReady: boolean }[] } }>();
    expect(body.data.items[0]?.configReady).toBe(true);
    expect(() => listPlatformInstitutionsResponseSchema.parse(body.data)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Tenant isolation (4)
// ---------------------------------------------------------------------------

describe("platform routes are global, never tenant-scoped", () => {
  it("35: no X-Institution-Id header → platform routes still work", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(requireTenant).not.toHaveBeenCalled();
  });

  it("36: arbitrary X-Institution-Id is ignored — identical 200", async () => {
    const headers = await authHeaders();
    const without = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators",
      headers,
    });
    const withHeader = await app.inject({
      method: "GET",
      url: "/api/v1/platform/administrators",
      headers: { ...headers, "x-institution-id": "definitely-not-a-uuid" },
    });

    expect(withHeader.statusCode).toBe(200);
    expect(withHeader.json()).toEqual(without.json());
    expect(requireTenant).not.toHaveBeenCalled();
  });

  it("37: preHandler array never invokes requireTenant", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/administrators",
      headers: await authHeaders(),
      payload: { applicationUserId: USER_ID },
    });
    expect(response.statusCode).toBe(201);
    expect(requireTenant).not.toHaveBeenCalled();
    expect(requireTenant).toHaveBeenCalledTimes(0);
  });

  it("38: discovery endpoint still returns only the boolean", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ success: boolean; data: Record<string, unknown> }>();
    expect(body.success).toBe(true);
    expect(body.data).toEqual({ isPlatformAdmin: true });
    expect(Object.keys(body.data)).toEqual(["isPlatformAdmin"]);
  });
});

// ---------------------------------------------------------------------------
// Create institution (7) — Phase 3, Prompt 3
// ---------------------------------------------------------------------------

describe("POST /api/v1/platform/institutions", () => {
  const validCreate = {
    name: "New Institution",
    slug: "new-institution",
    defaultLanguage: "en",
    timezone: "UTC",
  };

  it("39: valid create → 201, service receives body and platform caller", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
      payload: validCreate,
    });
    expect(response.statusCode).toBe(201);
    const body = response.json<{ data: unknown }>();
    expect(() => platformInstitutionDetailResponseSchema.parse(body.data)).not.toThrow();
    expect(mockInstitutionService.create).toHaveBeenCalledWith(validCreate, {
      platformAdministratorId: ADMIN_ID,
      displayName: "Platform Admin",
    });
  });

  it("40: schema defaults are applied before the service call", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
      payload: { name: "Defaults Only", slug: "defaults-only" },
    });
    expect(response.statusCode).toBe(201);
    expect(mockInstitutionService.create).toHaveBeenCalledWith(
      {
        name: "Defaults Only",
        slug: "defaults-only",
        defaultLanguage: "en",
        timezone: "UTC",
      },
      expect.anything(),
    );
  });

  it("41: invalid slug → 400 VALIDATION_ERROR, service not called", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
      payload: { ...validCreate, slug: "Invalid Slug!" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockInstitutionService.create).not.toHaveBeenCalled();
  });

  it("42: duplicate slug → 409 INSTITUTION_SLUG_CONFLICT", async () => {
    mockInstitutionService.create.mockRejectedValue(new InstitutionSlugConflictError());
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
      payload: validCreate,
    });
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "INSTITUTION_SLUG_CONFLICT",
    );
  });

  it("43: create without token → 401", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/institutions",
      payload: validCreate,
    });
    expect(response.statusCode).toBe(401);
    expect(mockInstitutionService.create).not.toHaveBeenCalled();
  });

  it("44: create as non-admin → 403, service not called", async () => {
    mockDbState.platformAdmin = null;
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
      payload: validCreate,
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REQUIRED",
    );
    expect(mockInstitutionService.create).not.toHaveBeenCalled();
  });

  it("45: service response is parsed by the shared Zod response schema", async () => {
    mockInstitutionService.create.mockResolvedValue({
      institution: { ...INSTITUTION_ITEM, createdAt: "not-an-instant" },
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/institutions",
      headers: await authHeaders(),
      payload: validCreate,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
  });
});

// ---------------------------------------------------------------------------
// Lifecycle transitions (12) — Phase 3, Prompt 3
// ---------------------------------------------------------------------------

describe("POST /api/v1/platform/institutions/:institutionId/{suspend,reactivate,archive}", () => {
  const lifecycleUrl = (action: string) =>
    `/api/v1/platform/institutions/${INSTITUTION_ID}/${action}`;
  const reason = "Scheduled maintenance window";

  it("46: suspend → 200, transition receives 'suspended' + reason + caller", async () => {
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("suspend"),
      headers: await authHeaders(),
      payload: { reason },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{ data: unknown }>();
    expect(() => platformInstitutionDetailResponseSchema.parse(body.data)).not.toThrow();
    expect(mockInstitutionService.transition).toHaveBeenCalledWith(
      INSTITUTION_ID,
      "suspended",
      reason,
      { platformAdministratorId: ADMIN_ID, displayName: "Platform Admin" },
    );
  });

  it("47: reactivate → 200 with target 'active'", async () => {
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("reactivate"),
      headers: await authHeaders(),
      payload: { reason },
    });
    expect(response.statusCode).toBe(200);
    expect(mockInstitutionService.transition).toHaveBeenCalledWith(
      INSTITUTION_ID,
      "active",
      reason,
      expect.anything(),
    );
  });

  it("48: archive → 200 with target 'archived'", async () => {
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("archive"),
      headers: await authHeaders(),
      payload: { reason },
    });
    expect(response.statusCode).toBe(200);
    expect(mockInstitutionService.transition).toHaveBeenCalledWith(
      INSTITUTION_ID,
      "archived",
      reason,
      expect.anything(),
    );
  });

  it("49: missing reason → 400 VALIDATION_ERROR, service not called", async () => {
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("suspend"),
      headers: await authHeaders(),
      payload: {},
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockInstitutionService.transition).not.toHaveBeenCalled();
  });

  it("50: whitespace-only reason → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("suspend"),
      headers: await authHeaders(),
      payload: { reason: "   " },
    });
    expect(response.statusCode).toBe(400);
    expect(mockInstitutionService.transition).not.toHaveBeenCalled();
  });

  it("51: reason longer than 500 chars → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("archive"),
      headers: await authHeaders(),
      payload: { reason: "x".repeat(501) },
    });
    expect(response.statusCode).toBe(400);
    expect(mockInstitutionService.transition).not.toHaveBeenCalled();
  });

  it("52: control character in reason → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("suspend"),
      headers: await authHeaders(),
      payload: { reason: `bad${String.fromCharCode(0)}reason` },
    });
    expect(response.statusCode).toBe(400);
    expect(mockInstitutionService.transition).not.toHaveBeenCalled();
  });

  it("53: unknown institution → 404 INSTITUTION_NOT_FOUND", async () => {
    mockInstitutionService.transition.mockRejectedValue(new InstitutionNotFoundError());
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("suspend"),
      headers: await authHeaders(),
      payload: { reason },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "INSTITUTION_NOT_FOUND",
    );
  });

  it("54: invalid transition → 409 INVALID_INSTITUTION_TRANSITION", async () => {
    mockInstitutionService.transition.mockRejectedValue(
      new InvalidInstitutionTransitionError(),
    );
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("suspend"),
      headers: await authHeaders(),
      payload: { reason },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "INVALID_INSTITUTION_TRANSITION",
    );
  });

  it("55: invalid uuid param → 400 VALIDATION_ERROR, service not called", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/platform/institutions/not-a-uuid/suspend",
      headers: await authHeaders(),
      payload: { reason },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockInstitutionService.transition).not.toHaveBeenCalled();
  });

  it("56: suspend without token → 401, service not called", async () => {
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("suspend"),
      payload: { reason },
    });
    expect(response.statusCode).toBe(401);
    expect(mockInstitutionService.transition).not.toHaveBeenCalled();
  });

  it("57: suspend as non-admin → 403, service not called", async () => {
    mockDbState.platformAdmin = null;
    const response = await app.inject({
      method: "POST",
      url: lifecycleUrl("suspend"),
      headers: await authHeaders(),
      payload: { reason },
    });
    expect(response.statusCode).toBe(403);
    expect(mockInstitutionService.transition).not.toHaveBeenCalled();
  });
});
