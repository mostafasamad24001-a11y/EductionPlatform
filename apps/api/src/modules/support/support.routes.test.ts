import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

const caseService = vi.hoisted(() => ({
  create: vi.fn(),
  listOwn: vi.fn(),
  getOwnDetail: vi.fn(),
  getTimeline: vi.fn(),
  addReply: vi.fn(),
  attachmentAccess: vi.fn(),
}));
const staffService = vi.hoisted(() => ({
  listCases: vi.fn(),
  getQueueCounts: vi.fn(),
  getTimeline: vi.fn(),
  getCaseDetail: vi.fn(),
  addPublicReply: vi.fn(),
  addInternalNote: vi.fn(),
  applyStatusAction: vi.fn(),
  attachmentAccess: vi.fn(),
}));
const attachmentsService = vi.hoisted(() => ({ reserve: vi.fn() }));
const permission = vi.hoisted(() => vi.fn((_key: string) => vi.fn(async () => undefined)));

vi.mock("./support-case.service.js", () => ({ supportCaseService: caseService }));
vi.mock("./support-staff.service.js", () => ({ supportStaffService: staffService }));
vi.mock("./support-attachments.service.js", () => ({
  supportAttachmentsService: attachmentsService,
}));
vi.mock("../../authorization/require-identity.js", () => ({
  requireIdentity: vi.fn(async () => undefined),
}));
vi.mock("../../authorization/require-tenant.js", () => ({
  requireTenant: vi.fn(async (request: Record<string, unknown>) => {
    request.tenant = {
      institution: { id: "11111111-1111-4111-8111-111111111111" },
      membership: { id: "22222222-2222-4222-8222-222222222222" },
    };
  }),
}));
vi.mock("../../authorization/require-authorization.js", () => ({
  requireAuthorization: vi.fn(async (request: Record<string, unknown>) => {
    request.authorization = {
      permissions: new Set(["support.cases.create", "support.cases.manage"]),
      roles: ["admin"],
    };
  }),
}));
vi.mock("../../authorization/require-permission.js", () => ({ requirePermission: permission }));

const { supportRequesterRoutes } = await import("./support-requester.routes.js");
const requesterPermissionKeys = permission.mock.calls.map((call) => call[0]);
const { supportStaffRoutes } = await import("./support-staff.routes.js");
const staffPermissionKeys = permission.mock.calls
  .slice(requesterPermissionKeys.length)
  .map((call) => call[0]);

/**
 * Support V2 route wiring + HTTP contract tests (Phase 8, Prompt 7).
 *
 * Guards are mocked, services are mocked: this file proves the frozen route
 * surface, the permission-to-module wiring (create vs manage), the strict
 * request contracts at the HTTP edge and the `{ success, data }` envelopes —
 * without a database.
 */

const INST = "11111111-1111-4111-8111-111111111111";
const MEM = "22222222-2222-4222-8222-222222222222";
const CASE_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const REQUESTER_MEM = "44444444-4444-4444-8444-444444444444";
const MSG_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STAFF_MSG_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ATT_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const HIST_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const now = "2026-09-01T00:00:00.000Z";

const ACTOR = {
  institutionId: INST,
  actorMembershipId: MEM,
  actorDisplayName: null,
  actorRoles: ["admin"],
};

const requesterAuthor = {
  membershipId: REQUESTER_MEM,
  displayName: "Requester One",
  kind: "requester",
} as const;
const staffAuthor = { membershipId: MEM, displayName: "Support One", kind: "support" } as const;

