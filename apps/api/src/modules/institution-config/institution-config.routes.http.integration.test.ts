import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import * as jose from "jose";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../../auth/jwt-verify.js";
import {
  ConfigVersionConflictError,
  InstitutionConfigNotFoundError,
} from "../../lib/errors/app-errors.js";

const FAKE_SUPABASE_URL = "https://test-institution-config.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";

const { mockConfigService, mockIdentityUser, mockGetDb, mockAuthorization } =
  vi.hoisted(() => ({
    mockConfigService: {
      getConfig: vi.fn(),
      getEffectiveSettings: vi.fn(),
      updateConfig: vi.fn(),
    },
    mockIdentityUser: { current: null as Record<string, unknown> | null },
    mockGetDb: vi.fn(),
    mockAuthorization: {
      current: {
        roles: ["admin"] as string[],
        permissions: new Set<string>(["institutions.manage"]),
      },
    },
  }));

vi.mock("./institution-config.service.js", () => ({
  institutionConfigService: mockConfigService,
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi
    .fn()
    .mockImplementation(() => Promise.resolve(mockAuthorization.current)),
}));

vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi
    .fn()
    .mockImplementation((val: string | undefined) => val ?? INSTITUTION_ID),
  resolveTenantContext: vi
    .fn()
    .mockImplementation((_userId: string, institutionId: string) =>
      Promise.resolve({
        institution: { id: institutionId ?? INSTITUTION_ID, name: "Test School", slug: "test-school" },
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

async function createTestJwt(
  overrides: Partial<{ sub: string; email: string }> = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: overrides.sub ?? USER_ID,
    email: overrides.email ?? "admin@test.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
  };
  return new jose.SignJWT(payload)
    .setProtectedHeader({
      alg: "ES256",
      kid: "test-key-institution-config-001",
    })
    .sign(testPrivateKey);
}

const configRow = {
  institutionId: INSTITUTION_ID,
  version: 1,
  general: { summary: null },
  academic: { defaultAcademicYearId: null },
  localization: {
    timezone: "Asia/Baghdad",
    defaultLocale: "en" as const,
    supportedLocales: ["en", "ar"] as ("en" | "ar")[],
    direction: "ltr" as const,
    weekStartDay: 1,
  },
  branding: { primaryColor: null, secondaryColor: null, logo: null },
  features: {
    enabled: ["announcements", "reports", "content"] as (
      | "announcements"
      | "reports"
      | "content"
    )[],
  },
  communication: { supportEmail: null, supportUrl: null },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("Institution Configuration HTTP Integration", () => {
  let app: Awaited<ReturnType<typeof import("../../app.js").buildApp>>;
  let adminHeaders: Record<string, string>;
  let teacherHeaders: Record<string, string>;

  beforeEach(async () => {
    vi.clearAllMocks();

    mockAuthorization.current = {
      roles: ["admin"],
      permissions: new Set<string>(["institutions.manage"]),
    };

    mockIdentityUser.current = {
      id: USER_ID,
      authUserId: USER_ID,
      email: "admin@test.com",
      displayName: "Test Admin",
      firstName: "Test",
      lastName: "Admin",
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
      then: vi
        .fn()
        .mockImplementation((resolve: (value: unknown[]) => void) =>
          resolve([]),
        ),
      transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({})),
    });

    const { buildApp } = await import("../../app.js");
    app = await buildApp();
    await app.ready();

    const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
    testPrivateKey = privateKey;
    const jwks = await createTestJwks(
      publicKey,
      "test-key-institution-config-001",
    );
    setTestJwksOverride(jwks);

    const adminToken = await createTestJwt({ email: "admin@test.com" });
    adminHeaders = { authorization: `Bearer ${adminToken}` };
    const teacherToken = await createTestJwt({ email: "teacher@test.com" });
    teacherHeaders = { authorization: `Bearer ${teacherToken}` };
  });

  afterAll(async () => {
    clearTestJwksOverride();
    if (app) await app.close();
  });

  it("GET returns the tenant configuration aggregate", async () => {
    mockConfigService.getConfig.mockResolvedValue(configRow);

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/institution-config",
      headers: { ...adminHeaders, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true, data: configRow });
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(mockConfigService.getConfig).toHaveBeenCalledWith(INSTITUTION_ID);
  });

  it("GET is forbidden for principals without institutions.manage", async () => {
    mockAuthorization.current = {
      roles: ["teacher"],
      permissions: new Set<string>(["institutions.read"]),
    };

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/institution-config",
      headers: { ...teacherHeaders, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBeDefined();
    expect(mockConfigService.getConfig).not.toHaveBeenCalled();
  });

  it("GET returns 404 when the aggregate is missing", async () => {
    mockConfigService.getConfig.mockRejectedValue(
      new InstitutionConfigNotFoundError(),
    );

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/institution-config",
      headers: { ...adminHeaders, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("INSTITUTION_CONFIG_NOT_FOUND");
  });

  it("PATCH returns 400 with the canonical validation envelope when expectedVersion is missing", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/institution-config",
      headers: {
        ...adminHeaders,
        "x-institution-id": INSTITUTION_ID,
        "content-type": "application/json",
      },
      payload: { weekStartDay: 6 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
    expect(mockConfigService.updateConfig).not.toHaveBeenCalled();
  });

  it("PATCH returns 400 for an unknown field (strict contract)", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/institution-config",
      headers: {
        ...adminHeaders,
        "x-institution-id": INSTITUTION_ID,
        "content-type": "application/json",
      },
      payload: { expectedVersion: 1, tenantThemeId: "tenant_1" },
    });

    expect(response.statusCode).toBe(400);
    expect(mockConfigService.updateConfig).not.toHaveBeenCalled();
  });

  it("PATCH returns 400 for a non-IANA timezone", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/institution-config",
      headers: {
        ...adminHeaders,
        "x-institution-id": INSTITUTION_ID,
        "content-type": "application/json",
      },
      payload: { expectedVersion: 1, timezone: "GMT+3" },
    });

    expect(response.statusCode).toBe(400);
    expect(mockConfigService.updateConfig).not.toHaveBeenCalled();
  });

  it("PATCH maps a version conflict to 409 CONFIG_VERSION_CONFLICT", async () => {
    mockConfigService.updateConfig.mockRejectedValue(
      new ConfigVersionConflictError(),
    );

    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/institution-config",
      headers: {
        ...adminHeaders,
        "x-institution-id": INSTITUTION_ID,
        "content-type": "application/json",
      },
      payload: { expectedVersion: 7, weekStartDay: 6 },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe("CONFIG_VERSION_CONFLICT");
  });

  it("PATCH succeeds and forwards the body to the domain service", async () => {
    const updated = {
      ...configRow,
      version: 2,
      localization: { ...configRow.localization, weekStartDay: 6 },
    };
    mockConfigService.updateConfig.mockResolvedValue(updated);

    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/institution-config",
      headers: {
        ...adminHeaders,
        "x-institution-id": INSTITUTION_ID,
        "content-type": "application/json",
      },
      payload: { expectedVersion: 1, weekStartDay: 6 },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.version).toBe(2);
    expect(mockConfigService.updateConfig).toHaveBeenCalledWith(
      INSTITUTION_ID,
      expect.objectContaining({ expectedVersion: 1, weekStartDay: 6 }),
      expect.objectContaining({ institutionId: INSTITUTION_ID }),
    );
  });

  // -------------------------------------------------------------------------
  // Member-safe effective settings (Phase 3, Prompt 8)
  // -------------------------------------------------------------------------

  const effectiveSettings = {
    institutionId: INSTITUTION_ID,
    timezone: "Asia/Baghdad",
    defaultLocale: "en" as const,
    supportedLocales: ["en", "ar"] as ("en" | "ar")[],
    weekStartDay: 1,
    defaultAcademicYearId: null as string | null,
    supportEmail: "help@school.test",
    supportUrl: "https://help.school.test",
  };

  it("GET /effective returns exactly the member-safe projection", async () => {
    mockConfigService.getEffectiveSettings.mockResolvedValue(effectiveSettings);

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/institution-config/effective",
      headers: { ...adminHeaders, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data).toEqual(effectiveSettings);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(mockConfigService.getEffectiveSettings).toHaveBeenCalledWith(
      INSTITUTION_ID,
    );

    // Deny by default: an exact allow-list, never a projected aggregate.
    expect(Object.keys(body.data).sort()).toEqual(
      [
        "defaultAcademicYearId",
        "defaultLocale",
        "institutionId",
        "supportEmail",
        "supportUrl",
        "supportedLocales",
        "timezone",
        "weekStartDay",
      ].sort(),
    );
    for (const banned of [
      "version",
      "summary",
      "branding",
      "features",
      "general",
      "academic",
      "localization",
      "communication",
      "createdAt",
      "updatedAt",
      "enabledFeatures",
      "logo",
      "primaryColor",
      "institutionName",
    ]) {
      expect(banned in body.data).toBe(false);
    }
  });

  it("GET /effective is readable without institutions.manage", async () => {
    mockConfigService.getEffectiveSettings.mockResolvedValue(effectiveSettings);
    mockAuthorization.current = {
      roles: ["student"],
      permissions: new Set<string>(["academics.read"]),
    };

    const member = await app.inject({
      method: "GET",
      url: "/api/v1/institution-config/effective",
      headers: { ...teacherHeaders, "x-institution-id": INSTITUTION_ID },
    });
    expect(member.statusCode).toBe(200);
    expect(member.json().data.timezone).toBe("Asia/Baghdad");

    // The aggregate stays admin-only for the very same principal.
    const adminOnly = await app.inject({
      method: "GET",
      url: "/api/v1/institution-config",
      headers: { ...teacherHeaders, "x-institution-id": INSTITUTION_ID },
    });
    expect(adminOnly.statusCode).toBe(403);
    expect(mockConfigService.getConfig).not.toHaveBeenCalled();
  });

  it("GET /effective requires an authenticated identity", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/institution-config/effective",
      headers: { "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(401);
    expect(mockConfigService.getEffectiveSettings).not.toHaveBeenCalled();
  });

  it("GET /effective maps a missing tenant configuration to 404", async () => {
    mockConfigService.getEffectiveSettings.mockRejectedValue(
      new InstitutionConfigNotFoundError(),
    );

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/institution-config/effective",
      headers: { ...adminHeaders, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("INSTITUTION_CONFIG_NOT_FOUND");
  });
});
