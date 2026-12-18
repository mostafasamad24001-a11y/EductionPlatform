/**
 * Trusted claim bridge (Phase 1, Prompt 5).
 *
 * The bridge is the ONLY supported path for verified identity claims to
 * reach PostgreSQL request semantics. It models what a trusted
 * PostgREST/Supabase-style gateway does after it has verified a token
 * itself - it never verifies signatures itself and never decodes a raw
 * bearer token:
 *
 *   1. accept {@link VerifiedDatabaseClaims} from an already-verified
 *      identity (Supabase Auth, PostgREST, or the local API verifier)
 *   2. write them, minimized, into the transaction-local trusted-claims
 *      channel (`request.jwt.claims`), replacing the whole local
 *      app_security.* plane so the two planes can never merge
 *   3. optionally validate a tenant context (active membership of the
 *      claims-mapped application user in an active institution) and mark it
 *      'validated' (app_security.tenant_source) - a raw institution id from
 *      an HTTP header is never accepted directly
 *   4. assume the matching namespaced request role with SET LOCAL ROLE
 *      (`education_platform_authenticated` / `education_platform_anon`) -
 *      the role is derived from the claims `role`, so claims/role pairing is
 *      structural and a mismatch cannot be expressed through this API
 *   5. hand the transaction to the caller and COMMIT/ROLLBACK normally; all
 *      settings and the role are transaction-local, so a pooled connection
 *      never carries another request's identity
 *
 * TRUST BOUNDARY (permanent): the database never verifies JWT signatures.
 * `request.jwt.claims` is a trusted-claims channel, not authentication by
 * itself; whoever writes it must already have verified signature, issuer,
 * audience and expiry. The bridge consumes verified claims - it does not
 * mint trust.
 *
 * Request role semantics (migration 0025): `role` is database request
 * semantics only ('authenticated' | 'anon'), never application RBAC.
 * Unknown/missing roles are rejected here and fail closed in SQL; subject
 * mapping goes through application_users.auth_user_id (never an assumed
 * application_users.id).
 */

import { sql } from "drizzle-orm";
import {
  type DatabaseSecurityContextExecutor,
  EMPTY_DATABASE_SECURITY_CONTEXT,
  assertUuid,
  isUuid,
  setTransactionSecurityContext,
} from "./security-context.js";
import {
  REQUEST_ROLE_NAMES,
  type RequestClaimRole,
} from "./request-roles.js";

/** Largest serialized claims payload the SQL side accepts (0025 cap). */
export const MAX_DATABASE_CLAIMS_BYTES = 16384;

/**
 * Already-verified authentication claims, minimized for the database.
 * Produced by a trusted verifier (identity mapping + signature/issuer/
 * audience/expiry checks) - never by decoding an unknown bearer token.
 */
export interface VerifiedDatabaseClaims {
  /**
   * External authentication subject - the JWT `sub` (Supabase/local auth
   * user id), NOT application_users.id. Mapped through
   * application_users.auth_user_id; absent for anon requests.
   */
  readonly sub?: string;
  /** Request role: 'authenticated' | 'anon'. Never application RBAC. */
  readonly role: RequestClaimRole;
  /** Verified token issuer, when the verifier checked one. */
  readonly issuer?: string;
  /** Verified token audience, when the verifier checked one. */
  readonly audience?: string;
  /** Verified subject email, when the verifier checked one. */
  readonly email?: string;
}

const validatedTenantContextBrand: unique symbol = Symbol.for(
  "education-template.validated-tenant-context",
);

/**
 * Tenant context that passed bridge validation (active membership of the
 * claims-mapped user in an active institution). Nominal typing: only
 * {@link validateTenantContext} can produce it, so a raw institution id
 * from an HTTP header can never be passed as a validated context.
 */
export interface ValidatedTenantContext {
  readonly [validatedTenantContextBrand]: true;
  readonly institutionId: string;
  readonly membershipId: string;
  readonly institutionName: string;
  readonly institutionSlug: string;
  readonly institutionStatus: "active";
  readonly membershipStatus: "active";
  readonly enabledFeatures: string[];
}

/** Raw tenant selection (e.g. from X-Institution-Id) awaiting validation. */
export interface RequestedTenantContext {
  readonly institutionId: string;
  readonly membershipId?: string;
}

/** Fail-safe bridge error with a stable machine-readable check name. */
export class ClaimBridgeError extends Error {
  readonly check: string;
  constructor(check: string, message: string) {
    super(message);
    this.name = "ClaimBridgeError";
    this.check = check;
  }
}

/** Minimal executor shape used by the bridge functions. */
export type ClaimBridgeExecutor = DatabaseSecurityContextExecutor;

