/**
 * Canonical database security context.
 *
 * The security context describes *who the current database transaction is
 * acting as*. It is the database-side counterpart of the application's
 * identity/tenant/capability chain — it does not replace it.
 *
 * ARCHITECTURAL RULE (permanent): application-level authorization (identity ->
 * tenant context -> RBAC -> resource policy) remains primary. Row-Level
 * Security is defense-in-depth for future database-adjacent paths (Supabase
 * Realtime, signed storage, restricted client-side integrations). The
 * application must stay correct when the backend uses a privileged connection
 * that bypasses RLS.
 *
 * Two identity planes are kept strictly distinct:
 *
 *   authSubject        external authentication subject (`sub` on a Supabase /
 *                      local JWT) — mapped by application_users.auth_user_id
 *   applicationUserId  application_users.id — the application-domain identity
 *
 *   institutionId / membershipId  tenant scope of the acting membership
 *   platformAdmin                 platform authorization plane flag — global,
 *                                  never a shortcut for tenant access
 *
 * Context sources and precedence (fail closed, deterministic):
 *
 *   1. verified JWT claims  `request.jwt.claims` (PostgREST/Supabase), then
 *      `app_security.jwt_claims` (explicit/testing equivalent). When a JWT
 *      source is present it is authoritative: a malformed token, a missing
 *      `sub`, or a non-string `sub` resolves to a fully unauthenticated
 *      context, and session variables never override it. Migration 0025 adds
 *      two gates on top of that authority: the `role` claim must be exactly
 *      'authenticated' with an agreeing session request role for an identity
 *      to resolve, and the tenant scope additionally requires the trusted
 *      claim bridge's `app_security.tenant_source = 'validated'` marker.
 *   2. transaction-local context `app_security.*` (set by trusted backend or
 *      test code inside the current transaction) when no JWT source exists.
 *   3. NULL / false — unauthenticated, no tenant.
 *
 * Transaction-local only: values are written with `set_config(..., is_local =>
 * true)` so they disappear when the transaction ends. A connection returned to
 * the pool can never carry another user's tenant identity.
 *
 * No hosted Supabase dependency: local vanilla PostgreSQL is fully supported.
 * There is no hard dependency on `auth.uid()`.
 */

import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

/** PostgreSQL schema holding the security helper functions (migration 0021). */
export const APP_SECURITY_SCHEMA = "app_security";

/** Fully qualified helper functions created by migration 0021. */
export const APP_SECURITY_FUNCTIONS = {
  jwtSource: `${APP_SECURITY_SCHEMA}.jwt_source`,
  jwtClaims: `${APP_SECURITY_SCHEMA}.jwt_claims`,
  authSubject: `${APP_SECURITY_SCHEMA}.auth_subject`,
  applicationUserId: `${APP_SECURITY_SCHEMA}.application_user_id`,
  institutionId: `${APP_SECURITY_SCHEMA}.institution_id`,
  membershipId: `${APP_SECURITY_SCHEMA}.membership_id`,
  isPlatformAdmin: `${APP_SECURITY_SCHEMA}.is_platform_admin`,
} as const;

/**
 * Transaction-local GUC names written by {@link setTransactionSecurityContext}.
 * The `app_security.` prefix namespaces them away from ordinary session
 * variables; the trailing component is stable API for future RLS policies.
 */
export const SECURITY_CONTEXT_SETTINGS = {
  authSubject: `${APP_SECURITY_SCHEMA}.auth_subject`,
  applicationUserId: `${APP_SECURITY_SCHEMA}.application_user_id`,
  institutionId: `${APP_SECURITY_SCHEMA}.institution_id`,
  membershipId: `${APP_SECURITY_SCHEMA}.membership_id`,
  platformAdmin: `${APP_SECURITY_SCHEMA}.platform_admin`,
  /**
   * Claim-bridge tenant marker (migration 0025). Under a JWT source the
   * tenant scope helpers resolve values only when this reads 'validated' —
   * written exclusively by the trusted claim bridge after it validated the
   * membership. Establishing a local context clears it, so a local context
   * and a bridged tenant can never merge.
   */
  tenantSource: `${APP_SECURITY_SCHEMA}.tenant_source`,
} as const;

/**
 * JWT claim sources in resolution order: the infrastructure-verified
 * PostgREST/Supabase GUC first, the application-owned equivalent second.
 * A caller-controlled session variable can therefore never take precedence
 * over a verified production token.
 */
export const JWT_CLAIMS_SOURCES: readonly string[] = [
  "request.jwt.claims",
  `${APP_SECURITY_SCHEMA}.jwt_claims`,
];

/**
 * Input context. Optional fields are absent, not null. Establishing a context
 * replaces the whole transaction context: fields that are absent are cleared.
 */
export interface DatabaseSecurityContext {
  /** External authentication subject (`sub`). NOT application_users.id. */
  authSubject?: string;
  applicationUserId?: string;
  institutionId?: string;
  membershipId?: string;
  /** Platform authorization plane — global, never widens tenant access. */
  platformAdmin?: boolean;
}

/** The empty / unauthenticated context used for anonymous behaviour tests. */
export const EMPTY_DATABASE_SECURITY_CONTEXT: DatabaseSecurityContext = Object.freeze(
  {},
);

/** Context as resolved by the SQL helper functions (fail-closed, nullable). */
export interface ResolvedDatabaseSecurityContext {
  authSubject: string | null;
  applicationUserId: string | null;
  institutionId: string | null;
  membershipId: string | null;
  platformAdmin: boolean;
}

/**
 * Minimal executor accepted by the context helpers.
 *
 * Both `PostgresJsDatabase` and its transaction object satisfy it, so the
 * helpers reuse the existing Drizzle/postgres.js executor and transaction
 * model instead of introducing a parallel client.
 */
