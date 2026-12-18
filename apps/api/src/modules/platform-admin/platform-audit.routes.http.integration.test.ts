import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as jose from "jose";
import type { FastifyInstance } from "fastify";
import {
  listPlatformAuditEventsResponseSchema,
  platformAuditEventDetailResponseSchema,
} from "@education-template/shared";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../../auth/jwt-verify.js";
import { AuditLogNotFoundError } from "../audit-logs/audit-log-errors.js";

/**
 * Platform Audit Explorer — operational HTTP contract (Phase 3 — Prompt 6).
 *
 * Full request pipeline via Fastify `app.inject`:
 *   bearer parse → JWT verify → requireIdentity → requirePlatformAdmin →
 *   route (read-only, no mutation rate-limit policy).
 *
 * Same convention as `platform-user.routes.http.integration.test.ts`: the
 * auth pipeline runs against a fake `getDb` chain and `platformAuditService` is
 * mocked, so this file proves the *contract* — status codes, error codes,
 * envelope, Zod coercion, preHandler discipline, and that the response
 * projection is the schema and nothing more. Real SQL behaviour (filtering,
 * projection, redaction) is proven by
 * `platform-audit-directory.live-db.integration.test.ts`.
 */

const FAKE_SUPABASE_URL = "https://test-platform-audit.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const PLATFORM_ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const AUDIT_ID_1 = "11111111-1111-4111-8111-111111111111";
const AUDIT_ID_2 = "22222222-2222-4222-8222-222222222222";
const INSTITUTION_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ACTOR_USER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

const {
  mockAuditService,
  mockDbState,
  mockGetDb,
} = vi.hoisted(() => ({
  mockAuditService: { list: vi.fn(), getById: vi.fn() },
  mockDbState: {
    user: null as Record<string, unknown> | null,
    platformAdmin: null as Record<string, unknown> | null,
  },
  mockGetDb: vi.fn(),
}));

