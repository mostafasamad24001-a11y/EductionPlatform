import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PassThrough } from "node:stream";
import * as jose from "jose";
import type { FastifyInstance } from "fastify";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../auth/jwt-verify.js";
import { realtimeConnectedSchema, type OutgoingRealtimeEvent } from "@education-template/shared";

const FAKE_SUPABASE_URL = "https://test-realtime.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const MEM_A1 = "10101010-1010-4101-8101-101010101010";
const MEM_A2 = "20202020-2020-4202-8202-202020202020";
const RESOURCE = "40404040-4040-4404-8404-404040404040";
const REALTIME_URL = "/api/v1/realtime";

process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const { tenantState, mockIdentityUser } = vi.hoisted(() => ({
  tenantState: {
    membershipId: "10101010-1010-4101-8101-101010101010",
    error: null as Error | null,
  },
  mockIdentityUser: { current: null as Record<string, unknown> | null },
}));

vi.mock("../identity/resolve-user.js", () => ({
  resolveApplicationUser: vi.fn().mockImplementation(() => {
    if (mockIdentityUser.current) return Promise.resolve(mockIdentityUser.current);
    throw new Error("No mock user configured");
  }),
}));

vi.mock("../authorization/tenant-context.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../authorization/tenant-context.js")>();
  return {
    ...actual,
    resolveTenantContext: vi.fn(
      async (_applicationUserId: string, institutionId: string) => {
        if (tenantState.error) throw tenantState.error;
        return {
          institution: { id: institutionId, name: "Test Institution", slug: "test-inst" },
          membership: { id: tenantState.membershipId, status: "active" as const },
        };
      },
    ),
  };
});

vi.mock("../lib/db/database.js", () => ({
  getDb: vi.fn(),
  closeDb: vi.fn(),
}));

let testPrivateKey: jose.CryptoKey;

async function createAuthToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "123e4567-e89b-12d3-a456-426614174000",
    email: "test@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
  };
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-realtime-001" })
    .sign(testPrivateKey);
}

function authHeaders(token: string, institutionId: string | null): Record<string, string> {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (institutionId !== null) headers["x-institution-id"] = institutionId;
  return headers;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("timed out waiting for condition");
    }
    await delay(5);
  }
}

/** Minimal SSE reader: returns parsed `{ event, data }` frames in order. */
function parseFrames(body: string): Array<{ event: string; data: unknown }> {
  const frames: Array<{ event: string; data: unknown }> = [];
  for (const block of body.split("\n\n")) {
    const trimmed = block.trim();
    if (trimmed === "" || trimmed.startsWith(":")) continue;
    let event = "";
    let data = "";
    for (const line of trimmed.split("\n")) {
      if (line.startsWith("event: ")) event = line.slice("event: ".length);
      else if (line.startsWith("data: ")) data += line.slice("data: ".length);
    }
    if (event !== "") frames.push({ event, data: data === "" ? null : JSON.parse(data) });
  }
  return frames;
}

function outgoingEvent(
  overrides: Partial<
    Pick<OutgoingRealtimeEvent, "id" | "type" | "scope" | "institutionId" | "targetMembershipIds">
  > = {},
): OutgoingRealtimeEvent {
  return {
    version: 1,
    id: "50505050-5050-4505-8505-505050505050",
    type: "notification.updated",
    scope: "USER",
    occurredAt: "2026-10-01T10:00:00.000Z",
    institutionId: INST_A,
    resourceId: RESOURCE,
    targetMembershipIds: [MEM_A1],
    ...overrides,
  };
}

const { publishRealtime } = await import("./realtime-hub.js");
const {
  closeRealtimeStreams,
  realtimeStreamCount,
  REALTIME_HEARTBEAT_INTERVAL_MS,
} = await import("./realtime.routes.js");
const { clearRealtimeSubscriptions, realtimeSubscriptionCount, MAX_SUBSCRIPTIONS_PER_IDENTITY } =
  await import("./realtime-hub.js");

async function buildReadyApp(): Promise<FastifyInstance> {
  const { buildApp } = await import("../app.js");
  const app = await buildApp();
  await app.ready();
  return app;
}

