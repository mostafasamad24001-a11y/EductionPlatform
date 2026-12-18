import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-academic-levels.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const LEVEL_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const PROGRAM_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";

const { mockIdentityUser, mockGetDb, mockAcademicLevelRepository, mockAcademicProgramRepository } = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockAcademicLevelRepository: {
    listForInstitution: vi.fn(),
    listByProgram: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  mockAcademicProgramRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./academic-level.repository.js", () => ({
  academicLevelRepository: mockAcademicLevelRepository,
}));

vi.mock("../academic-programs/academic-program.repository.js", () => ({
  academicProgramRepository: mockAcademicProgramRepository,
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["academics.read", "academics.manage"]),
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

const mockProgram = {
  id: PROGRAM_ID,
  institutionId: INSTITUTION_ID,
  code: "SCI",
  name: "Science",
  description: null,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

const mockLevel = {
  id: LEVEL_ID,
  institutionId: INSTITUTION_ID,
  academicProgramId: PROGRAM_ID,
  sequence: 1,
  name: "Level 1",
  description: null,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

describe("Auth", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-levels",
      headers: { "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
    await app.close();
  });
});

describe("Permission", () => {
  it("returns 403 when student lacks academics.read on GET", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["student"],
      permissions: new Set(["memberships.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 when student lacks academics.read on GET by-id", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["student"],
      permissions: new Set(["memberships.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

describe("Permission", () => {
  it("returns 200 when teacher has academics.read on GET list", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });

    mockAcademicLevelRepository.listForInstitution.mockResolvedValueOnce([mockLevel]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });

  it("returns 200 when teacher has academics.read on GET by-id", async () => {
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(LEVEL_ID);
    expect(mockAcademicLevelRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), LEVEL_ID, INSTITUTION_ID);
    await app.close();
  });

  it("returns 403 when teacher lacks academics.manage on POST", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicProgramId: PROGRAM_ID, sequence: 1, name: "Level 1" },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 when teacher lacks academics.manage on PATCH", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { name: "Hacked" },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 when teacher lacks academics.manage on DELETE", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

describe("Admin happy paths", () => {
  it("GET list returns 200 with levels", async () => {
    mockAcademicLevelRepository.listForInstitution.mockResolvedValueOnce([mockLevel]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.academicLevels).toHaveLength(1);
    expect(body.data.academicLevels[0].id).toBe(LEVEL_ID);
    expect(mockAcademicLevelRepository.listForInstitution).toHaveBeenCalledWith(expect.anything(), INSTITUTION_ID);
    await app.close();
  });

  it("GET by ID returns 200 with level", async () => {
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(LEVEL_ID);
    expect(mockAcademicLevelRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), LEVEL_ID, INSTITUTION_ID);
    await app.close();
  });

  it("POST create returns 201 with created level", async () => {
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.create.mockResolvedValueOnce(mockLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicProgramId: PROGRAM_ID, sequence: 1, name: "Level 1" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(LEVEL_ID);
    expect(mockAcademicProgramRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, INSTITUTION_ID);
    expect(mockAcademicLevelRepository.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: INSTITUTION_ID,
      academic_program_id: PROGRAM_ID,
      sequence: 1,
      name: "Level 1",
      description: null,
      status: "active",
    });
    await app.close();
  });

  it("PATCH update returns 200 with updated level", async () => {
    const updatedLevel = { ...mockLevel, name: "Level 1 Updated" };
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.update.mockResolvedValueOnce(updatedLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { name: "Level 1 Updated" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.name).toBe("Level 1 Updated");
    expect(mockAcademicLevelRepository.update).toHaveBeenCalledWith(expect.anything(), LEVEL_ID, INSTITUTION_ID, { name: "Level 1 Updated" });
    await app.close();
  });

  it("DELETE returns 200 with deleted true", async () => {
    mockAcademicLevelRepository.delete.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.deleted).toBe(true);
    expect(mockAcademicLevelRepository.delete).toHaveBeenCalledWith(expect.anything(), LEVEL_ID, INSTITUTION_ID);
    await app.close();
  });
});

describe("Cross-tenant isolation", () => {
  it("GET /:id with other institution returns 404", async () => {
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(mockAcademicLevelRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), LEVEL_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });

  it("PATCH /:id with other institution returns 404", async () => {
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
      payload: { name: "Hacked" },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(mockAcademicLevelRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), LEVEL_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });

  it("DELETE /:id with other institution returns 404", async () => {
    mockAcademicLevelRepository.delete.mockResolvedValueOnce(false);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(mockAcademicLevelRepository.delete).toHaveBeenCalledWith(expect.anything(), LEVEL_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });
});

describe("Domain: Level HTTP Domain", () => {
  it("POST active level + active program succeeds with 201", async () => {
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.create.mockResolvedValueOnce(mockLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicProgramId: PROGRAM_ID, sequence: 1, name: "Level 1" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("active");
    await app.close();
  });

  it("POST active level + archived program returns 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce({
      ...mockProgram,
      status: "archived",
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicProgramId: PROGRAM_ID, sequence: 1, name: "Level 1" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("POST archived level + archived program succeeds with 201", async () => {
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce({
      ...mockProgram,
      status: "archived",
    });
    mockAcademicLevelRepository.create.mockResolvedValueOnce({
      ...mockLevel,
      status: "archived",
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicProgramId: PROGRAM_ID, sequence: 1, name: "Level 1", status: "archived" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("archived");
    await app.close();
  });

  it("PATCH from archived to active while program archived returns 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    const archivedLevel = { ...mockLevel, status: "archived" as const };
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(archivedLevel);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce({
      ...mockProgram,
      status: "archived",
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "active" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("PATCH from active to archived while program archived succeeds with 200", async () => {
    const archivedProgram = { ...mockProgram, status: "archived" as const };
    const archivedLevel = { ...mockLevel, status: "active" as const };
    const updatedLevel = { ...mockLevel, status: "archived" as const };

    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(archivedLevel);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(archivedProgram);
    mockAcademicLevelRepository.update.mockResolvedValueOnce(updatedLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-levels/${LEVEL_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "archived" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("archived");
    await app.close();
  });
});

describe("Query validation", () => {
  it("GET with invalid academicProgramId returns 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-levels?academicProgramId=not-a-uuid",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });

  it("POST with invalid body returns 400 VALIDATION_ERROR", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { invalidField: true },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });
});

describe("Not found", () => {
  it("GET /:id with nonexistent ID returns 404", async () => {
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-levels/00000000-0000-0000-0000-000000000000",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_LEVEL_NOT_FOUND");
    expect(mockAcademicLevelRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "00000000-0000-0000-0000-000000000000",
      INSTITUTION_ID,
    );
    await app.close();
  });
});

describe("PG error mapping", () => {
  it("POST create with unique_violation (23505) returns 409 CONFLICT", async () => {
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.create.mockImplementationOnce(() => {
      const error = new Error("duplicate key value violates unique constraint") as Error & { code: string };
      error.code = "23505";
      throw error;
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-levels",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicProgramId: PROGRAM_ID, sequence: 1, name: "Level 1" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CONFLICT");
    await app.close();
  });
});