const requesterSummary = {
  id: CASE_ID,
  caseNumber: "SC-000042",
  subject: "Cannot upload my assignment file",
  status: "open",
  version: 1,
  createdAt: now,
  lastActivityAt: now,
};
const requesterMessage = {
  id: MSG_ID,
  author: requesterAuthor,
  body: "The upload fails at 99 percent.",
  createdAt: now,
  attachments: [],
};
const historyEntry = {
  id: HIST_ID,
  fromStatus: null,
  toStatus: "open",
  actor: requesterAuthor,
  occurredAt: now,
};
const requesterDetail = {
  ...requesterSummary,
  resolvedAt: null,
  closedAt: null,
  messages: [requesterMessage],
  statusHistory: [historyEntry],
};
const requesterList = { items: [requesterSummary], limit: 20, offset: 0, hasMore: false };
const staffSummary = {
  ...requesterSummary,
  requester: { membershipId: REQUESTER_MEM, displayName: "Requester One" },
};
const staffDetail = {
  ...staffSummary,
  resolvedAt: null,
  closedAt: null,
  messages: [
    { ...requesterMessage, visibility: "public" },
    {
      id: STAFF_MSG_ID,
      author: staffAuthor,
      body: "Internal working note.",
      createdAt: now,
      attachments: [],
      visibility: "internal",
    },
  ],
  statusHistory: [historyEntry],
};
const staffList = { items: [staffSummary], limit: 20, offset: 0, hasMore: false };
const publicStaffMessage = {
  ...requesterMessage,
  id: STAFF_MSG_ID,
  author: staffAuthor,
  body: "We are looking into it.",
  visibility: "public",
};
const internalStaffMessage = { ...publicStaffMessage, body: "Internal note.", visibility: "internal" };
const reservation = {
  objectKey: `institutions/${INST}/staging/abc`,
  uploadUrl: "https://storage.local/write/abc",
  uploadExpiresAt: now,
  requiredHeaders: { "content-type": "application/pdf" },
};
const access = {
  id: ATT_ID,
  originalFilename: "notes.pdf",
  contentType: "application/pdf",
  byteSize: 2048,
  createdAt: now,
  url: "https://storage.local/read/abc",
  expiresAt: now,
};

const queueCounts = {
  open: 3,
  in_progress: 1,
  resolved: 2,
  closed: 4,
  total: 10,
};
const createdEvent = {
  id: CASE_ID,
  type: "case_created",
  occurredAt: now,
  actor: requesterAuthor,
};
const messageEvent = {
  id: MSG_ID,
  type: "message",
  occurredAt: now,
  actor: requesterAuthor,
  body: "The upload fails at 99 percent.",
  attachments: [],
};
const internalNoteEvent = {
  id: STAFF_MSG_ID,
  type: "internal_note",
  occurredAt: now,
  actor: staffAuthor,
  body: "Internal working note.",
  attachments: [],
};
const statusEvent = {
  id: HIST_ID,
  type: "status_changed",
  occurredAt: now,
  actor: staffAuthor,
  fromStatus: "open",
  toStatus: "resolved",
};
const requesterTimeline = {
  items: [createdEvent, messageEvent, statusEvent],
  limit: 20,
  offset: 0,
  hasMore: false,
};
const staffTimeline = {
  items: [createdEvent, messageEvent, internalNoteEvent, statusEvent],
  limit: 20,
  offset: 0,
  hasMore: false,
};

type RoutePlugin = (app: FastifyInstance) => Promise<void>;

function prepare(instance: FastifyInstance): void {
  instance.setErrorHandler((error, _req, reply) => {
    let status = 500;
    if (error instanceof ZodError) {
      status = 400;
    } else if (typeof error === "object" && error !== null && "statusCode" in error) {
      const code = (error as { statusCode?: unknown }).statusCode;
      if (typeof code === "number") status = code;
    }
    return reply.status(status).send();
  });
  instance.decorate("applyRateLimitPolicy", (_policy: string) => async () => undefined);
}

async function supportApp(plugin: RoutePlugin): Promise<FastifyInstance> {
  const instance = Fastify({ logger: false });
  prepare(instance);
  await instance.register(plugin);
  await instance.ready();
  return instance;
}

const requesterApp = () => supportApp(supportRequesterRoutes);
const staffApp = () => supportApp(supportStaffRoutes);

