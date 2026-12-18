import { config as dotenvConfig } from "dotenv";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  ClaimBridgeError,
  application_users,
  createDatabase,
  closeDatabase,
  parseDatabaseConfig,
  institution_memberships,
  institutions,
  rooms,
  withRestrictedRequestContext,
  ensureRequestSimulationRoles,
} from "@education-template/database";
import type { VerifiedDatabaseClaims } from "@education-template/database";
import { createLocalToken, verifyLocalToken } from "./local-strategy.js";
import {
  cleanupDisposableAuthUsers,
  createDisposableAuthUser,
} from "../test-helpers/live-db.fixture.js";

/**
 * Claim bridge end-to-end against the live database (Phase 1, Prompt 5).
 *
 * Proves the full trusted path with a REAL local JWT:
 *   createLocalToken -> verifyLocalToken (signature / issuer / expiry)
 *   -> VerifiedDatabaseClaims (minimized, role-gated)
 *   -> withRestrictedRequestContext (claims -> validated tenant ->
 *      SET LOCAL ROLE derived from the claims `role`)
 *   -> SQL request semantics (identity mapping through
 *      application_users.auth_user_id, tenant-scoped reads under the
 *      paired namespaced role, session/claims suffix agreement).
 *
 * TRUST BOUNDARY (permanent): the database never verifies JWT signatures.
 * This test plays the trusted gateway: verification happens in
 * verifyLocalToken, and only the resulting verified claims cross into
 * `request.jwt.claims` through the bridge - a raw token never reaches SQL.
 * The `role` claim is database request semantics only, never application
 * RBAC.
 *
 * Requires:
 *   TEST_DATABASE_URL=postgresql://... DB_TEST_CONFIRMATION=development
 * AUTH_MODE is stubbed to 'local' for this file only (the API vitest config
 * pins AUTH_MODE=supabase for the rest of the suite).
 *
 * Safety:
 * - Only creates rows with unique test UUIDs/emails/slugs
 * - Cleans up all test data (incl. the disposable auth user) in afterAll
 * - All request state is transaction-local: the bridge never leaks claims,
 *   the marker or the session role onto the pooled connection
 */

const REQUIRED_CONFIRMATION = "development";

let dbClient: ReturnType<typeof createDatabase>["client"];
let db: ReturnType<typeof createDatabase>["db"];

let authUserId = "";
let appUserId = "";
let institutionId = "";
let membershipId = "";
let roomId = "";

function randomUuid(): string {
  return crypto.randomUUID();
}

