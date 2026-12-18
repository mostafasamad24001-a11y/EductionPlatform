/**
 * PostgREST / Supabase claim compatibility - live database proof
 * (Phase 1, Prompt 5, migration 0025_postgrest_claim_compatibility).
 *
 * Runs against TEST_DATABASE_URL (guarded by tests/helpers.ts) after
 * migration 0025 has been applied and the namespaced request roles are
 * provisioned (this suite self-provisions through
 * ensureRequestSimulationRoles, so it never depends on tooling output).
 *
 * Proves:
 *   1. request-role semantics: request_role() reads the JWT `role` claim
 *      raw; session_request_role() maps the SET LOCAL ROLE name suffix and
 *      is NULL for backend sessions
 *   2. identity gating: the JWT plane resolves identity only for
 *      request role 'authenticated' with an agreeing session role; anon,
 *      unknown ('service_role'), missing roles and session mismatches all
 *      fail closed; the subject must map through application_users
 *   3. tenant gating: under a JWT source the tenant scope resolves only
 *      with the trusted bridge marker app_security.tenant_source =
 *      'validated'; the local plane keeps working without claims; a local
 *      context and claims never merge; platform-admin stays false
 *   4. claims size cap: <= 16384 bytes parses, above fails closed with no
 *      fall-through to the local plane
 *   5. trusted claim bridge: paired authenticated/anon flows, tenant
 *      validation (institution match, active membership/user/institution),
 *      anon+tenant refused, claims minimized and role-checked
 *   6. privilege vs RLS stay distinguishable: anon reads the four
 *      representative tables as zero rows (RLS), everything else and every
 *      write fails with 42501 (privilege)
 *   7. claims/session mismatch (confused-deputy defence, 0025): no
 *      identity, no tenant, zero rows - including through policy helpers
 *   8. transaction isolation: claims, marker and role never survive
 *      commit/rollback, error paths included, parallel requests independent
 *   9. sentinels: 62 tables, 62 RLS tables, 68 helper functions,
 *      64 applied migrations, 230 policies (current sentinels)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  closeTestDb,
  getTestDb,
  randomUuid,
  uniqueEmail,
} from "./helpers.js";
import {
  RESTRICTED_ROLE_NAME,
  ensureRestrictedRole,
} from "../src/security/restricted-role.js";
import {
  ANON_REPRESENTATIVE_TABLES,
  ANON_REQUEST_ROLE,
  AUTHENTICATED_REQUEST_ROLE,
  ensureRequestSimulationRoles,
} from "../src/security/request-roles.js";
import {
  ClaimBridgeError,
  MAX_DATABASE_CLAIMS_BYTES,
  serializeVerifiedClaims,
} from "../src/security/claim-bridge.js";
import type { VerifiedDatabaseClaims } from "../src/security/claim-bridge.js";
import {
  countOf,
  simulatePairedRequest,
  simulateRawRequest,
} from "./internal/postgrest-simulation.js";
import type {
  PairedSimulationOptions,
  RawSimulationOptions,
} from "./internal/postgrest-simulation.js";

const AUTH_ROLE = AUTHENTICATED_REQUEST_ROLE;
const ANON_ROLE = ANON_REQUEST_ROLE;
const RESTRICTED = RESTRICTED_ROLE_NAME;

interface Fixture {
  authA: string;
  authB: string;
  authGhost: string;
  userA: string;
  userB: string;
  instA: string;
  instB: string;
  instDead: string;
  instArchived: string;
  memA: string;
  memDead: string;
  memArchived: string;
  memBSusp: string;
  roomA: string;
  roomB: string;
  invA: string;
  emailA: string;
  emailB: string;
}

let fx: Fixture;

function lit(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function rawValue(
  options: RawSimulationOptions,
  expr: string,
): Promise<unknown> {
  const outcome = await simulateRawRequest(
    getTestDb(),
    options,
    `select ${expr} as "v"`,
  );
  if (outcome.error) {
    throw new Error(
      `raw query failed [${outcome.error.code ?? outcome.error.check ?? "?"}]: ${outcome.error.message}`,
    );
  }
  return outcome.rows[0]?.["v"];
}

async function pairedCount(
  options: PairedSimulationOptions,
  table: string,
): Promise<number> {
  const outcome = await simulatePairedRequest(
    getTestDb(),
    options,
    `select count(*) as "n" from "public"."${table}"`,
  );
  if (outcome.error) {
    throw new Error(
      `paired count failed [${outcome.error.code ?? outcome.error.check ?? "?"}]: ${outcome.error.message}`,
    );
  }
  return countOf(outcome);
}

async function pairedCountWhere(
  options: PairedSimulationOptions,
  table: string,
  predicate: string,
): Promise<number> {
  const outcome = await simulatePairedRequest(
    getTestDb(),
    options,
    `select count(*) as "n" from "public"."${table}" where ${predicate}`,
  );
  if (outcome.error) {
    throw new Error(
      `paired count failed [${outcome.error.code ?? outcome.error.check ?? "?"}]: ${outcome.error.message}`,
    );
  }
  return countOf(outcome);
}

beforeAll(async () => {
  const db = getTestDb();
  await ensureRestrictedRole(db);
  await ensureRequestSimulationRoles(db);

  fx = {
    authA: randomUuid(),
    authB: randomUuid(),
    authGhost: randomUuid(),
    userA: randomUuid(),
    userB: randomUuid(),
    instA: randomUuid(),
    instB: randomUuid(),
    instDead: randomUuid(),
    instArchived: randomUuid(),
    memA: randomUuid(),
    memDead: randomUuid(),
    memArchived: randomUuid(),
    memBSusp: randomUuid(),
    roomA: randomUuid(),
    roomB: randomUuid(),
    invA: randomUuid(),
    emailA: uniqueEmail("claim-a"),
    emailB: uniqueEmail("claim-b"),
  };

  await db.execute(
    `insert into auth.users (id) values (${lit(fx.authA)}), (${lit(fx.authB)}), (${lit(fx.authGhost)})`,
  );
  await db.execute(
    `insert into public.application_users (id, auth_user_id, email, status) values
      (${lit(fx.userA)}, ${lit(fx.authA)}, ${lit(fx.emailA)}, 'active'),
      (${lit(fx.userB)}, ${lit(fx.authB)}, ${lit(fx.emailB)}, 'active')`,
  );
  await db.execute(
    `insert into public.institutions (id, name, slug, status) values
      (${lit(fx.instA)}, 'Claim Compatibility A', ${lit(uniqueSlugLike())}, 'active'),
      (${lit(fx.instB)}, 'Claim Compatibility B', ${lit(uniqueSlugLike())}, 'active'),
      (${lit(fx.instDead)}, 'Claim Compatibility Dead', ${lit(uniqueSlugLike())}, 'suspended'),
      (${lit(fx.instArchived)}, 'Claim Compatibility Archived', ${lit(uniqueSlugLike())}, 'archived')`,
  );
  await db.execute(
    `insert into public.institution_memberships (id, user_id, institution_id, status) values
      (${lit(fx.memA)}, ${lit(fx.userA)}, ${lit(fx.instA)}, 'active'),
      (${lit(fx.memDead)}, ${lit(fx.userA)}, ${lit(fx.instDead)}, 'active'),
      (${lit(fx.memArchived)}, ${lit(fx.userA)}, ${lit(fx.instArchived)}, 'active'),
      (${lit(fx.memBSusp)}, ${lit(fx.userB)}, ${lit(fx.instA)}, 'suspended')`,
  );
  await db.execute(
    `insert into public.rooms (id, institution_id, name) values
      (${lit(fx.roomA)}, ${lit(fx.instA)}, 'Claim Room A'),
      (${lit(fx.roomB)}, ${lit(fx.instB)}, 'Claim Room B')`,
  );
  await db.execute(
    `insert into public.invitations
      (id, membership_id, token_hash, status, expires_at, created_by_membership_id) values
      (${lit(fx.invA)}, ${lit(fx.memA)}, ${lit(randomUuid())}, 'pending', '2026-12-31T00:00:00Z', ${lit(fx.memA)})`,
  );
});

afterAll(async () => {
  const db = getTestDb();
  await db.execute(
    `delete from public.invitations where id = ${lit(fx.invA)}`,
  );
  await db.execute(
    `delete from public.rooms where id in (${lit(fx.roomA)}, ${lit(fx.roomB)})`,
  );
  await db.execute(
    `delete from public.institution_memberships where id in (${lit(fx.memA)}, ${lit(fx.memDead)}, ${lit(fx.memArchived)}, ${lit(fx.memBSusp)})`,
  );
  await db.execute(
    `delete from public.institutions where id in (${lit(fx.instA)}, ${lit(fx.instB)}, ${lit(fx.instDead)}, ${lit(fx.instArchived)})`,
  );
  await db.execute(
    `delete from public.application_users where id in (${lit(fx.userA)}, ${lit(fx.userB)})`,
  );
  await db.execute(
    `delete from auth.users where id in (${lit(fx.authA)}, ${lit(fx.authB)}, ${lit(fx.authGhost)})`,
  );
  await closeTestDb();
});

/** Local-only tenant context helper (no claims): the Prompt 1 plane. */
function localTenant(institutionId: string, membershipId: string) {
  return { institutionId, membershipId };
}