beforeEach(async () => {
  vi.clearAllMocks();
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-realtime-001");
  setTestJwksOverride(jwks);
  mockIdentityUser.current = {
    id: "app-user-001",
    authUserId: "123e4567-e89b-12d3-a456-426614174000",
    email: "test@example.com",
    displayName: "Test User",
    preferredLanguage: "en",
    status: "active",
  };
  tenantState.membershipId = MEM_A1;
  tenantState.error = null;
  clearRealtimeSubscriptions();
  closeRealtimeStreams();
});

afterEach(() => {
  closeRealtimeStreams();
  clearRealtimeSubscriptions();
});

afterAll(() => {
  clearTestJwksOverride();
});

describe("GET /api/v1/realtime — authentication and tenant guards", () => {
  it("returns 401 when no bearer token is sent", async () => {
    const app = await buildReadyApp();
    const response = await app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: { "x-institution-id": INST_A },
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers["content-type"]).not.toContain("text/event-stream");
    expect(realtimeStreamCount()).toBe(0);
    expect(realtimeSubscriptionCount()).toBe(0);
    await app.close();
  });

  it("returns 400 when X-Institution-Id is missing", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, null),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ success: false, error: { code: "INSTITUTION_CONTEXT_REQUIRED" } });
    expect(realtimeStreamCount()).toBe(0);
    expect(realtimeSubscriptionCount()).toBe(0);
    await app.close();
  });

  it("returns 400 when X-Institution-Id is not a UUID", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, "not-a-uuid"),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ success: false, error: { code: "INVALID_INSTITUTION_CONTEXT" } });
    expect(realtimeStreamCount()).toBe(0);
    expect(realtimeSubscriptionCount()).toBe(0);
    await app.close();
  });

  it("returns 403 when the caller has no membership in the tenant", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();
    const { InstitutionAccessDeniedError } = await import("../lib/errors/app-errors.js");
    tenantState.error = new InstitutionAccessDeniedError();

    const response = await app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ success: false, error: { code: "INSTITUTION_ACCESS_DENIED" } });
    expect(realtimeStreamCount()).toBe(0);
    expect(realtimeSubscriptionCount()).toBe(0);
    await app.close();
  });
});

describe("GET /api/v1/realtime — the stream itself", () => {
  it("streams an authenticated SSE reply with the security headers applied", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();

    const pending = app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });
    await waitFor(() => realtimeStreamCount() === 1);
    await delay(20);
    closeRealtimeStreams();
    const response = await pending;

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(response.headers["cache-control"]).toContain("no-cache");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");

    const frames = parseFrames(response.body);
    expect(frames).toHaveLength(1);
    expect(frames[0]!.event).toBe("connected");
    const connected = realtimeConnectedSchema.parse(frames[0]!.data);
    expect(connected.institutionId).toBe(INST_A);
    expect(connected.heartbeatIntervalMs).toBe(25_000);

    await app.close();
  });

  it("delivers a scoped event and never leaks the recipient list", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();

    const pending = app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });
    await waitFor(() => realtimeStreamCount() === 1);

    publishRealtime(outgoingEvent({ targetMembershipIds: [MEM_A1, MEM_A2] }));
    // A different tenant and a different membership must see nothing.
    publishRealtime(outgoingEvent({ institutionId: INST_B, targetMembershipIds: [MEM_A1] }));
    publishRealtime(
      outgoingEvent({ targetMembershipIds: [MEM_A2] }),
    );
    await delay(30);
    closeRealtimeStreams();
    const response = await pending;

    const frames = parseFrames(response.body);
    const events = frames.filter((frame) => frame.event === "notification.updated");
    expect(events).toHaveLength(1);

    const delivered = events[0]!.data as Record<string, unknown>;
    expect(Object.keys(delivered).sort()).toEqual(
      ["id", "institutionId", "occurredAt", "resourceId", "scope", "type", "version"].sort(),
    );
    expect(delivered["institutionId"]).toBe(INST_A);
    expect(delivered["resourceId"]).toBe(RESOURCE);

    await app.close();
  });

  it("gives each subscriber its own stream and scope", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();

    const first = app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });
    await waitFor(() => realtimeSubscriptionCount() === 1);

    tenantState.membershipId = MEM_A2;
    const second = app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });
    await waitFor(() => realtimeSubscriptionCount() === 2);

    publishRealtime(outgoingEvent({ targetMembershipIds: [MEM_A1] }));
    await delay(30);
    closeRealtimeStreams();

    const [firstResponse, secondResponse] = await Promise.all([first, second]);
    const firstEvents = parseFrames(firstResponse.body).filter(
      (frame) => frame.event === "notification.updated",
    );
    const secondEvents = parseFrames(secondResponse.body).filter(
      (frame) => frame.event === "notification.updated",
    );
    expect(firstEvents).toHaveLength(1);
    expect(secondEvents).toHaveLength(0);

    await app.close();
  });

  it("releases the subscription when the stream closes", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();

    const pending = app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });
    await waitFor(() => realtimeSubscriptionCount() === 1);
    closeRealtimeStreams();
    await pending;
    await delay(30);

    expect(realtimeStreamCount()).toBe(0);
    expect(realtimeSubscriptionCount()).toBe(0);

    await app.close();
  });

  it("closes a saturated stream instead of buffering events for a slow client", async () => {
    const write = vi
      .spyOn(PassThrough.prototype, "write")
      .mockImplementationOnce(() => false);
    const app = await buildReadyApp();
    const token = await createAuthToken();

    const response = await app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });

    expect(response.statusCode).toBe(200);
    expect(write).toHaveBeenCalledTimes(1);
    expect(realtimeStreamCount()).toBe(0);
    expect(realtimeSubscriptionCount()).toBe(0);

    write.mockRestore();
    await app.close();
  });

  it("closes an open stream when its tenant membership is revoked", async () => {
    const originalSetInterval = globalThis.setInterval;
    const fastHeartbeat = vi.spyOn(globalThis, "setInterval").mockImplementation(
      ((handler: (...args: unknown[]) => void, timeout?: number, ...args: unknown[]) =>
        originalSetInterval(
          handler,
          timeout === REALTIME_HEARTBEAT_INTERVAL_MS ? 5 : timeout,
          ...args,
        )) as typeof globalThis.setInterval,
    );

    const app = await buildReadyApp();
    const token = await createAuthToken();
    const pending = app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });
    await waitFor(() => realtimeStreamCount() === 1);
    tenantState.membershipId = MEM_A2;
    await waitFor(() => realtimeStreamCount() === 0, 1000);

    const response = await pending;
    expect(response.statusCode).toBe(200);
    expect(realtimeSubscriptionCount()).toBe(0);
    expect(parseFrames(response.body).map((frame) => frame.event)).toEqual(["connected"]);

    fastHeartbeat.mockRestore();
    await app.close();
  });
});