export interface DatabaseSecurityContextExecutor {
  execute<TRow extends Record<string, unknown>>(
    query: SQLWrapper | string,
  ): PromiseLike<TRow[]>;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_AUTH_SUBJECT_LENGTH = 255;

/** Structural UUID check — never throws, never casts blindly. */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Validate a UUID before it is sent to PostgreSQL. Throws (programming error)
 * instead of allowing malformed input to reach a policy query.
 */
export function assertUuid(field: string, value: unknown): string {
  if (!isUuid(value)) {
    throw new TypeError(`${field} must be a UUID`);
  }
  return value;
}

function normalizeOptionalUuid(
  field: string,
  value: string | undefined,
): string {
  if (value === undefined) {
    return "";
  }
  return assertUuid(field, value);
}

function normalizeAuthSubject(value: string | undefined): string {
  if (value === undefined) {
    return "";
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new TypeError("authSubject must be a non-empty string");
  }
  if (trimmed.length > MAX_AUTH_SUBJECT_LENGTH) {
    throw new TypeError(
      `authSubject must be at most ${MAX_AUTH_SUBJECT_LENGTH} characters`,
    );
  }
  return trimmed;
}

function normalizePlatformAdmin(value: boolean | undefined): string {
  if (value === undefined) {
    return "";
  }
  return value ? "true" : "false";
}

/**
 * Establish the complete security context for the *current transaction*.
 *
 * Every field is written on every call: absent fields are cleared, so the
 * resulting context is exactly `context` — no value from an earlier call in
 * the same transaction can survive. Call this inside `db.transaction(...)` /
 * `tx.transaction(...)`; `SET LOCAL` scope guarantees the context disappears
 * at COMMIT or ROLLBACK.
 *
 * Values are validated in TypeScript and re-parsed fail-closed in SQL.
 */
export async function setTransactionSecurityContext(
  tx: DatabaseSecurityContextExecutor,
  context: DatabaseSecurityContext,
): Promise<void> {
  await tx.execute(transactionSecurityContextStatement(context));
}

/**
 * Clear the transaction security context (same as establishing the empty
 * context). Useful when a transaction must continue with no identity.
 */
export async function clearTransactionSecurityContext(
  tx: DatabaseSecurityContextExecutor,
): Promise<void> {
  await setTransactionSecurityContext(tx, EMPTY_DATABASE_SECURITY_CONTEXT);
}

type SecurityContextRow = {
  auth_subject: string | null;
  application_user_id: string | null;
  institution_id: string | null;
  membership_id: string | null;
  is_platform_admin: boolean | null;
};

const EMPTY_RESOLVED_CONTEXT: ResolvedDatabaseSecurityContext = {
  authSubject: null,
  applicationUserId: null,
  institutionId: null,
  membershipId: null,
  platformAdmin: false,
};

/**
 * Read the security context as the SQL helper functions resolve it. Used by
 * tests and by future restricted-role flows to assert exactly what a policy
 * would see.
 */
/**
 * Raw call to one of the migration 0021 helper functions. The function name is
 * a module-owned constant (never user input), so inlining it as raw SQL is
 * safe; everything else stays parameterized.
 */
function callSecurityFunction(fn: string): SQL {
  return sql.raw(`${fn}()`);
}

export async function readDatabaseSecurityContext(
  tx: DatabaseSecurityContextExecutor,
): Promise<ResolvedDatabaseSecurityContext> {
  const rows = await tx.execute<SecurityContextRow>(sql`
    select
      ${callSecurityFunction(APP_SECURITY_FUNCTIONS.authSubject)} as auth_subject,
      ${callSecurityFunction(APP_SECURITY_FUNCTIONS.applicationUserId)} as application_user_id,
      ${callSecurityFunction(APP_SECURITY_FUNCTIONS.institutionId)} as institution_id,
      ${callSecurityFunction(APP_SECURITY_FUNCTIONS.membershipId)} as membership_id,
      ${callSecurityFunction(APP_SECURITY_FUNCTIONS.isPlatformAdmin)} as is_platform_admin
  `);

  const row = rows[0];
  if (!row) {
    return { ...EMPTY_RESOLVED_CONTEXT };
  }

  return {
    authSubject: row.auth_subject ?? null,
    applicationUserId: row.application_user_id ?? null,
    institutionId: row.institution_id ?? null,
    membershipId: row.membership_id ?? null,
    platformAdmin: row.is_platform_admin === true,
  };
}

/** Raw SQL that writes a context — exported for diagnostics and assertions. */
export function transactionSecurityContextStatement(
  context: DatabaseSecurityContext,
): SQL {
  return sql`
    select
      set_config(${SECURITY_CONTEXT_SETTINGS.authSubject}, ${normalizeAuthSubject(
        context.authSubject,
      )}, true),
      set_config(${SECURITY_CONTEXT_SETTINGS.applicationUserId}, ${normalizeOptionalUuid(
        "applicationUserId",
        context.applicationUserId,
      )}, true),
      set_config(${SECURITY_CONTEXT_SETTINGS.institutionId}, ${normalizeOptionalUuid(
        "institutionId",
        context.institutionId,
      )}, true),
      set_config(${SECURITY_CONTEXT_SETTINGS.membershipId}, ${normalizeOptionalUuid(
        "membershipId",
        context.membershipId,
      )}, true),
      set_config(${SECURITY_CONTEXT_SETTINGS.platformAdmin}, ${normalizePlatformAdmin(
        context.platformAdmin,
      )}, true),
      set_config(${SECURITY_CONTEXT_SETTINGS.tenantSource}, ${""}, true)
  `;
}