function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomUuid().slice(0, 8)}@test.example.com`;
}

function uniqueSlug(prefix: string): string {
  return `${prefix}-${randomUuid().slice(0, 8)}`;
}

/**
 * Structural cast: the drizzle postgres-js database satisfies the bridge's
 * client shape at runtime, but postgres.js' RowList typing does not line up
 * with the bridge's `execute` contract (tests are typechecked in this app).
 */
function bridgeDb(): Parameters<typeof withRestrictedRequestContext>[0] {
  return db as unknown as Parameters<typeof withRestrictedRequestContext>[0];
}

beforeAll(async () => {
  const dotenvResult = dotenvConfig({ path: "../../.env" });
  if (dotenvResult.error) {
    throw new Error(`Failed to load .env: ${dotenvResult.error.message}`);
  }

  const url = process.env["TEST_DATABASE_URL"];
  const confirmation = process.env["DB_TEST_CONFIRMATION"];

  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is required. Set it to a safe development/test database URL.",
    );
  }
  if (confirmation !== REQUIRED_CONFIRMATION) {
    throw new Error("DB_TEST_CONFIRMATION must be 'development'.");
  }

  vi.stubEnv("AUTH_MODE", "local");
  vi.stubEnv(
    "AUTH_LOCAL_JWT_SECRET",
    "claim-bridge-e2e-secret-0123456789-abcdef-0123",
  );

  const config = parseDatabaseConfig({ DATABASE_URL: url });
  const conn = createDatabase(config);
  dbClient = conn.client;
  db = conn.db;

  await ensureRequestSimulationRoles(
    db as unknown as Parameters<typeof ensureRequestSimulationRoles>[0],
  );

  authUserId = await createDisposableAuthUser(dbClient);
  appUserId = randomUuid();
  institutionId = randomUuid();
  membershipId = randomUuid();
  roomId = randomUuid();

  await db
    .insert(application_users)
    .values({
      id: appUserId,
      auth_user_id: authUserId,
      email: uniqueEmail("claim-e2e"),
      status: "active",
    });
  await db.insert(institutions).values({
    id: institutionId,
    name: "Claim Bridge E2E",
    slug: uniqueSlug("claim-e2e"),
    status: "active",
  });
  await db.insert(institution_memberships).values({
    id: membershipId,
    user_id: appUserId,
    institution_id: institutionId,
    status: "active",
  });
  await db.insert(rooms).values({
    id: roomId,
    institution_id: institutionId,
    name: `Claim Bridge E2E ${randomUuid().slice(0, 8)}`,
  });
});

afterAll(async () => {
  if (db) {
    if (roomId) {
      await db.delete(rooms).where(eq(rooms.id, roomId));
    }
    if (membershipId) {
      await db
        .delete(institution_memberships)
        .where(eq(institution_memberships.id, membershipId));
    }
    if (institutionId) {
      await db.delete(institutions).where(eq(institutions.id, institutionId));
    }
    if (appUserId) {
      await db.delete(application_users).where(eq(application_users.id, appUserId));
    }
  }
  if (dbClient && authUserId) {
    await cleanupDisposableAuthUsers(dbClient, [authUserId]);
  }
  if (dbClient) {
    await closeDatabase(dbClient);
  }
});

/** Mint a real local JWT for the fixture auth user and verify it like the gateway would. */
async function verifiedFixtureClaims(): Promise<VerifiedDatabaseClaims> {
  const token = await createLocalToken(authUserId, "claim-e2e@test.example.com");
  const identity = await verifyLocalToken(token);
  expect(identity.userId).toBe(authUserId);
  expect(identity.source).toBe("local");
  return {
    sub: identity.userId,
    role: "authenticated",
    ...(identity.email ? { email: identity.email } : {}),
  };
}

describe("claim bridge end-to-end (real local JWT -> database request semantics)", () => {
  it("verifies a real local token into minimized database claims", async () => {
    const claims = await verifiedFixtureClaims();
    expect(claims.role).toBe("authenticated");
    expect(claims.sub).toBe(authUserId);
  });

  it("resolves identity, session suffix and tenant-scoped rows through the bridge", async () => {
    const claims = await verifiedFixtureClaims();

    const result = await withRestrictedRequestContext(
      bridgeDb(),
      { claims, tenant: { institutionId, membershipId } },
      async (tx) => {
        const identity = await tx.execute<{ app_user: string | null }>(sql`
          select "app_security"."application_user_id"()::text as "app_user"`);
        const session = await tx.execute<{ session_role: string | null }>(sql`
          select "app_security"."session_request_role"()::text as "session_role"`);
        const subject = await tx.execute<{ subject: string | null }>(sql`
          select "app_security"."auth_subject"()::text as "subject"`);
        const scoped = await tx.execute<{ n: string }>(sql`
          select count(*)::text as "n" from "public"."rooms"`);
        const institution = await tx.execute<{ inst: string | null }>(sql`
          select "app_security"."institution_id"()::text as "inst"`);
        return {
          appUser: identity[0]?.app_user ?? null,
          sessionRole: session[0]?.session_role ?? null,
          subject: subject[0]?.subject ?? null,
          rooms: Number(scoped[0]?.n ?? "0"),
          institution: institution[0]?.inst ?? null,
        };
      },
    );

    expect(result.subject).toBe(authUserId);
    expect(result.appUser).toBe(appUserId);
    expect(result.sessionRole).toBe("authenticated");
    expect(result.institution).toBe(institutionId);
    expect(result.rooms).toBe(1);
  });

  it("keeps an anon request paired with the anon role and out of tenant rows", async () => {
    const result = await withRestrictedRequestContext(
      bridgeDb(),
      { claims: { role: "anon" } },
      async (tx) => {
        const session = await tx.execute<{ session_role: string | null }>(sql`
          select "app_security"."session_request_role"()::text as "session_role"`);
        const subject = await tx.execute<{ subject: string | null }>(sql`
          select "app_security"."auth_subject"()::text as "subject"`);
        const scoped = await tx.execute<{ n: string }>(sql`
          select count(*)::text as "n" from "public"."rooms"`);
        return {
          sessionRole: session[0]?.session_role ?? null,
          subject: subject[0]?.subject ?? null,
          rooms: Number(scoped[0]?.n ?? "0"),
        };
      },
    );

    expect(result.sessionRole).toBe("anon");
    expect(result.subject).toBe(null);
    expect(result.rooms).toBe(0);
  });

  it("fails closed when the verified subject has no application identity", async () => {
    const token = await createLocalToken(
      randomUuid(),
      "claim-e2e-ghost@test.example.com",
    );
    const identity = await verifyLocalToken(token);
    const claims: VerifiedDatabaseClaims = {
      sub: identity.userId,
      role: "authenticated",
    };

    const error = await withRestrictedRequestContext(
      bridgeDb(),
      { claims, tenant: { institutionId, membershipId } },
      async () => "unreachable",
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ClaimBridgeError);
    expect((error as ClaimBridgeError).check).toBe("tenant-validation");
  });

  it("leaves no request state behind on the pooled connection", async () => {
    const claims = await verifiedFixtureClaims();
    await withRestrictedRequestContext(
      bridgeDb(),
      { claims, tenant: { institutionId, membershipId } },
      async (tx) => {
        await tx.execute(sql`select 1`);
      },
    );

    const rows = await db.execute<{ role: string; claims: string | null }>(sql`
      select coalesce(current_setting('role', true), '') as "role",
             nullif(current_setting('request.jwt.claims', true), '') as "claims"`);
    expect(rows[0]?.role).toBe("none");
    expect(rows[0]?.claims ?? null).toBe(null);
  });
});