let slugCounter = 0;
function uniqueSlugLike(): string {
  slugCounter += 1;
  return `claim-compat-${Date.now().toString(36)}-${slugCounter}`;
}

/* ------------------------------------------------------------------ */
/* 1. Request-role semantics                                           */
/* ------------------------------------------------------------------ */

describe("request-role semantics (migration 0025)", () => {
  it("reads the raw JWT role claim and fails closed without a source", async () => {
    expect(await rawValue({ claims: {} }, "app_security.request_role()")).toBe(
      null,
    );
    expect(
      await rawValue(
        { claims: { role: "authenticated" } },
        "app_security.request_role()",
      ),
    ).toBe("authenticated");
    expect(
      await rawValue(
        { claims: { role: "anon" } },
        "app_security.request_role()",
      ),
    ).toBe("anon");
    expect(
      await rawValue(
        { claims: { role: "service_role" } },
        "app_security.request_role()",
      ),
    ).toBe("service_role");
    expect(await rawValue({ claims: "" }, "app_security.request_role()")).toBe(
      null,
    );
  });

  it("maps the SET LOCAL ROLE suffix and stays NULL for backend sessions", async () => {
    expect(
      await rawValue({ claims: {} }, "app_security.session_request_role()"),
    ).toBe(null);
    expect(
      await rawValue(
        { claims: {}, dbRole: AUTH_ROLE },
        "app_security.session_request_role()",
      ),
    ).toBe("authenticated");
    expect(
      await rawValue(
        { claims: {}, dbRole: ANON_ROLE },
        "app_security.session_request_role()",
      ),
    ).toBe("anon");
    expect(
      await rawValue(
        { claims: {}, dbRole: RESTRICTED },
        "app_security.session_request_role()",
      ),
    ).toBe(null);
  });
});

