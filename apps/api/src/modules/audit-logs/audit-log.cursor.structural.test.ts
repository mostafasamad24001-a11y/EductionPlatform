import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-audit-cursor.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const INST_ID = "11111111-1111-1111-1111-111111111111";
const MEMBERSHIP_ID = "22222222-2222-2222-2222-222222222222";
const CURSOR_UUID = "55555555-5555-4555-8555-555555555555";

const {
  mockRepositoryList,
  mockIdentityUser,
  mockGetDb,
} = vi.hoisted(() => ({
  mockRepositoryList: vi.fn(),
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
}));

// Real service under test — only the persistence layer is mocked.
vi.mock("./audit-log.repository.js", () => ({
  auditLogRepository: {
    list: (...args: unknown[]) => mockRepositoryList(...args),
    findById: vi.fn().mockResolvedValue(null),
    append: vi.fn().mockResolvedValue("audit-00000000-0000-4000-8000-000000000001"),
  },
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
vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi.fn().mockImplementation((val: string) => val),
  resolveTenantContext: vi
    .fn()
    .mockImplementation((_userId: string, institutionId: string) =>
      Promise.resolve({
        institution: { id: institutionId, name: "Test Institution", slug: "test-inst" },
        membership: { id: MEMBERSHIP_ID, status: "active" },
      }),
    ),
}));
vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["audit.read"]),
  }),
}));

let testPrivateKey: jose.CryptoKey;

async function createAuthToken() {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    email: "test-cursor@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
  };
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-cursor-001" })
    .sign(testPrivateKey);
}

const b64 = (value: string) => Buffer.from(value, "utf-8").toString("base64");

beforeAll(async () => {
  const keyPair = await jose.generateKeyPair("ES256");
  testPrivateKey = keyPair.privateKey;
  const jwks = await createTestJwks(keyPair.publicKey, "test-key-cursor-001");
  setTestJwksOverride(jwks);

  mockIdentityUser.current = {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    authUserId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    email: "test-cursor@example.com",
    displayName: "Test User",
    firstName: "Test",
    lastName: "User",
    preferredLanguage: "en",
    status: "active",
  };

  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
      }),
    }),
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({})),
  });

  mockRepositoryList.mockResolvedValue({ items: [], hasMore: false });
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

async function injectList(cursor: string) {
  const app = await buildTestApp();
  const token = await createAuthToken();
  const response = await app.inject({
    method: "GET",
    url: `/api/v1/audit-logs?cursor=${encodeURIComponent(cursor)}`,
    headers: {
      authorization: `Bearer ${token}`,
      "x-institution-id": INST_ID,
    },
  });
  await app.close();
  return response;
}

describe("GET /api/v1/audit-logs — Cursor validation (malformed cursors are 400, never 500)", () => {
  it("C1: rejects non-base64 garbage cursor with 400 VALIDATION_ERROR", async () => {
    mockRepositoryList.mockClear();
    const response = await injectList("!!!not-a-real-cursor!!!");
    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(mockRepositoryList).not.toHaveBeenCalled();
  });

  it("C2: rejects base64 of invalid JSON with 400 VALIDATION_ERROR", async () => {
    mockRepositoryList.mockClear();
    const response = await injectList(b64("this is not json {{{"));
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error.code).toBe("VALIDATION_ERROR");
    expect(mockRepositoryList).not.toHaveBeenCalled();
  });

  it("C3: rejects payload with invalid createdAt timestamp with 400", async () => {
    mockRepositoryList.mockClear();
    const cursor = b64(
      JSON.stringify({ createdAt: "not-a-timestamp", id: CURSOR_UUID }),
    );
    const response = await injectList(cursor);
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error.code).toBe("VALIDATION_ERROR");
    expect(mockRepositoryList).not.toHaveBeenCalled();
  });

  it("C4: rejects payload with non-UUID id with 400", async () => {
    mockRepositoryList.mockClear();
    const cursor = b64(
      JSON.stringify({
        createdAt: "2025-01-15T10:30:00.000Z",
        id: "not-a-uuid",
      }),
    );
    const response = await injectList(cursor);
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error.code).toBe("VALIDATION_ERROR");
    expect(mockRepositoryList).not.toHaveBeenCalled();
  });

  it("C5: rejects empty JSON object payload with 400", async () => {
    mockRepositoryList.mockClear();
    const response = await injectList(b64(JSON.stringify({})));
    expect(response.statusCode).toBe(400);
    expect(JSON.parse(response.payload).error.code).toBe("VALIDATION_ERROR");
    expect(mockRepositoryList).not.toHaveBeenCalled();
  });

  it("C6: valid cursor decodes to {createdAt: Date, id} and reaches the repository", async () => {
    mockRepositoryList.mockClear();
    mockRepositoryList.mockResolvedValueOnce({ items: [], hasMore: false });
    const cursor = b64(
      JSON.stringify({
        createdAt: "2025-01-15T10:30:00.000Z",
        id: CURSOR_UUID,
      }),
    );
    const response = await injectList(cursor);
    expect(response.statusCode).toBe(200);
    expect(mockRepositoryList).toHaveBeenCalledTimes(1);
    const [, institutionId, filters] = mockRepositoryList.mock.calls[0]!;
    expect(institutionId).toBe(INST_ID);
    expect(filters).toEqual(
      expect.objectContaining({
        cursor: {
          createdAt: new Date("2025-01-15T10:30:00.000Z"),
          id: CURSOR_UUID,
        },
      }),
    );
  });
});
