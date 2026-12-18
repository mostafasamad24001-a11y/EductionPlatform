import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";
import { ContentItemNotFoundError, ContentOfferingNotFoundError } from "./content-errors.js";

const FAKE_SUPABASE_URL = "https://test-content.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OFFERING_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const CONTENT_ITEM_ID = "c4d5e6f7-a8b9-4c0d-1e2f-3a4b5c6d7e80";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const MEMBERSHIP_ID = "22334455-6677-8899-aabb-ccddeeff0011";

const {
  mockIdentityUser,
  mockGetDb,
  mockContentRepository,
  mockContentAttachmentRepository,
  mockContentStorageAdapter,
  mockContentReadHelpers,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockContentRepository: {
    lockOffering: vi.fn(),
    lockTeachingAssignment: vi.fn(),
    getContext: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  mockContentAttachmentRepository: {
    getForItem: vi.fn(),
    getAttachmentContextForItem: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    getById: vi.fn(),
  },
  mockContentStorageAdapter: {
    createSignedUploadUrl: vi.fn(),
    createSignedDownloadUrl: vi.fn(),
    statObject: vi.fn(),
    readObjectIntegrity: vi.fn(),
    deleteObject: vi.fn(),
    createObjectKey: vi.fn(),
  },
  mockContentReadHelpers: {
    assertOfferingAccessible: vi.fn(),
    assertStudentEnrolled: vi.fn(),
    loadAccessibleItem: vi.fn(),
    loadStudentAccessibleItem: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./content.repository.js", () => ({
  contentRepository: mockContentRepository,
}));

vi.mock("./content-attachment.repository.js", () => ({
  contentAttachmentRepository: mockContentAttachmentRepository,
}));

vi.mock("./content-storage.js", () => ({
  contentStorageAdapter: mockContentStorageAdapter,
}));

vi.mock("./content-read-helpers.js", () => mockContentReadHelpers);

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["content.read", "content.manage", "academics.manage"]),
  }),
}));

vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi.fn().mockImplementation((val: string) => val),
  resolveTenantContext: vi.fn().mockImplementation((_userId: string, institutionId: string) =>
    Promise.resolve({
      institution: { id: institutionId, name: "Test Institution", slug: "test-inst", enabledFeatures: ["announcements", "reports", "content"] },
      membership: { id: MEMBERSHIP_ID, status: "active" },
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

const mockManagerItem = {
  id: CONTENT_ITEM_ID,
  contentItemId: CONTENT_ITEM_ID,
  subjectOfferingId: OFFERING_ID,
  institutionId: INSTITUTION_ID,
  title: "Test Content",
  description: null,
  contentType: "file" as const,
  externalUrl: null,
  status: "draft" as const,
  createdByMembershipId: MEMBERSHIP_ID,
  updatedByMembershipId: MEMBERSHIP_ID,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
};

const ATTACHMENT_ID = "d5e6f7a8-b9c0-4d1e-2f3a-4b5c6d7e8f90";
const mockAttachmentCtx = {
  attachmentId: ATTACHMENT_ID,
  contentItemId: CONTENT_ITEM_ID,
  institutionId: INSTITUTION_ID,
  subjectOfferingId: OFFERING_ID,
  originalFilename: "test.pdf",
  mimeType: "application/pdf",
  byteSize: 1024,
  objectKey: `content/${INSTITUTION_ID}/${OFFERING_ID}/${CONTENT_ITEM_ID}/att-001.pdf`,
  storageState: "ready" as const,
  uploadExpiresAt: new Date("2026-01-02"),
  createdAt: new Date("2026-01-01"),
};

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
    execute: vi.fn().mockResolvedValue([]),
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockImplementation(() => Promise.resolve([])),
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
  mockContentReadHelpers.assertOfferingAccessible.mockResolvedValue(undefined);
  mockContentReadHelpers.assertStudentEnrolled.mockResolvedValue(undefined);
  mockContentReadHelpers.loadAccessibleItem.mockResolvedValue(mockManagerItem);
  mockContentReadHelpers.loadStudentAccessibleItem.mockResolvedValue(mockManagerItem);
  mockContentRepository.getContext.mockResolvedValue(mockManagerItem);
  mockContentRepository.lockOffering.mockResolvedValue({
    subjectOfferingId: OFFERING_ID, subjectName: "Math",
    cohortId: "cohort", cohortName: "A", termId: "term", termName: "Term 1",
    yearId: "year", yearName: "Year", offeringStatus: "active", subjectStatus: "active",
    termStatus: "active", yearStatus: "active", cohortStatus: "active", timezone: "UTC",
  });
  mockContentRepository.lockTeachingAssignment.mockResolvedValue({ id: "ta-001" });
  mockContentAttachmentRepository.getAttachmentContextForItem.mockResolvedValue(mockAttachmentCtx);
  mockContentAttachmentRepository.getForItem.mockResolvedValue({
    ...mockAttachmentCtx, id: "att-001", contentItemId: CONTENT_ITEM_ID, storageState: "ready",
  });
  mockContentStorageAdapter.createSignedDownloadUrl.mockResolvedValue({
    url: "https://storage.example.com/download", expiresAt: new Date(Date.now() + 900000).toISOString(),
  });
  mockContentStorageAdapter.statObject.mockResolvedValue({
    exists: true, byteSize: 1024, contentType: "application/pdf",
  });
  mockContentStorageAdapter.readObjectIntegrity.mockResolvedValue({
    sha256: "c".repeat(64), byteSize: 1024, contentType: "application/pdf",
    prefix: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]),
  });
  mockContentStorageAdapter.createObjectKey.mockReturnValue(
    `content/${INSTITUTION_ID}/${OFFERING_ID}/${CONTENT_ITEM_ID}/file.pdf`,
  );
  mockContentRepository.update.mockResolvedValue(undefined);
  mockContentRepository.create.mockResolvedValue(undefined);
  mockContentAttachmentRepository.create.mockResolvedValue(undefined);
  mockContentAttachmentRepository.getById.mockResolvedValue(mockAttachmentCtx);
});