/* ------------------------------------------------------------------ */
/* 2. Identity gating                                                  */
/* ------------------------------------------------------------------ */

describe("JWT-plane identity gating", () => {
  it("resolves a mapped subject for an authenticated request", async () => {
    const options: RawSimulationOptions = {
      claims: { sub: fx.authA, role: "authenticated" },
    };
    expect(await rawValue(options, "app_security.auth_subject()")).toBe(
      fx.authA,
    );
    expect(
      await rawValue(options, "app_security.application_user_id()::text"),
    ).toBe(fx.userA);
  });

  it("resolves no identity for anon, unknown, or missing roles", async () => {
    for (const claims of [
      { sub: fx.authA, role: "anon" },
      { sub: fx.authA, role: "service_role" },
      { sub: fx.authA, role: "admin" },
      { sub: fx.authA },
      {},
    ]) {
      const options: RawSimulationOptions = { claims };
      expect(await rawValue(options, "app_security.auth_subject()")).toBe(
        null,
      );
      expect(
        await rawValue(options, "app_security.application_user_id()::text"),
      ).toBe(null);
    }
  });

  it("keeps an unmapped subject out of the application identity", async () => {
    const options: RawSimulationOptions = {
      claims: { sub: fx.authGhost, role: "authenticated" },
    };
    expect(await rawValue(options, "app_security.auth_subject()")).toBe(
      fx.authGhost,
    );
    expect(
      await rawValue(options, "app_security.application_user_id()::text"),
    ).toBe(null);
  });

  it("requires session/claims agreement (0025 confused-deputy defence)", async () => {
    const claims = { sub: fx.authA, role: "authenticated" };

    expect(
      await rawValue(
        { claims, dbRole: ANON_ROLE },
        "app_security.auth_subject()",
      ),
    ).toBe(null);
    expect(
      await rawValue(
        { claims, dbRole: ANON_ROLE },
        "app_security.application_user_id()::text",
      ),
    ).toBe(null);

    expect(
      await rawValue(
        { claims, dbRole: AUTH_ROLE },
        "app_security.auth_subject()",
      ),
    ).toBe(fx.authA);

    // Trusted backend sessions (no request-role suffix) keep working: this
    // is the plane the application's privileged connection uses.
    expect(
      await rawValue({ claims, dbRole: RESTRICTED }, "app_security.auth_subject()"),
    ).toBe(fx.authA);
    expect(await rawValue({ claims }, "app_security.auth_subject()")).toBe(
      fx.authA,
    );
  });
});

