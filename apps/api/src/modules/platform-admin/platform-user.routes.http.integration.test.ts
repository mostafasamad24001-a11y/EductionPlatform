import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as jose from "jose";
import type { FastifyInstance } from "fastify";
import {
  listPlatformUsersResponseSchema,
  platformUserDetailResponseSchema,
} from "@education-template/shared";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../../auth/jwt-verify.js";
import { ApplicationUserNotFoundError } from "../../lib/errors/app-errors.js";

/**
 * Platform user directory — operational HTTP contract (Phase 3 — Prompt 5).
 *
 * Full request pipeline via Fastify `app.inject`:
 *   bearer parse → JWT verify → requireIdentity → requirePlatformAdmin →
 *   route (read-only, no mutation rate-limit policy).
 *
 * Same convention as `platform-admin.routes.http.integration.test.ts`: the
 * auth pipeline runs against a fake `getDb` chain and `platformUserService` is
 * mocked, so this file proves the *contract* — status codes, error codes,
 * envelope, Zod coercion, preHandler discipline, and that the response
 * projection is the schema and nothing more. Real SQL behaviour (ILIKE
 * escaping, membership aggregation, ordering) is proven by
 * `platform-user-directory.live-db.integration.test.ts`.
 */

const FAKE_SUPABASE_URL = "https://test-platform-user.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TARGET_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const TARGET_UUID = "22222222-2222-4222-8222-222222222222";

const {
  mockUserService,
  mockDbState,
  mockGetDb,
} = vi.hoisted(() => ({
  mockUserService: { list: vi.fn(), getById: vi.fn() },
  mockDbState: {
    user: null as Record<string, unknown> | null,
    platformAdmin: null as Record<string, unknown> | null,
  },
  mockGetDb: vi.fn(),
}));

vi.mock("./platform-user.service.js", () => ({
  platformUserService: mockUserService,
}));
vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

/**
 * Fake Drizzle chain for application-user lookup plus the request-bound
 * platform-admin helper query.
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
    if (kind === "user") {
      return Promise.resolve(mockDbState.user ? [mockDbState.user] : []);
    }
    return Promise.resolve(
      mockDbState.platformAdmin ? [mockDbState.platformAdmin] : [],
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

/** A DTO that satisfies the shared schema — no forbidden field anywhere. */
const USER_ITEM = {
  id: TARGET_ID,
  email: "learner@example.com",
  displayName: "Amina Learner",
  status: "active",
  preferredLanguage: "en",
  membershipCount: 2,
  activeMembershipCount: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};

const USER_DETAIL = {
  ...USER_ITEM,
  memberships: [
    {
      membershipId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      status: "active",
      joinedAt: "2026-01-01T00:00:00.000Z",
      roles: ["student"],
      institution: {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        name: "Alpha Academy",
        slug: "alpha",
        status: "active",
      },
    },
  ],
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
    .setProtectedHeader({ alg: "ES256", kid: "test-key-platform-user" })
    .sign(testPrivateKey);
}

