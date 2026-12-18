import type { PermissionKey } from "@education-template/shared";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-discovery.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const SUBJECT_OFFERING_ID = "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091";
const MEMBER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEMBER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const {
  mockIdentityUser,
  mockGetDb,
  mockDiscoveryService,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockDiscoveryService: {
    discoverOfferings: vi.fn(),
    browseTeachers: vi.fn(),
    resolveEligibleTeachers: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./discovery.service.js", () => ({
  discoveryService: mockDiscoveryService,
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["timetable.read", "timetable.manage"]),
  }),
}));

vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi.fn().mockImplementation((val: string) => val),
  resolveTenantContext: vi.fn().mockImplementation((_userId: string, institutionId: string) =>
    Promise.resolve({
      institution: { id: institutionId, name: "Test Institution", slug: "test-inst" },
      membership: { id: "actor-membership-001", status: "active" },
    }),
  ),
}));

vi.mock("../../identity/resolve-user.js", () => ({
  resolveApplicationUser: vi.fn().mockImplementation(() => {
    if (mockIdentityUser.current) return Promise.resolve(mockIdentityUser.current);
    throw new Error("No mock user configured");
  }),
}));

let testPrivateKey: jose.CryptoKey;

async function createTestJwt(overrides: Partial<{ sub: string; email: string }> = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: USER_ID,
    email: "admin@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
    ...overrides,
  };
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
    .sign(testPrivateKey);
}

beforeEach(async () => {
  vi.clearAllMocks();
  process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-001");
  setTestJwksOverride(jwks);
  mockIdentityUser.current = {
    id: "app-user-001",
    authUserId: USER_ID,
    email: "admin@example.com",
    displayName: "Admin User",
    preferredLanguage: "en",
    status: "active",
  };
  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockImplementation(() =>
      Promise.resolve(mockIdentityUser.current ? [mockIdentityUser.current] : []),
    ),
    innerJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
  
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

afterEach(() => {
  clearTestJwksOverride();
});

async function setPermissions(permissions: string[]): Promise<void> {
  const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
  vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
    roles: permissions.includes("timetable.manage") ? ["admin"] : ["teacher"],
    permissions: new Set(permissions as PermissionKey[]),
  });
}

async function build() {
  const { buildApp } = await import("../../app.js");
  const app = await buildApp();
  await app.ready();
  return app;
}