/* ------------------------------------------------------------------ */
/* 3. Tenant gating                                                    */
/* ------------------------------------------------------------------ */

describe("JWT-plane tenant gating", () => {
  it("keeps the local plane working when no claims source exists", async () => {
    const value = await rawValue(
      { claims: "", localContext: localTenant(fx.instA, fx.memA) },
      "app_security.institution_id()::text",
    );
    expect(value).toBe(fx.instA);
  });

  it("drops unmarked local tenant leftovers under a JWT source and never merges planes", async () => {
    const claims = { sub: fx.authA, role: "authenticated" };

    // Unmarked institution GUC + claims -> no tenant (Prompt 1 contract),
    // and the local platform-admin flag is ignored by the JWT plane.
    const outcome = await simulateRawRequest(
      getTestDb(),
      {
        claims,
        localContext: {
          institutionId: fx.instA,
          membershipId: fx.memA,
          platformAdmin: true,
        },
      },
      `select app_security.institution_id()::text as "inst",
              app_security.membership_id()::text as "mem",
              app_security.is_platform_admin() as "admin"`,
    );
    expect(outcome.error).toBeNull();
    expect(outcome.rows[0]?.["inst"]).toBe(null);
    expect(outcome.rows[0]?.["mem"]).toBe(null);
    expect(outcome.rows[0]?.["admin"]).toBe(false);
  });

  it("resolves tenant scope only with the trusted 'validated' marker", async () => {
    const claims = { sub: fx.authA, role: "authenticated" };

    // Marker + agreeing authenticated session -> tenant resolves.
    expect(
      await rawValue(
        { claims, tenant: localTenant(fx.instA, fx.memA) },
        "app_security.institution_id()::text",
      ),
    ).toBe(fx.instA);
    expect(
      await rawValue(
        { claims, tenant: localTenant(fx.instA, fx.memA) },
        "app_security.membership_id()::text",
      ),
    ).toBe(fx.memA);

    // Marker is not enough without the authenticated request role.
    expect(
      await rawValue(
        {
          claims: { ...claims, role: "anon" },
          tenant: localTenant(fx.instA, fx.memA),
        },
        "app_security.institution_id()::text",
      ),
    ).toBe(null);

    // Marker is not enough without session agreement either.
    expect(
      await rawValue(
        {
          claims,
          tenant: localTenant(fx.instA, fx.memA),
          dbRole: ANON_ROLE,
        },
        "app_security.institution_id()::text",
      ),
    ).toBe(null);
  });
});