/** Client shape able to open the bridge transaction (Drizzle client). */
export interface ClaimBridgeClient extends DatabaseSecurityContextExecutor {
  transaction<T>(fn: (tx: ClaimBridgeExecutor) => Promise<T>): Promise<T>;
}

/**
 * Minimize and serialize verified claims for the trusted-claims channel.
 * Fails closed on any shape problem: unknown role, malformed sub, non-string
 * fields, or a payload above the SQL-side cap.
 */
export function serializeVerifiedClaims(
  claims: VerifiedDatabaseClaims,
): string {
  if (claims === null || typeof claims !== "object") {
    throw new ClaimBridgeError("claims-shape", "claims must be an object");
  }
  if (claims.role !== "authenticated" && claims.role !== "anon") {
    throw new ClaimBridgeError(
      "claims-role",
      `claims.role must be 'authenticated' or 'anon' (received ${JSON.stringify(
        claims.role,
      )})`,
    );
  }
  if (claims.sub !== undefined && !isUuid(claims.sub)) {
    throw new ClaimBridgeError(
      "claims-shape",
      "claims.sub must be a UUID when present",
    );
  }

  const minimized: Record<string, string> = { role: claims.role };
  if (claims.sub !== undefined) minimized["sub"] = claims.sub;
  if (claims.issuer !== undefined) minimized["iss"] = claims.issuer;
  if (claims.audience !== undefined) minimized["aud"] = claims.audience;
  if (claims.email !== undefined) minimized["email"] = claims.email;

  for (const [key, value] of Object.entries(minimized)) {
    if (typeof value !== "string") {
      throw new ClaimBridgeError(
        "claims-shape",
        `claims.${key} must be a string`,
      );
    }
  }

  const payload = JSON.stringify(minimized);
  const bytes = Buffer.byteLength(payload, "utf8");
  if (bytes > MAX_DATABASE_CLAIMS_BYTES) {
    throw new ClaimBridgeError(
      "claims-shape",
      `serialized claims are ${bytes} bytes; the database accepts at most ${MAX_DATABASE_CLAIMS_BYTES}`,
    );
  }
  return payload;
}

/**
 * Write verified claims into the transaction's trusted-claims channel,
 * replacing the whole local app_security plane (no cross-plane merge), and -
 * when a validated tenant context is supplied - mark it 'validated'.
 *
 * Claims are written before any role switch; the caller (or
 * {@link withRestrictedRequestContext}) assumes the request role afterwards.
 */
export async function applyVerifiedDatabaseClaims(
  tx: ClaimBridgeExecutor,
  claims: VerifiedDatabaseClaims,
  tenant?: ValidatedTenantContext,
): Promise<void> {
  const payload = serializeVerifiedClaims(claims);

  // Replace the local plane first: JWT plane and local plane never merge.
  // No caller-controlled GUCs may survive claim establishment; in particular,
  // a restricted SQL session cannot pre-seed tenant_source/application_user_id
  // or merge a local plane into the verified JWT plane.
  await setTransactionSecurityContext(tx, EMPTY_DATABASE_SECURITY_CONTEXT);
  await tx.execute(
    sql`select set_config('request.jwt.claims', ${payload}, true)`,
  );
  if (tenant !== undefined) {
    // Tenant context is accepted only through the nominal ValidatedTenantContext
    // brand produced by validateTenantContext(); raw institution/membership ids
    // are not accepted here.
    await applyValidatedTenantContext(tx, tenant);
  }
}

/**
 * Assume the database role that carries only the explicitly provisioned
 * tenant/self-scoped grants. The caller must already have verified the
 * identity and written transaction-local claims before calling this helper.
 */
export async function assumeRestrictedDatabaseRole(
  tx: ClaimBridgeExecutor,
): Promise<void> {
  const rows = await tx.execute<{ session_user: string }>(
    sql`select session_user as "session_user"`,
  );
  if (rows[0]?.session_user === "education_platform_runtime") {
    await tx.execute(sql`set local role education_platform_restricted`);
  }
}

/**
 * Mark an already-validated tenant context: institution + membership GUCs
 * plus the trusted-bridge marker read by the 0025 tenant helpers.
 */
export async function applyValidatedTenantContext(
  tx: ClaimBridgeExecutor,
  tenant: ValidatedTenantContext,
): Promise<void> {
  // Fail closed unless this value was produced by validateTenantContext().
  if (tenant?.[validatedTenantContextBrand] !== true) {
    throw new ClaimBridgeError(
      "tenant-validation",
      "tenant context must be produced by validateTenantContext()",
    );
  }

  // Re-validate independently against the database immediately before marking
  // the transaction validated. This prevents stale/revoked membership state or
  // caller-supplied matching identifiers from becoming trusted authority, and
  // it re-checks active user + active institution + active membership linkage.
  const validated = await validateTenantContext(tx, {
    institutionId: tenant.institutionId,
    membershipId: tenant.membershipId,
  });
  await tx.execute(
    sql`select set_config('app_security.institution_id', ${validated.institutionId}, true),
                set_config('app_security.membership_id', ${validated.membershipId}, true),
                set_config('app_security.tenant_source', 'validated', true)`,
  );
}