async function collectRoutes(plugin: RoutePlugin): Promise<string[]> {
  const instance = Fastify({ logger: false });
  instance.decorate("applyRateLimitPolicy", (_policy: string) => async () => undefined);
  const routes: string[] = [];
  instance.addHook("onRoute", (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) {
      if (method === "HEAD") continue;
      routes.push(`${method} ${route.url}`);
    }
  });
  await instance.register(plugin);
  await instance.ready();
  await instance.close();
  return [...new Set(routes)].sort();
}

const REQUESTER_ROUTES = [
  "GET /api/v1/support/cases",
  "GET /api/v1/support/cases/:caseId",
  "GET /api/v1/support/cases/:caseId/messages/:messageId/attachments/:attachmentId/access",
  "GET /api/v1/support/cases/:caseId/timeline",
  "POST /api/v1/support/attachment-reservations",
  "POST /api/v1/support/cases",
  "POST /api/v1/support/cases/:caseId/replies",
].sort();

const STAFF_ROUTES = [
  "GET /api/v1/support/manage",
  "GET /api/v1/support/manage/:caseId",
  "GET /api/v1/support/manage/:caseId/messages/:messageId/attachments/:attachmentId/access",
  "GET /api/v1/support/manage/:caseId/timeline",
  "GET /api/v1/support/manage/counts",
  "POST /api/v1/support/manage/:caseId/internal-notes",
  "POST /api/v1/support/manage/:caseId/replies",
  "POST /api/v1/support/manage/:caseId/status-actions",
].sort();

const FORBIDDEN_FRAGMENTS = [
  "/crm",
  "/sla",
  "/tickets",
  "/zendesk",
  "/freshdesk",
  "/escalation",
  "/live-chat",
  "/api/v1/support/queue",
];

afterEach(() => vi.clearAllMocks());

describe("support route surface contract", () => {
  it("registers exactly 7 requester routes with no staff-only fragments", async () => {
    const routes = await collectRoutes(supportRequesterRoutes);
    expect(routes).toEqual(REQUESTER_ROUTES);
    expect(routes).toHaveLength(7);
    const joined = routes.join("\n");
    expect(joined).not.toContain("/manage");
    expect(joined).not.toContain("internal-notes");
    expect(joined).not.toContain("status-actions");
    for (const fragment of FORBIDDEN_FRAGMENTS) expect(joined).not.toContain(fragment);
  });

  it("registers exactly 8 staff routes with no requester-only fragments", async () => {
    const routes = await collectRoutes(supportStaffRoutes);
    expect(routes).toEqual(STAFF_ROUTES);
    expect(routes).toHaveLength(8);
    const joined = routes.join("\n");
    expect(joined).not.toContain("attachment-reservations");
    for (const fragment of FORBIDDEN_FRAGMENTS) expect(joined).not.toContain(fragment);
  });

  it("exposes exactly 15 support routes in total", async () => {
    const requester = await collectRoutes(supportRequesterRoutes);
    const staff = await collectRoutes(supportStaffRoutes);
    expect([...requester, ...staff]).toHaveLength(15);
  });

  it("wires support.cases.create to the requester module and manage to staff", () => {
    expect(requesterPermissionKeys).toEqual(["support.cases.create"]);
    expect(staffPermissionKeys).toEqual(["support.cases.manage"]);
  });
});