/* ------------------------------------------------------------------ */
/* 4. Claims size cap                                                  */
/* ------------------------------------------------------------------ */

describe("claims size cap (16384 bytes)", () => {
  function claimsOfBytes(bytes: number): string {
    const base = JSON.stringify({
      role: "authenticated",
      sub: fx.authA,
      pad: "",
    });
    const padLength = bytes - Buffer.byteLength(base, "utf8");
    expect(padLength).toBeGreaterThan(0);
    return JSON.stringify({
      role: "authenticated",
      sub: fx.authA,
      pad: "x".repeat(padLength),
    });
  }

  it("parses claims at the cap and fails closed above it", async () => {
    const atCap = claimsOfBytes(MAX_DATABASE_CLAIMS_BYTES);
    expect(Buffer.byteLength(atCap, "utf8")).toBe(MAX_DATABASE_CLAIMS_BYTES);
    expect(
      await rawValue({ claims: atCap }, "app_security.auth_subject()"),
    ).toBe(fx.authA);

    const aboveCap = claimsOfBytes(MAX_DATABASE_CLAIMS_BYTES + 1);
    expect(Buffer.byteLength(aboveCap, "utf8")).toBe(
      MAX_DATABASE_CLAIMS_BYTES + 1,
    );
    expect(
      await rawValue({ claims: aboveCap }, "app_security.jwt_claims()::text"),
    ).toBe(null);
    expect(
      await rawValue({ claims: aboveCap }, "app_security.auth_subject()"),
    ).toBe(null);
  });

  it("does not fall through to the local plane when claims are oversized", async () => {
    const aboveCap = claimsOfBytes(MAX_DATABASE_CLAIMS_BYTES + 1);
    const outcome = await simulateRawRequest(
      getTestDb(),
      {
        claims: aboveCap,
        localContext: { authSubject: "local-subject" },
      },
      `select app_security.auth_subject() as "subject"`,
    );
    expect(outcome.error).toBeNull();
    // Source present but unusable -> NULL, never the local value.
    expect(outcome.rows[0]?.["subject"]).toBe(null);
  });

  it("refuses oversized or malformed claims at the bridge before touching SQL", () => {
    expect(() =>
      serializeVerifiedClaims({
        sub: fx.authA,
        role: "authenticated",
        email: "x".repeat(MAX_DATABASE_CLAIMS_BYTES),
      }),
    ).toThrow(ClaimBridgeError);
    expect(() =>
      serializeVerifiedClaims({
        sub: "not-a-uuid",
        role: "authenticated",
      }),
    ).toThrow(/UUID/);
    expect(() =>
      serializeVerifiedClaims({
        role: "service_role",
      } as unknown as VerifiedDatabaseClaims),
    ).toThrow(/authenticated.*anon/);
  });
});

/* ------------------------------------------------------------------ */
/* 5. Trusted claim bridge (paired flows)                              */
/* ------------------------------------------------------------------ */