/**
 * Validate a requested tenant context against the claims already applied to
 * this transaction: the claims must resolve to an 'authenticated' request
 * role, the mapped application user must exist and be active, and the
 * membership must exist, belong to that user and institution, and be active
 * together with the institution. Anything else throws
 * (ClaimBridgeError 'role-pairing' / 'tenant-validation').
 *
 * Runs before SET LOCAL ROLE, on the trusted privileged session.
 */
export async function validateTenantContext(
  tx: ClaimBridgeExecutor,
  tenant: RequestedTenantContext,
): Promise<ValidatedTenantContext> {
  assertUuid("tenant.institutionId", tenant.institutionId);
  assertUuid("tenant.membershipId", tenant.membershipId);

  const roleRows = await tx.execute<{ request_role: string | null }>(
    sql`select "app_security"."request_role"() as "request_role"`,
  );
  const requestRole = roleRows[0]?.request_role ?? null;
  if (requestRole !== "authenticated") {
    throw new ClaimBridgeError(
      "role-pairing",
      `tenant context requires claims.role 'authenticated' (current request role: ${
        requestRole === null ? "none" : JSON.stringify(requestRole)
      })`,
    );
  }

  const rows = await tx.execute<{
    institution_id: string;
    institution_name: string;
    institution_slug: string;
    institution_status: string;
    membership_id: string;
    membership_status: string;
    enabled_features: string[];
  }>(sql`
    select
      "tenant"."institution_id"::text as "institution_id",
      "tenant"."institution_name",
      "tenant"."institution_slug",
      "tenant"."institution_status",
      "tenant"."membership_id"::text as "membership_id",
      "tenant"."membership_status",
      "tenant"."enabled_features"
    from "app_security"."request_tenant_context"(
      ${tenant.institutionId}::uuid,
      ${tenant.membershipId ?? null}::uuid
    ) as "tenant"
    limit 1`);

  const row = rows[0];
  if (row === undefined) {
    throw new ClaimBridgeError(
      "tenant-validation",
      "tenant context failed validation: no active membership of the claims-mapped application user in the requested institution",
    );
  }
  if (
    row.institution_id !== tenant.institutionId ||
    (tenant.membershipId !== undefined &&
      row.membership_id !== tenant.membershipId)
  ) {
    throw new ClaimBridgeError(
      "tenant-validation",
      "tenant context failed validation: the requested membership does not match the authenticated user and institution",
    );
  }
  if (
    row.institution_status !== "active" ||
    row.membership_status !== "active"
  ) {
    throw new ClaimBridgeError(
      "tenant-validation",
      "tenant context failed validation: institution and membership must be active",
    );
  }

  return {
    [validatedTenantContextBrand]: true,
    institutionId: row.institution_id,
    membershipId: row.membership_id,
    institutionName: row.institution_name,
    institutionSlug: row.institution_slug,
    institutionStatus: "active",
    membershipStatus: "active",
    enabledFeatures: row.enabled_features ?? [],
  };
}

export interface RestrictedRequestContextOptions {
  readonly claims: VerifiedDatabaseClaims;
  /** Raw tenant selection; validated inside the trusted transaction. */
  readonly tenant?: RequestedTenantContext;
}

/**
 * Run `fn` inside a transaction that acts as the claims' request role:
 * claims (and validated tenant) applied first, then SET LOCAL ROLE to the
 * paired namespaced role, then `fn`. Commits when `fn` resolves, rolls back
 * when it throws; settings and role never survive the transaction.
 *
 * The DB role is derived from `claims.role` - there is deliberately no way
 * to request a mismatched pairing.
 */
export async function withRestrictedRequestContext<T>(
  client: ClaimBridgeClient,
  options: RestrictedRequestContextOptions,
  fn: (tx: ClaimBridgeExecutor) => Promise<T>,
): Promise<T> {
  const { claims } = options;

  if (options.tenant !== undefined && claims.role === "anon") {
    throw new ClaimBridgeError(
      "role-pairing",
      "an anon request never receives tenant context",
    );
  }

  const dbRole = REQUEST_ROLE_NAMES[claims.role];

  return client.transaction(async (tx) => {
    await applyVerifiedDatabaseClaims(tx, claims);

    if (options.tenant !== undefined) {
      const validated = await validateTenantContext(tx, options.tenant);
      await applyValidatedTenantContext(tx, validated);
    }

    await tx.execute(sql.raw(`set local role "${dbRole}"`));
    return fn(tx);
  });
}