describe("requester support HTTP contracts", () => {
  it("creates a case with the success envelope, no-store header and server-derived actor", async () => {
    caseService.create.mockResolvedValue(requesterDetail);
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "POST",
      url: "/api/v1/support/cases",
      payload: { subject: "Cannot upload my assignment file", message: "The upload fails." },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store, max-age=0");
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.caseNumber).toBe("SC-000042");
    expect(caseService.create).toHaveBeenCalledWith(
      INST,
      { subject: "Cannot upload my assignment file", message: "The upload fails." },
      ACTOR,
    );
  });

  it("rejects case creation without a subject and never reaches the service", async () => {
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "POST",
      url: "/api/v1/support/cases",
      payload: { message: "The upload fails." },
    });
    expect(res.statusCode).toBe(400);
    expect(caseService.create).not.toHaveBeenCalled();
  });

  it("lists the caller's own cases with pagination defaults and status filter", async () => {
    caseService.listOwn.mockResolvedValue(requesterList);
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "GET",
      url: "/api/v1/support/cases",
      query: { status: "open" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store, max-age=0");
    expect(res.json().data.items).toHaveLength(1);
    expect(caseService.listOwn).toHaveBeenCalledWith(
      INST,
      MEM,
      expect.objectContaining({ limit: 20, offset: 0, status: "open" }),
    );
  });

  it("rejects an unknown status filter at the HTTP edge", async () => {
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "GET",
      url: "/api/v1/support/cases",
      query: { status: "archived" },
    });
    expect(res.statusCode).toBe(400);
    expect(caseService.listOwn).not.toHaveBeenCalled();
  });

  it("reads own case detail and never echoes a visibility field", async () => {
    caseService.getOwnDetail.mockResolvedValue(requesterDetail);
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "GET",
      url: `/api/v1/support/cases/${CASE_ID}`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store, max-age=0");
    expect(res.body).not.toContain('"visibility"');
    expect(caseService.getOwnDetail).toHaveBeenCalledWith(INST, MEM, CASE_ID);
  });

  it("rejects a non-uuid case id and never reaches the service", async () => {
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "GET",
      url: "/api/v1/support/cases/not-a-uuid",
    });
    expect(res.statusCode).toBe(400);
    expect(caseService.getOwnDetail).not.toHaveBeenCalled();
  });

  it("appends a requester reply through the server-derived owner", async () => {
    caseService.addReply.mockResolvedValue(requesterMessage);
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "POST",
      url: `/api/v1/support/cases/${CASE_ID}/replies`,
      payload: { message: "Any update on my case?" },
    });
    expect(res.statusCode).toBe(200);
    expect(caseService.addReply).toHaveBeenCalledWith(
      INST,
      MEM,
      CASE_ID,
      { message: "Any update on my case?" },
      ACTOR,
    );
  });

  it("rejects a reply without a message body", async () => {
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "POST",
      url: `/api/v1/support/cases/${CASE_ID}/replies`,
      payload: {},
    });
    expect(res.statusCode).toBe(400);
    expect(caseService.addReply).not.toHaveBeenCalled();
  });

  it("reserves a staged attachment slot under the caller's institution", async () => {
    attachmentsService.reserve.mockResolvedValue(reservation);
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "POST",
      url: "/api/v1/support/attachment-reservations",
      payload: { originalFilename: "notes.pdf", contentType: "application/pdf", byteSize: 2048 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.uploadUrl).toContain("https://");
    expect(attachmentsService.reserve).toHaveBeenCalledWith(INST, {
      originalFilename: "notes.pdf",
      contentType: "application/pdf",
      byteSize: 2048,
    });
  });

  it("rejects an oversized attachment reservation", async () => {
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "POST",
      url: "/api/v1/support/attachment-reservations",
      payload: {
        originalFilename: "huge.bin",
        contentType: "application/pdf",
        byteSize: 6 * 1024 * 1024,
      },
    });
    expect(res.statusCode).toBe(400);
    expect(attachmentsService.reserve).not.toHaveBeenCalled();
  });

  it("serves a requester attachment access capability", async () => {
    caseService.attachmentAccess.mockResolvedValue(access);
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "GET",
      url: `/api/v1/support/cases/${CASE_ID}/messages/${MSG_ID}/attachments/${ATT_ID}/access`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store, max-age=0");
    expect(caseService.attachmentAccess).toHaveBeenCalledWith(
      INST,
      MEM,
      CASE_ID,
      MSG_ID,
      ATT_ID,
      ACTOR,
    );
  });
});