describe("trusted claim bridge", () => {
  const authenticated: VerifiedDatabaseClaims = {
    role: "authenticated",
  };

  it("scopes tenant reads for a validated membership", async () => {
    const options: PairedSimulationOptions = {
      claims: { ...authenticated, sub: fx.authA },
      tenant: localTenant(fx.instA, fx.memA),
    };
    expect(await pairedCount(options, "rooms")).toBe(1);
    expect(await pairedCount(options, "invitations")).toBe(1);
    expect(
      await pairedCountWhere(
        options,
        "application_users",
        "id = app_security.application_user_id()",
      ),
    ).toBe(1);
  });

  it("gives identity without tenant scope when no tenant is requested", async () => {
    const options: PairedSimulationOptions = {
      claims: { ...authenticated, sub: fx.authA },
    };
    expect(await pairedCount(options, "rooms")).toBe(0);
    expect(
      await pairedCountWhere(
        options,
        "application_users",
        "id = app_security.application_user_id()",
      ),
    ).toBe(1);
  });

  it("rejects tenant contexts that fail validation", async () => {
    const base: VerifiedDatabaseClaims = {
      ...authenticated,
      sub: fx.authA,
    };
    const cases: Array<
      [string, PairedSimulationOptions, RegExp]
    > = [
      [
        "institution mismatch (membership belongs to another institution)",
        { claims: base, tenant: localTenant(fx.instB, fx.memA) },
        /failed validation/,
      ],
      [
        "suspended membership",
        {
          claims: { ...authenticated, sub: fx.authB },
          tenant: localTenant(fx.instA, fx.memBSusp),
        },
        /failed validation/,
      ],
      [
        "suspended institution",
        { claims: base, tenant: localTenant(fx.instDead, fx.memDead) },
        /failed validation/,
      ],
      [
        "archived institution",
        { claims: base, tenant: localTenant(fx.instArchived, fx.memArchived) },
        /failed validation/,
      ],
      [
        "unmapped subject (no application identity)",
        {
          claims: { ...authenticated, sub: fx.authGhost },
          tenant: localTenant(fx.instA, fx.memA),
        },
        /failed validation/,
      ],
      [
        "malformed tenant uuid",
        { claims: base, tenant: localTenant("oops", fx.memA) },
        /must be a UUID/,
      ],
    ];
    for (const [label, options, pattern] of cases) {
      const outcome = await simulatePairedRequest(getTestDb(), options, "select 1");
      expect(outcome.error, label).not.toBeNull();
      expect(outcome.error?.message ?? "", label).toMatch(pattern);
    }
  });

  it("refuses tenant context for an anon request before opening a transaction", async () => {
    const outcome = await simulatePairedRequest(
      getTestDb(),
      {
        claims: { role: "anon" },
        tenant: localTenant(fx.instA, fx.memA),
      },
      "select 1",
    );
    expect(outcome.error?.check).toBe("role-pairing");
  });

  it("minimizes verified claims to the database contract", () => {
    const payload = serializeVerifiedClaims({
      sub: fx.authA,
      role: "authenticated",
      issuer: "issuer-x",
      audience: "audience-y",
      email: fx.emailA,
    });
    const parsed = JSON.parse(payload) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual([
      "aud",
      "email",
      "iss",
      "role",
      "sub",
    ]);
    expect(parsed["role"]).toBe("authenticated");
    expect(parsed["sub"]).toBe(fx.authA);
  });
});

/* ------------------------------------------------------------------ */
/* 6. Privilege layer vs RLS                                           */
/* ------------------------------------------------------------------ */