afterEach(() => {
  clearTestJwksOverride();
});

describe("Content HTTP integration — Auth", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/content/student/offerings",
      headers: { "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
    await app.close();
  });
});

describe("Content HTTP integration — Student routes", () => {
  it("enrolled student sees published items", async () => {
    mockContentReadHelpers.assertStudentEnrolled.mockResolvedValue(undefined);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/student/offerings/${OFFERING_ID}/items?limit=20&offset=0`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });

  it("accepts safe, bounded resource search and type filters for enrolled students", async () => {
    mockContentReadHelpers.assertStudentEnrolled.mockResolvedValue(undefined);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/student/offerings/${OFFERING_ID}/items?limit=20&offset=20&contentType=file&q=lesson%25_!`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(200);
    expect(mockContentReadHelpers.assertStudentEnrolled).toHaveBeenCalledWith(
      INSTITUTION_ID,
      OFFERING_ID,
      MEMBERSHIP_ID,
    );
    await app.close();
  });

  it("rejects an empty resource-search term", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/student/offerings/${OFFERING_ID}/items?q=%20%20`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("non-enrolled student gets CONTENT_ITEM_NOT_FOUND", async () => {
    mockContentReadHelpers.loadStudentAccessibleItem.mockRejectedValue(
      new ContentItemNotFoundError(),
    );
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/student/items/${CONTENT_ITEM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("cross-tenant access returns CONTENT_ITEM_NOT_FOUND", async () => {
    mockContentReadHelpers.loadStudentAccessibleItem.mockRejectedValue(
      new ContentItemNotFoundError(),
    );
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/student/items/${CONTENT_ITEM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("download returns signed URL", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/student/items/${CONTENT_ITEM_ID}/download`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.url).toBeDefined();
    expect(body.data.originalFilename).toBe("test.pdf");
    expect(body.data.mimeType).toBe("application/pdf");
    expect(body.data.byteSize).toBe(1024);
    await app.close();
  });

  it("externalUrl exposed in student response", async () => {
    const urlItem = { ...mockManagerItem, externalUrl: "https://example.com/video.mp4", contentType: "url" as const };
    mockContentReadHelpers.loadStudentAccessibleItem.mockResolvedValue(urlItem);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/student/items/${CONTENT_ITEM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.externalUrl).toBe("https://example.com/video.mp4");
    await app.close();
  });
});