function activeAdminRow() {
  return {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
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
  setTestJwksOverride(await createTestJwks(publicKey, "test-key-platform-user"));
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

  mockUserService.list.mockResolvedValue({
    items: [USER_ITEM],
    total: 1,
    limit: 20,
    offset: 0,
    hasMore: false,
  });
  mockUserService.getById.mockResolvedValue({ user: USER_DETAIL });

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
// GET /api/v1/platform/users
// ---------------------------------------------------------------------------

describe("GET /api/v1/platform/users", () => {
  it("1: active platform admin → 200 with items/total/limit/offset/hasMore", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users",
      headers: await authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ success: boolean; data: unknown }>();
    expect(body.success).toBe(true);
    expect(() => listPlatformUsersResponseSchema.parse(body.data)).not.toThrow();
    expect(body.data).toMatchObject({
      total: 1,
      limit: 20,
      offset: 0,
      hasMore: false,
    });
  });

  it("2: no token → 401 AUTH_MISSING_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users",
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
      url: "/api/v1/platform/users",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REQUIRED",
    );
  });

  it("4: revoked platform admin → 403 PLATFORM_ADMIN_REVOKED", async () => {
    mockDbState.platformAdmin = { ...activeAdminRow(), status: "revoked" };
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REVOKED",
    );
  });

  it("5: defaults are applied by the shared query schema", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockUserService.list).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      status: undefined,
      search: undefined,
      sortBy: "createdAt",
      sortDirection: "desc",
    });
  });

  it("6: filters, search and sorting flow through the strict query schema", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users?status=suspended&search=amina&sortBy=email&sortDirection=asc&limit=5&offset=10",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockUserService.list).toHaveBeenCalledWith({
      limit: 5,
      offset: 10,
      status: "suspended",
      search: "amina",
      sortBy: "email",
      sortDirection: "asc",
    });
  });

  it("7: sortBy=bogus → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users?sortBy=bogus",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockUserService.list).not.toHaveBeenCalled();
  });

  it("8: an unknown query key never reaches the service", async () => {
    // Fastify's AJV strips keys the strict schema does not declare, and the
    // handler parses with the same strict schema — so a tenant-shaped key can
    // neither filter the directory nor fail the request.
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users?tenantId=anything&institutionId=anything",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    expect(mockUserService.list).toHaveBeenCalledWith({
      limit: 20,
      offset: 0,
      status: undefined,
      search: undefined,
      sortBy: "createdAt",
      sortDirection: "desc",
    });
  });

  it("9: limit and status bounds are enforced by the schema", async () => {
    const zero = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users?limit=0",
      headers: await authHeaders(),
    });
    expect(zero.statusCode).toBe(400);

    const huge = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users?limit=101",
      headers: await authHeaders(),
    });
    expect(huge.statusCode).toBe(400);

    const badStatus = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users?status=deleted",
      headers: await authHeaders(),
    });
    expect(badStatus.statusCode).toBe(400);
  });

  it("10: pagination envelope reflects limit/offset/total/hasMore", async () => {
    mockUserService.list.mockResolvedValue({
      items: [USER_ITEM],
      total: 41,
      limit: 20,
      offset: 20,
      hasMore: true,
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users?limit=20&offset=20",
      headers: await authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<{ data: Record<string, unknown> }>().data).toEqual(
      expect.objectContaining({
        total: 41,
        limit: 20,
        offset: 20,
        hasMore: true,
      }),
    );
  });

  it("11: the serialized item declares no phone, auth subject or avatar field", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users",
      headers: await authHeaders(),
    });
    const data = response.json<{ data: { items: Record<string, unknown>[] } }>()
      .data;
    expect(Object.keys(data.items[0]!).sort()).toEqual([
      "activeMembershipCount",
      "createdAt",
      "displayName",
      "email",
      "id",
      "membershipCount",
      "preferredLanguage",
      "status",
      "updatedAt",
    ]);
    expect(response.payload).not.toContain("authUserId");
    expect(response.payload).not.toContain("auth_user_id");
    expect(response.payload).not.toContain("phone");
    expect(response.payload).not.toContain("avatar");
  });

  it("12: a tenant header neither grants nor blocks the global plane", async () => {
    const headers = {
      ...(await authHeaders()),
      "x-institution-id": "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    };
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users",
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(mockUserService.list).toHaveBeenCalled();
  });

  it("13: the directory is read-only — no mutation verb is registered", async () => {
    for (const method of ["POST", "PATCH", "PUT", "DELETE"] as const) {
      const response = await app.inject({
        method,
        url: "/api/v1/platform/users",
        headers: await authHeaders(),
        payload: { status: "suspended" },
      });
      expect(response.statusCode).toBe(404);
    }
    expect(mockUserService.list).not.toHaveBeenCalled();
    expect(mockUserService.getById).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// GET /api/v1/platform/users/:applicationUserId
// ---------------------------------------------------------------------------

describe("GET /api/v1/platform/users/:applicationUserId", () => {
  it("14: known user → 200 with the membership overview", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/users/${TARGET_ID}`,
      headers: await authHeaders(),
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ success: boolean; data: unknown }>();
    expect(body.success).toBe(true);
    expect(() => platformUserDetailResponseSchema.parse(body.data)).not.toThrow();
    expect(mockUserService.getById).toHaveBeenCalledWith(TARGET_ID);
  });

  it("15: no token → 401 AUTH_MISSING_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/users/${TARGET_ID}`,
    });
    expect(response.statusCode).toBe(401);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "AUTH_MISSING_TOKEN",
    );
  });

  it("16: authenticated non-admin → 403 PLATFORM_ADMIN_REQUIRED", async () => {
    mockDbState.platformAdmin = null;
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/users/${TARGET_ID}`,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "PLATFORM_ADMIN_REQUIRED",
    );
  });

  it("17: unknown user → 404 APPLICATION_USER_NOT_FOUND", async () => {
    mockUserService.getById.mockRejectedValue(new ApplicationUserNotFoundError());
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/users/${TARGET_ID}`,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "APPLICATION_USER_NOT_FOUND",
    );
  });

  it("18: a non-uuid applicationUserId → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/users/not-a-uuid",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string } }>().error.code).toBe(
      "VALIDATION_ERROR",
    );
    expect(mockUserService.getById).not.toHaveBeenCalled();
  });

  it("19: the detail projection carries only declared fields", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/users/${TARGET_UUID}`,
      headers: await authHeaders(),
    });
    const data = response.json<{ data: { user: Record<string, unknown> } }>()
      .data;
    expect(Object.keys(data.user).sort()).toEqual([
      "activeMembershipCount",
      "createdAt",
      "displayName",
      "email",
      "id",
      "membershipCount",
      "memberships",
      "preferredLanguage",
      "status",
      "updatedAt",
    ]);
    expect(response.payload).not.toContain("authUserId");
    expect(response.payload).not.toContain("auth_user_id");
    expect(response.payload).not.toContain("phone");
    expect(response.payload).not.toContain("first_name");
    expect(response.payload).not.toContain("firstName");
    expect(response.payload).not.toContain("lastName");
  });

  it("20: memberships expose role keys and institution identity only", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/users/${TARGET_ID}`,
      headers: await authHeaders(),
    });
    const membership = response.json<{
      data: { user: { memberships: Record<string, unknown>[] } };
    }>().data.user.memberships[0]!;
    expect(Object.keys(membership).sort()).toEqual([
      "institution",
      "joinedAt",
      "membershipId",
      "roles",
      "status",
    ]);
    expect(Object.keys(membership["institution"]!).sort()).toEqual([
      "id",
      "name",
      "slug",
      "status",
    ]);
    expect(membership["roles"]).toEqual(["student"]);
  });
});