describe("GET /api/v1/realtime — connection cap", () => {
  it("rejects the ninth concurrent stream with 429 and keeps the existing eight", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();

    const pending: Array<Promise<{ statusCode: number }>> = [];
    for (let index = 0; index < MAX_SUBSCRIPTIONS_PER_IDENTITY; index += 1) {
      pending.push(
        app.inject({
          method: "GET",
          url: REALTIME_URL,
          headers: authHeaders(token, INST_A),
        }),
      );
    }
    await waitFor(
      () => realtimeSubscriptionCount() === MAX_SUBSCRIPTIONS_PER_IDENTITY,
    );
    expect(realtimeStreamCount()).toBe(MAX_SUBSCRIPTIONS_PER_IDENTITY);

    const rejected = await app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });
    expect(rejected.statusCode).toBe(429);
    expect(rejected.json()).toMatchObject({
      success: false,
      error: { code: "REALTIME_CONNECTION_LIMIT" },
    });
    // The rejected attempt must not consume a stream slot.
    expect(realtimeStreamCount()).toBe(MAX_SUBSCRIPTIONS_PER_IDENTITY);
    expect(realtimeSubscriptionCount()).toBe(MAX_SUBSCRIPTIONS_PER_IDENTITY);

    closeRealtimeStreams();
    await Promise.all(pending);
    await delay(30);
    expect(realtimeSubscriptionCount()).toBe(0);

    await app.close();
  });
});

describe("GET /api/v1/realtime — shutdown", () => {
  it("drops every stream and subscription on app.close()", async () => {
    const app = await buildReadyApp();
    const token = await createAuthToken();

    const pending = app.inject({
      method: "GET",
      url: REALTIME_URL,
      headers: authHeaders(token, INST_A),
    });
    await waitFor(() => realtimeSubscriptionCount() === 1);

    await app.close();
    await pending;
    await delay(30);

    expect(realtimeStreamCount()).toBe(0);
    expect(realtimeSubscriptionCount()).toBe(0);
  });
});