describe("Content HTTP integration — Management routes", () => {
  it("create draft file content returns ManagerContentItem", async () => {
    mockContentRepository.create.mockResolvedValue(CONTENT_ITEM_ID);
    mockContentRepository.getContext.mockResolvedValue(mockManagerItem);
    mockContentAttachmentRepository.getAttachmentContextForItem.mockResolvedValue(null);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/offerings/${OFFERING_ID}/items`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { title: "Lecture Notes", contentType: "file", subjectOfferingId: OFFERING_ID },
    });
    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.contentType).toBe("file");
    await app.close();
  });

  it("create draft url content returns ManagerContentItem", async () => {
    mockContentRepository.create.mockResolvedValue(CONTENT_ITEM_ID);
    const urlItem = { ...mockManagerItem, contentType: "url" as const, externalUrl: "https://example.com/v" };
    mockContentRepository.getContext.mockResolvedValue(urlItem);
    mockContentAttachmentRepository.getAttachmentContextForItem.mockResolvedValue(null);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/offerings/${OFFERING_ID}/items`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { title: "Video", contentType: "url", externalUrl: "https://example.com/v", subjectOfferingId: OFFERING_ID },
    });
    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.contentType).toBe("url");
    await app.close();
  });

  it("create with http URL returns Zod rejection", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/offerings/${OFFERING_ID}/items`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { title: "Bad URL", contentType: "url", externalUrl: "http://insecure.com/v", subjectOfferingId: OFFERING_ID },
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(response.statusCode).toBeLessThan(500);
    await app.close();
  });

  it("patch title returns ManagerContentItem", async () => {
    const patched = { ...mockManagerItem, title: "Updated Title" };
    mockContentRepository.getContext.mockResolvedValue(patched);
    mockContentAttachmentRepository.getAttachmentContextForItem.mockResolvedValue(null);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { title: "Updated Title" },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.title).toBe("Updated Title");
    await app.close();
  });

  it("patch description to null", async () => {
    mockContentRepository.getContext.mockResolvedValue({ ...mockManagerItem, description: null });
    mockContentAttachmentRepository.getAttachmentContextForItem.mockResolvedValue(null);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { description: null },
    });
    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("patch externalUrl when published → CONTENT_URL_IMMUTABLE", async () => {
    const published = { ...mockManagerItem, status: "published" as const, contentType: "url" as const };
    mockContentRepository.getContext.mockResolvedValue(published);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { externalUrl: "https://new.com/v" },
    });
    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CONTENT_URL_IMMUTABLE");
    await app.close();
  });

  it("publish with file + no attachment → CONTENT_ITEM_STATE_INVALID", async () => {
    const draft = { ...mockManagerItem, contentType: "file" as const, status: "draft" as const };
    mockContentRepository.getContext.mockResolvedValue(draft);
    mockContentAttachmentRepository.getForItem.mockResolvedValue(null);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}/publish`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {},
    });
    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CONTENT_ITEM_STATE_INVALID");
    await app.close();
  });

  it("publish with file + ready attachment → success", async () => {
    const draft = { ...mockManagerItem, contentType: "file" as const, status: "draft" as const };
    const published = { ...draft, status: "published" as const };
    mockContentRepository.getContext.mockResolvedValueOnce(draft).mockResolvedValueOnce(published);
    mockContentAttachmentRepository.getForItem.mockResolvedValue({
      ...mockAttachmentCtx, id: "att-001", contentItemId: CONTENT_ITEM_ID, storageState: "ready",
    });
    mockContentAttachmentRepository.getAttachmentContextForItem.mockResolvedValue(mockAttachmentCtx);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}/publish`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {},
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.status).toBe("published");
    await app.close();
  });

  it("archive from draft → success", async () => {
    const draft = { ...mockManagerItem, status: "draft" as const };
    const archived = { ...draft, status: "archived" as const };
    mockContentRepository.getContext.mockResolvedValueOnce(draft).mockResolvedValueOnce(archived);
    mockContentAttachmentRepository.getForItem.mockResolvedValue(null);
    mockContentAttachmentRepository.getAttachmentContextForItem.mockResolvedValue(null);
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}/archive`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {},
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.status).toBe("archived");
    await app.close();
  });

  it("archive with pending_upload → cleanup_pending", async () => {
    const draft = { ...mockManagerItem, status: "draft" as const };
    const archived = { ...draft, status: "archived" as const };
    mockContentRepository.getContext.mockResolvedValueOnce(draft).mockResolvedValueOnce(archived);
    mockContentAttachmentRepository.getForItem.mockResolvedValue({
      ...mockAttachmentCtx, id: "att-001", storageState: "pending_upload",
    });
    mockContentAttachmentRepository.getAttachmentContextForItem.mockResolvedValue({
      ...mockAttachmentCtx, storageState: "cleanup_pending",
    });
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}/archive`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {},
    });
    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("confirm after archive → CONTENT_ITEM_STATE_INVALID", async () => {
    const archived = { ...mockManagerItem, status: "archived" as const };
    mockContentRepository.getContext.mockResolvedValue(archived);
    mockContentAttachmentRepository.getForItem.mockResolvedValue({
      ...mockAttachmentCtx, storageState: "pending_upload",
      uploadExpiresAt: new Date(Date.now() + 7200000),
    });
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}/attachment/confirm`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {},
    });
    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CONTENT_ITEM_STATE_INVALID");
    await app.close();
  });

  it("expired reservation confirm → CONTENT_UPLOAD_EXPIRED", async () => {
    const draft = { ...mockManagerItem, status: "draft" as const };
    mockContentRepository.getContext.mockResolvedValue(draft);
    mockContentAttachmentRepository.getForItem.mockResolvedValue({
      ...mockAttachmentCtx, storageState: "pending_upload",
      uploadExpiresAt: new Date(Date.now() - 10000),
    });
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}/attachment/confirm`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {},
    });
    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CONTENT_UPLOAD_EXPIRED");
    await app.close();
  });

  it("management download outside TA/broad → NOT_FOUND", async () => {
    mockContentReadHelpers.loadAccessibleItem.mockRejectedValue(
      new ContentItemNotFoundError(),
    );
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/management/items/${CONTENT_ITEM_ID}/download`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("management offerings pagination", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/content/management/offerings?limit=5&offset=0",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data).toHaveProperty("offerings");
    await app.close();
  });

  it("content.manage + no TA + not broad → CONTENT_OFFERING_NOT_FOUND", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["content.manage"]),
    });
    mockContentReadHelpers.assertOfferingAccessible.mockRejectedValue(
      new ContentOfferingNotFoundError(),
    );
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/content/management/offerings/${OFFERING_ID}/items?limit=20&offset=0`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CONTENT_OFFERING_NOT_FOUND");
    await app.close();
  });
});