describe("privilege layer vs RLS for the request roles", () => {
  const anonPaired: PairedSimulationOptions = { claims: { role: "anon" } };

  it("reads the four representative tables as zero rows (RLS, not privilege)", async () => {
    for (const table of ANON_REPRESENTATIVE_TABLES) {
      const outcome = await simulatePairedRequest(
        getTestDb(),
        anonPaired,
        `select count(*) as "n" from "public"."${table}"`,
      );
      expect(`${table}: ${outcome.error?.code ?? "rows"}`).toBe(
        `${table}: rows`,
      );
      expect(countOf(outcome)).toBe(0);
    }
  });

  it("denies every anon write and every ungranted read at the privilege layer", async () => {
    const writes: Array<[string, string]> = [
      [
        "anon room insert",
        `insert into public.rooms (id, institution_id, name) values (${lit(randomUuid())}, ${lit(fx.instA)}, 'anon write')`,
      ],
      [
        "anon identity update",
        `update public.application_users set display_name = 'x' where id = ${lit(fx.userA)}`,
      ],
      [
        "anon identity delete",
        `delete from public.application_users where id = ${lit(fx.userA)}`,
      ],
    ];
    for (const [label, statement] of writes) {
      const outcome = await simulatePairedRequest(
        getTestDb(),
        anonPaired,
        statement,
      );
      expect(`${label}: ${outcome.error?.code ?? "no-error"}`).toBe(
        `${label}: 42501`,
      );
    }

    const ungrantedRead = await simulatePairedRequest(
      getTestDb(),
      anonPaired,
      "select count(*) from public.announcements",
    );
    expect(ungrantedRead.error?.code).toBe("42501");
  });

  it("allows authenticated writes only inside the validated tenant", async () => {
    const options: PairedSimulationOptions = {
      claims: { role: "authenticated", sub: fx.authA },
      tenant: localTenant(fx.instA, fx.memA),
    };

    const own = await simulatePairedRequest(
      getTestDb(),
      options,
      `insert into public.rooms (id, institution_id, name)
       values (${lit(randomUuid())}, ${lit(fx.instA)}, 'bridge write ${randomUuid()}')
       returning id::text as "id"`,
    );
    expect(own.error).toBeNull();
    expect(own.rows).toHaveLength(1);

    const crossTenant = await simulatePairedRequest(
      getTestDb(),
      options,
      `insert into public.rooms (id, institution_id, name)
       values (${lit(randomUuid())}, ${lit(fx.instB)}, 'cross tenant ${randomUuid()}')`,
    );
    expect(crossTenant.error?.code).toBe("42501");

    const identityWrite = await simulatePairedRequest(
      getTestDb(),
      options,
      `update public.application_users set preferred_language = 'de' where id = ${lit(fx.userA)}`,
    );
    expect(identityWrite.error?.code).toBe("42501");
  });
});

/* ------------------------------------------------------------------ */
/* 7. Claims/session mismatch fails closed                             */
/* ------------------------------------------------------------------ */