vi.mock("./platform-audit.service.js", () => ({
  platformAuditService: mockAuditService,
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
    return Promise.resolve([]);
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

const AUDIT_ITEM_TENANT = {
  id: AUDIT_ID_1,
  occurredAt: "2026-01-01T00:00:00.000Z",
  scope: "tenant" as const,
  action: "institution_config.update",
  institution: { id: INSTITUTION_ID, name: "Alpha Academy" },
  actor: {
    kind: "tenant" as const,
    applicationUserId: ACTOR_USER_ID,
    displayName: "Tenant Admin",
    roles: ["admin"],
  },
  target: {
    type: "institution_config",
    id: INSTITUTION_ID,
    label: "Alpha Academy",
  },
};

const AUDIT_ITEM_PLATFORM = {
  id: AUDIT_ID_2,
  occurredAt: "2026-01-02T00:00:00.000Z",
  scope: "platform" as const,
  action: "institution.create",
  institution: { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", name: "New Institution" },
  actor: {
    kind: "platform" as const,
    applicationUserId: PLATFORM_ADMIN_ID,
    displayName: "Platform Admin",
    roles: ["platform_administrator"],
  },
  target: {
    type: "institution",
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    label: "New Institution",
  },
};

const LIST_RESPONSE = {
  items: [AUDIT_ITEM_PLATFORM, AUDIT_ITEM_TENANT],
  total: 2,
  limit: 20,
  offset: 0,
  hasMore: false,
};

const DETAIL_RESPONSE = {
  event: {
    ...AUDIT_ITEM_TENANT,
    metadata: { changedSections: ["branding"] },
  },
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
    .setProtectedHeader({ alg: "ES256", kid: "test-key-platform-audit" })
    .sign(testPrivateKey);
}

function activeAdminRow() {
  return {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    userId: PLATFORM_ADMIN_ID,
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
  setTestJwksOverride(await createTestJwks(publicKey, "test-key-platform-audit"));
  process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

  mockDbState.user = {
    id: PLATFORM_ADMIN_ID,
    authUserId: "123e4567-e89b-12d3-a456-426614174000",
    email: "platform-admin@example.com",
    displayName: "Platform Admin",
    status: "active",
    preferredLanguage: "en",
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
  };
  mockDbState.platformAdmin = activeAdminRow();
  mockGetDb.mockReturnValue(buildFakeDb());

  mockAuditService.list.mockResolvedValue(LIST_RESPONSE);
  mockAuditService.getById.mockResolvedValue(DETAIL_RESPONSE);

  const { buildApp } = await import("../../app.js");
  app = await buildApp();
  await app.ready();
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

describe("Platform Audit Explorer — HTTP contract (Phase 3 — Prompt 6)", () => {
  it("1: unauthenticated → 401", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/audit",
    });
    expect(response.statusCode).toBe(401);
    expect(JSON.parse(response.payload).error.code).toBe("AUTH_MISSING_TOKEN");
  });

  it("2: authenticated non-platform-admin → 403", async () => {
    mockDbState.platformAdmin = null;
    mockGetDb.mockReturnValue(buildFakeDb());

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/audit",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(403);
    expect(JSON.parse(response.payload).error.code).toBe("PLATFORM_ADMIN_REQUIRED");
  });

  it("3: platform admin list → 200 with envelope", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/audit",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.items).toHaveLength(2);
    expect(body.data.total).toBe(2);
    expect(body.data.limit).toBe(20);
    expect(body.data.offset).toBe(0);
    expect(body.data.hasMore).toBe(false);
    listPlatformAuditEventsResponseSchema.parse(body.data);
  });

  it("4: platform admin list passes filters through", async () => {
    await app.inject({
      method: "GET",
      url: "/api/v1/platform/audit?from=2026-01-01T00:00:00.000Z&to=2026-12-31T23:59:59.999Z&scope=platform&action=institution.create&limit=10&offset=0&sortDirection=asc",
      headers: await authHeaders(),
    });
    expect(mockAuditService.list).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "2026-01-01T00:00:00.000Z",
        to: "2026-12-31T23:59:59.999Z",
        scope: "platform",
        action: "institution.create",
        limit: 10,
        offset: 0,
        sortDirection: "asc",
      }),
    );
  });

  it("5: from > to → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/audit?from=2026-12-31T00:00:00.000Z&to=2026-01-01T00:00:00.000Z",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error.code).toBe("VALIDATION_ERROR");
  });

  it("6: unknown query key stripped → still 200", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/audit?bogus=whatever",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
  });

  it("7: detail → 200 with safe metadata projection", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/audit/${AUDIT_ID_1}`,
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.event.id).toBe(AUDIT_ID_1);
    expect(body.data.event.metadata).toEqual({ changedSections: ["branding"] });
    platformAuditEventDetailResponseSchema.parse(body.data);
  });

  it("8: detail unknown id → 404 AUDIT_LOG_NOT_FOUND", async () => {
    mockAuditService.getById.mockRejectedValueOnce(new AuditLogNotFoundError());
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/audit/ffffffff-ffff-4fff-8fff-ffffffffffff",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(404);
    expect(JSON.parse(response.payload).error.code).toBe("AUDIT_LOG_NOT_FOUND");
  });

  it("9: detail invalid uuid → 400 VALIDATION_ERROR", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/platform/audit/not-a-uuid",
      headers: await authHeaders(),
    });
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error.code).toBe("VALIDATION_ERROR");
  });

  it("10: no mutation routes exist for audit", async () => {
    const methods: Array<"POST" | "PUT" | "PATCH" | "DELETE"> = [
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
    ];
    for (const method of methods) {
      const response = await app.inject({
        method,
        url: "/api/v1/platform/audit",
        headers: await authHeaders(),
      });
      expect(response.statusCode).not.toBe(200);
    }
  });

  it("11: response contains no raw audit metadata keys not in allowlist", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/platform/audit/${AUDIT_ID_1}`,
      headers: await authHeaders(),
    });
    const body = JSON.parse(response.payload);
    const payload = JSON.stringify(body);
    expect(payload).not.toContain("accessToken");
    expect(payload).not.toContain("refreshToken");
    expect(payload).not.toContain("password");
    expect(payload).not.toContain("authorization");
    expect(payload).not.toContain("cookie");
  });
});