const offeringBase = {
  subjectOfferingId: SUBJECT_OFFERING_ID,
  subject: { id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", code: "MATH101", name: "Mathematics" },
  cohort: { id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d61", name: "Grade 10A" },
  term: { id: "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e72", name: "Fall 2026" },
  academicYear: { id: "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f83", name: "2026-2027" },
};

const teacherA = { membershipId: MEMBER_A, displayName: "Ada", avatarUrl: null };
const teacherB = { membershipId: MEMBER_B, displayName: "Bob", avatarUrl: null };

// ============================================================================
// Authorization (§5 / §74) — timetable.manage only, no academics dependency
// ============================================================================

describe("Discovery authorization — timetable.manage only, no academics required", () => {
  it("offering discovery: no auth → 401", async () => {
    const app = await build();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings",
      headers: { "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });

  it("offering discovery: no X-Institution-Id → 400/401 (tenant missing)", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings",
      headers: { authorization: `Bearer ${jwt}` },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    await app.close();
  });

  it("offering discovery: timetable.read only (no manage) → 403", async () => {
    await setPermissions(["timetable.read"]);
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(403);
    await app.close();
  });

  it("offering discovery: timetable.manage (read absent) → 200 (no academics.read required)", async () => {
    await setPermissions(["timetable.manage"]);
    mockDiscoveryService.discoverOfferings.mockResolvedValueOnce({
      offerings: [offeringBase],
      limit: 50,
      offset: 0,
      hasMore: false,
    });
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.offerings).toHaveLength(1);
    // Institution only from tenant context; no academics permission required.
    expect(mockDiscoveryService.discoverOfferings).toHaveBeenCalledWith(
      INSTITUTION_ID,
      expect.objectContaining({ limit: 50, offset: 0 }),
    );
    await app.close();
  });

  it("teacher endpoint: timetable.manage (no academics.read) can browse → 200", async () => {
    await setPermissions(["timetable.manage"]);
    mockDiscoveryService.browseTeachers.mockResolvedValueOnce({
      teachers: [teacherA, teacherB],
      limit: 50,
      offset: 0,
      hasMore: false,
    });
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(200);
    expect(mockDiscoveryService.browseTeachers).toHaveBeenCalledWith(
      INSTITUTION_ID,
      SUBJECT_OFFERING_ID,
      expect.objectContaining({ limit: 50, offset: 0 }),
    );
    await app.close();
  });
});

// ============================================================================
// Offering endpoint (§6–11 shape/pagination passthrough)
// ============================================================================

describe("Offering discovery endpoint", () => {
  it("defaults limit/offset and returns envelope+data", async () => {
    mockDiscoveryService.discoverOfferings.mockResolvedValueOnce({
      offerings: [offeringBase],
      limit: 50,
      offset: 0,
      hasMore: false,
    });
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.limit).toBe(50);
    expect(body.data.offset).toBe(0);
    expect(body.data.hasMore).toBe(false);
    expect(body.data.offerings[0].subjectOfferingId).toBe(SUBJECT_OFFERING_ID);
    await app.close();
  });

  it("forwards q + explicit limit/offset to service", async () => {
    mockDiscoveryService.discoverOfferings.mockResolvedValueOnce({
      offerings: [],
      limit: 20,
      offset: 40,
      hasMore: false,
    });
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings?q=Math&limit=20&offset=40",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(200);
    expect(mockDiscoveryService.discoverOfferings).toHaveBeenCalledWith(
      INSTITUTION_ID,
      { q: "Math", limit: 20, offset: 40 },
    );
    await app.close();
  });

  it("invalid limit (0) → 400 VALIDATION_ERROR", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings?limit=0",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect(mockDiscoveryService.discoverOfferings).not.toHaveBeenCalled();
    await app.close();
  });

  it("invalid offset (-1) → 400", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings?offset=-1",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });

  it("non-UUID subjectOfferingId path → 400", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/discovery/offerings/not-a-uuid/teachers",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });
});

// ============================================================================
// Teacher query-mode branching (§13–17, §116)
// ============================================================================

describe("Teacher endpoint query-mode branching (raw membershipIds)", () => {
  beforeEach(() => {
    mockDiscoveryService.browseTeachers.mockResolvedValue({
      teachers: [],
      limit: 50,
      offset: 0,
      hasMore: false,
    });
    mockDiscoveryService.resolveEligibleTeachers.mockResolvedValue([]);
  });

  it("no membershipIds → BROWSE; single scalar membershipIds → EXACT 200", async () => {
    mockDiscoveryService.resolveEligibleTeachers.mockResolvedValueOnce([teacherA]);
    const app = await build();
    const jwt = await createTestJwt();

    // browse
    const browse = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(browse.statusCode).toBe(200);
    expect(mockDiscoveryService.browseTeachers).toHaveBeenCalled();

    // single scalar membershipIds → exact
    const exact = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?membershipIds=${MEMBER_A}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(exact.statusCode).toBe(200);
    const body = exact.json();
    expect(body.data.teachers).toEqual([teacherA]);
    expect(body.data).not.toHaveProperty("limit");
    expect(body.data).not.toHaveProperty("offset");
    expect(body.data).not.toHaveProperty("hasMore");
    expect(mockDiscoveryService.resolveEligibleTeachers).toHaveBeenCalledWith(
      INSTITUTION_ID,
      SUBJECT_OFFERING_ID,
      [MEMBER_A],
    );
    await app.close();
  });

  it("repeated membershipIds A&B → exact array", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?membershipIds=${MEMBER_A}&membershipIds=${MEMBER_B}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(200);
    expect(mockDiscoveryService.resolveEligibleTeachers).toHaveBeenCalledWith(
      INSTITUTION_ID,
      SUBJECT_OFFERING_ID,
      [MEMBER_A, MEMBER_B],
    );
    await app.close();
  });

  it("duplicate membershipIds A&A&B accepted, sent RAW to service (dedupe is service concern)", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?membershipIds=${MEMBER_A}&membershipIds=${MEMBER_A}&membershipIds=${MEMBER_B}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(200);
    expect(mockDiscoveryService.resolveEligibleTeachers).toHaveBeenCalledWith(
      INSTITUTION_ID,
      SUBJECT_OFFERING_ID,
      [MEMBER_A, MEMBER_A, MEMBER_B],
    );
    await app.close();
  });

  it("11 raw membershipIds → 400 (never browse fallback)", async () => {
    const ids = Array.from({ length: 11 }, (_, i) =>
      `0000000${i}-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`,
    );
    const app = await build();
    const jwt = await createTestJwt();
    const qs = ids.map((id) => `membershipIds=${id}`).join("&");
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?${qs}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe("VALIDATION_ERROR");
    expect(mockDiscoveryService.browseTeachers).not.toHaveBeenCalled();
    await app.close();
  });

  it("invalid single scalar UUID → 400 (never browse fallback)", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?membershipIds=not-a-uuid`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(400);
    expect(mockDiscoveryService.browseTeachers).not.toHaveBeenCalled();
    expect(mockDiscoveryService.resolveEligibleTeachers).not.toHaveBeenCalled();
    await app.close();
  });

  it("membershipIds + q → 400", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?membershipIds=${MEMBER_A}&q=John`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });

  it("membershipIds + limit → 400", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?membershipIds=${MEMBER_A}&limit=10`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });

  it("membershipIds + offset → 400", async () => {
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?membershipIds=${MEMBER_A}&offset=5`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(400);
    await app.close();
  });

  it("browse mode accepts q + limit + offset defaults", async () => {
    mockDiscoveryService.browseTeachers.mockResolvedValueOnce({
      teachers: [teacherB],
      limit: 25,
      offset: 50,
      hasMore: true,
    });
    const app = await build();
    const jwt = await createTestJwt();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/discovery/offerings/${SUBJECT_OFFERING_ID}/teachers?q=Bob&limit=25&offset=50`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(res.statusCode).toBe(200);
    expect(mockDiscoveryService.browseTeachers).toHaveBeenCalledWith(
      INSTITUTION_ID,
      SUBJECT_OFFERING_ID,
      { q: "Bob", limit: 25, offset: 50 },
    );
    const body = res.json();
    expect(body.data.hasMore).toBe(true);
    await app.close();
  });
});