describe("claims/session mismatch never widens access", () => {
  it("denies identity, tenant and rows when the session role disagrees", async () => {
    const mismatched: RawSimulationOptions = {
      claims: { sub: fx.authA, role: "authenticated" },
      tenant: localTenant(fx.instA, fx.memA),
      dbRole: ANON_ROLE,
    };
    expect(
      await rawValue(mismatched, "app_security.auth_subject()"),
    ).toBe(null);
    expect(
      await rawValue(mismatched, "app_security.application_user_id()::text"),
    ).toBe(null);
    expect(
      await rawValue(mismatched, "app_security.institution_id()::text"),
    ).toBe(null);
    // Through the real policy path (validated_membership_institution is
    // SECURITY DEFINER): zero rows, because current_setting('role')
    // survives the definer boundary.
    const outcome = await simulateRawRequest(
      getTestDb(),
      mismatched,
      "select count(*) as \"n\" from public.rooms",
    );
    expect(outcome.error).toBeNull();
    expect(countOf(outcome)).toBe(0);
  });

  it("denies anon claims carried on an authenticated session", async () => {
    const swapped: RawSimulationOptions = {
      claims: { role: "anon" },
      tenant: localTenant(fx.instA, fx.memA),
      dbRole: AUTH_ROLE,
    };
    expect(await rawValue(swapped, "app_security.auth_subject()")).toBe(null);
    expect(
      await rawValue(swapped, "app_security.institution_id()::text"),
    ).toBe(null);
    const outcome = await simulateRawRequest(
      getTestDb(),
      swapped,
      "select count(*) as \"n\" from public.application_users",
    );
    expect(outcome.error).toBeNull();
    expect(countOf(outcome)).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* 8. Transaction isolation                                            */
/* ------------------------------------------------------------------ */

describe("transaction isolation of the simulated request", () => {
  const probeStatement = `select coalesce(current_setting('request.jwt.claims', true), '') as "claims",
                                 coalesce(current_setting('role', true), '') as "role",
                                 coalesce(current_setting('app_security.tenant_source', true), '') as "marker"`;

  it("leaves no claims, marker or role behind on a max:1 connection", async () => {
    const url = process.env["TEST_DATABASE_URL"];
    expect(url).toBeTruthy();
    const client = postgres(url as string, { max: 1 });
    const db = drizzle(client);
    try {
      const outcome = await simulatePairedRequest(
        db as unknown as Parameters<typeof simulatePairedRequest>[0],
        {
          claims: { role: "authenticated", sub: fx.authA },
          tenant: localTenant(fx.instA, fx.memA),
        },
        "select count(*) as \"n\" from public.rooms",
      );
      expect(outcome.error).toBeNull();
      expect(countOf(outcome)).toBe(1);

      // Same single connection, next use: everything transaction-local is gone.
      const rows = (await db.execute(
        sql.raw(probeStatement),
      )) as unknown as Record<string, unknown>[];
      expect(rows[0]?.["claims"]).toBe("");
      expect(rows[0]?.["role"]).toBe("none");
      expect(rows[0]?.["marker"]).toBe("");
    } finally {
      await client.end();
    }
  });

  it("keeps working after an in-request privilege error", async () => {
    const failing = await simulatePairedRequest(
      getTestDb(),
      { claims: { role: "anon" } },
      "insert into public.rooms (id, institution_id, name) values (" +
        `${lit(randomUuid())}, ${lit(fx.instA)}, 'denied')`,
    );
    expect(failing.error?.code).toBe("42501");

    const after = await simulatePairedRequest(
      getTestDb(),
      {
        claims: { role: "authenticated", sub: fx.authA },
        tenant: localTenant(fx.instA, fx.memA),
      },
      "select count(*) as \"n\" from public.rooms",
    );
    expect(after.error).toBeNull();
    expect(countOf(after)).toBe(1);

    const probe = (await getTestDb().execute(
      sql.raw(probeStatement),
    )) as unknown as Record<string, unknown>[];
    expect(probe[0]?.["role"]).toBe("none");
    expect(probe[0]?.["claims"]).toBe("");
  });

  it("runs parallel requests independently", async () => {
    const optionsA: PairedSimulationOptions = {
      claims: { role: "authenticated", sub: fx.authA },
      tenant: localTenant(fx.instA, fx.memA),
    };
    const optionsAnon: PairedSimulationOptions = {
      claims: { role: "anon" },
    };
    const [tenantRead, anonRead] = await Promise.all([
      pairedCount(optionsA, "rooms"),
      pairedCount(optionsAnon, "rooms"),
    ]);
    expect(tenantRead).toBe(1);
    expect(anonRead).toBe(0);
  });
});

/* ------------------------------------------------------------------ */
/* 9. Sentinels                                                        */
/* ------------------------------------------------------------------ */

describe("current security sentinels after the latest migrations", () => {
  it("keeps tables, RLS, functions, policies and migrations frozen", async () => {
    const db = getTestDb();
    const one = async (query: string): Promise<number> => {
      const rows = (await db.execute(sql.raw(query))) as unknown as Record<
        string,
        unknown
      >[];
      return Number(Object.values(rows[0] ?? {})[0]);
    };

    expect(
      await one(
        `select count(*) from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
      ),
    ).toBe(62);
    expect(
      await one(
        `select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity`,
      ),
    ).toBe(62);
    expect(
      await one(
        `select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_security'`,
      ),
    ).toBe(68);
    expect(
      await one(
        `select count(*) from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public'`,
      ),
    ).toBe(230);
    expect(
      await one(`select count(*) from drizzle.__drizzle_migrations`),
    ).toBe(64); // 63 baseline + Prompt 28 0064
    expect(
      await one(
        `select count(*) from pg_roles where rolname in ('${AUTH_ROLE}', '${ANON_ROLE}') and rolcanlogin = false and rolsuper = false and rolbypassrls = false`,
      ),
    ).toBe(2);
  });
});