describe("staff support HTTP contracts", () => {
  it("lists the institutional queue with status filter", async () => {
    staffService.listCases.mockResolvedValue(staffList);
    const instance = await staffApp();
    const res = await instance.inject({
      method: "GET",
      url: "/api/v1/support/manage",
      query: { status: "open" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items[0].requester.displayName).toBe("Requester One");
    expect(staffService.listCases).toHaveBeenCalledWith(
      INST,
      expect.objectContaining({ limit: 20, offset: 0, status: "open" }),
    );
  });

  it("reads staff detail including internal notes with explicit visibility", async () => {
    staffService.getCaseDetail.mockResolvedValue(staffDetail);
    const instance = await staffApp();
    const res = await instance.inject({
      method: "GET",
      url: `/api/v1/support/manage/${CASE_ID}`,
    });
    expect(res.statusCode).toBe(200);
    const messages = res.json().data.messages as Array<{ visibility: string }>;
    expect(messages).toHaveLength(2);
    expect(messages[1]?.visibility).toBe("internal");
    expect(staffService.getCaseDetail).toHaveBeenCalledWith(INST, CASE_ID);
  });

  it("posts a public reply with no visibility knob in the request", async () => {
    staffService.addPublicReply.mockResolvedValue(publicStaffMessage);
    const instance = await staffApp();
    const res = await instance.inject({
      method: "POST",
      url: `/api/v1/support/manage/${CASE_ID}/replies`,
      payload: { message: "We are looking into it." },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.visibility).toBe("public");
    expect(staffService.addPublicReply).toHaveBeenCalledWith(
      INST,
      CASE_ID,
      { message: "We are looking into it." },
      ACTOR,
    );
  });

  it("posts an internal note through the separate note route", async () => {
    staffService.addInternalNote.mockResolvedValue(internalStaffMessage);
    const instance = await staffApp();
    const res = await instance.inject({
      method: "POST",
      url: `/api/v1/support/manage/${CASE_ID}/internal-notes`,
      payload: { note: "Internal note." },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.visibility).toBe("internal");
    expect(staffService.addInternalNote).toHaveBeenCalledWith(
      INST,
      CASE_ID,
      { note: "Internal note." },
      ACTOR,
    );
  });

  it("applies a status action with compare-and-swap version", async () => {
    staffService.applyStatusAction.mockResolvedValue({
      ...staffDetail,
      status: "resolved",
      version: 4,
      resolvedAt: now,
    });
    const instance = await staffApp();
    const res = await instance.inject({
      method: "POST",
      url: `/api/v1/support/manage/${CASE_ID}/status-actions`,
      payload: { action: "resolve", expectedVersion: 3 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe("resolved");
    expect(staffService.applyStatusAction).toHaveBeenCalledWith(
      INST,
      CASE_ID,
      "resolve",
      3,
      ACTOR,
    );
  });

  it("rejects an unknown status action", async () => {
    const instance = await staffApp();
    const res = await instance.inject({
      method: "POST",
      url: `/api/v1/support/manage/${CASE_ID}/status-actions`,
      payload: { action: "delete", expectedVersion: 3 },
    });
    expect(res.statusCode).toBe(400);
    expect(staffService.applyStatusAction).not.toHaveBeenCalled();
  });

  it("rejects a status action without expectedVersion", async () => {
    const instance = await staffApp();
    const res = await instance.inject({
      method: "POST",
      url: `/api/v1/support/manage/${CASE_ID}/status-actions`,
      payload: { action: "resolve" },
    });
    expect(res.statusCode).toBe(400);
    expect(staffService.applyStatusAction).not.toHaveBeenCalled();
  });

  it("serves a staff attachment access capability", async () => {
    staffService.attachmentAccess.mockResolvedValue(access);
    const instance = await staffApp();
    const res = await instance.inject({
      method: "GET",
      url: `/api/v1/support/manage/${CASE_ID}/messages/${STAFF_MSG_ID}/attachments/${ATT_ID}/access`,
    });
    expect(res.statusCode).toBe(200);
    expect(staffService.attachmentAccess).toHaveBeenCalledWith(
      INST,
      CASE_ID,
      STAFF_MSG_ID,
      ATT_ID,
      ACTOR,
    );
  });
});

describe("support operations surface (Prompt 8)", () => {
  it("serves server-computed queue counts with the manage permission and no-store", async () => {
    staffService.getQueueCounts.mockResolvedValue(queueCounts);
    const instance = await staffApp();
    const res = await instance.inject({
      method: "GET",
      url: "/api/v1/support/manage/counts",
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store, max-age=0");
    expect(res.json().data).toEqual(queueCounts);
    expect(staffService.getQueueCounts).toHaveBeenCalledWith(INST);
  });

  it("serves the staff timeline (internal notes present) with defaults", async () => {
    staffService.getTimeline.mockResolvedValue(staffTimeline);
    const instance = await staffApp();
    const res = await instance.inject({
      method: "GET",
      url: `/api/v1/support/manage/${CASE_ID}/timeline`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("private, no-store, max-age=0");
    const items = res.json().data.items as Array<{ type: string }>;
    expect(items.some((e) => e.type === "internal_note")).toBe(true);
    expect(staffService.getTimeline).toHaveBeenCalledWith(INST, CASE_ID, 20, 0);
  });

  it("serves the requester timeline with ownership (membership) scope", async () => {
    caseService.getTimeline.mockResolvedValue(requesterTimeline);
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "GET",
      url: `/api/v1/support/cases/${CASE_ID}/timeline`,
      query: { limit: "10", offset: "5" },
    });
    expect(res.statusCode).toBe(200);
    const items = res.json().data.items as Array<{ type: string }>;
    expect(items.some((e) => e.type === "internal_note")).toBe(false);
    expect(caseService.getTimeline).toHaveBeenCalledWith(INST, MEM, CASE_ID, 10, 5);
  });

  it("rejects an out-of-range timeline limit before reaching the service", async () => {
    const instance = await requesterApp();
    const res = await instance.inject({
      method: "GET",
      url: `/api/v1/support/cases/${CASE_ID}/timeline`,
      query: { limit: "500" },
    });
    expect(res.statusCode).toBe(400);
    expect(caseService.getTimeline).not.toHaveBeenCalled();
  });

  it("rejects a sort-injection value at the HTTP edge (allowlist only)", async () => {
    const instance = await staffApp();
    const res = await instance.inject({
      method: "GET",
      url: "/api/v1/support/manage",
      query: { sortBy: "subject; DROP TABLE cases" },
    });
    expect(res.statusCode).toBe(400);
    expect(staffService.listCases).not.toHaveBeenCalled();
  });

  it("rejects an abusive limit on the queue list", async () => {
    const instance = await staffApp();
    const res = await instance.inject({
      method: "GET",
      url: "/api/v1/support/manage",
      query: { limit: "100000" },
    });
    expect(res.statusCode).toBe(400);
    expect(staffService.listCases).not.toHaveBeenCalled();
  });

  it("passes search and sort filters to the queue service", async () => {
    staffService.listCases.mockResolvedValue(staffList);
    const instance = await staffApp();
    const res = await instance.inject({
      method: "GET",
      url: "/api/v1/support/manage",
      query: {
        q: "upload",
        caseNumber: "SC-000042",
        sortBy: "createdAt",
        sortOrder: "asc",
        createdFrom: "2026-01-01T00:00:00.000Z",
      },
    });
    expect(res.statusCode).toBe(200);
    const query = staffService.listCases.mock.calls[0]?.[1];
    expect(query).toMatchObject({
      q: "upload",
      caseNumber: "SC-000042",
      sortBy: "createdAt",
      sortOrder: "asc",
    });
    expect(query?.createdFrom).toBeInstanceOf(Date);
  });
});
