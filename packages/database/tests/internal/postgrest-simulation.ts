/**
 * PostgREST-style local simulation harness (Phase 1, Prompt 5).
 *
 * Simulates what a trusted PostgREST/Supabase gateway does for one request,
 * without installing PostgREST or Supabase:
 *
 *   - {@link simulatePairedRequest} goes through the trusted claim bridge
 *     (claims -> validated tenant -> SET LOCAL ROLE derived from the claims
 *     `role`), i.e. the only supported production path.
 *   - {@link simulateRawRequest} reproduces low-level combinations directly
 *     (raw claims, manual tenant GUCs, a hand-picked session role) so the
 *     suite can prove the fail-closed edges: unknown roles, oversized
 *     payloads, claims/session mismatches, unvalidated tenant markings.
 *
 * Every simulation ROLLS BACK: the statement runs inside a transaction that
 * always ends in a rollback (a sentinel exception carries the rows out), so
 * request-role tests can never leave fixture data, settings or a role behind
 * on the pooled connection. SQL failures (e.g. 42501 privilege denied) are
 * captured as a structured outcome instead of failing the test run.
 *
 * Not a user-facing API - test infrastructure only (tests/ is not part of
 * the typecheck/lint surface).
 */
import { sql } from "drizzle-orm";
import {
  type DatabaseSecurityContext,
  setTransactionSecurityContext,
} from "../../src/security/security-context.js";
import {
  type ClaimBridgeClient,
  type RestrictedRequestContextOptions,
  withRestrictedRequestContext,
} from "../../src/security/claim-bridge.js";

const SAFE_ROLE = /^[a-z_][a-z0-9_]{0,62}$/;

export interface SimulationOutcome {
  readonly rows: Record<string, unknown>[];
  readonly error: {
    readonly code?: string;
    readonly check?: string;
    readonly message: string;
  } | null;
}

/** Sentinel: carries rows out of the transaction and forces a ROLLBACK. */
class RollbackSignal extends Error {
  readonly rows: Record<string, unknown>[];
  constructor(rows: Record<string, unknown>[]) {
    super("simulation rollback");
    this.name = "RollbackSignal";
    this.rows = rows;
  }
}

function toRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) {
    return raw as Record<string, unknown>[];
  }
  return (raw as { rows?: Record<string, unknown>[] }).rows ?? [];
}

function describeError(error: unknown): SimulationOutcome["error"] {
  if (error instanceof RollbackSignal) {
    return null;
  }
  let candidate = error as { code?: unknown; check?: unknown; message?: unknown; cause?: unknown };
  const seen = new Set<object>();
  for (let depth = 0; depth < 8; depth += 1) {
    if (
      typeof candidate.code === "string" &&
      /^[0-9A-Z]{5}$/.test(candidate.code)
    ) {
      break;
    }
    if (
      typeof candidate !== "object" ||
      candidate === null ||
      seen.has(candidate) ||
      typeof candidate.cause !== "object" ||
      candidate.cause === null
    ) {
      break;
    }
    seen.add(candidate);
    candidate = candidate.cause as typeof candidate;
  }
  const code = typeof candidate.code === "string" ? candidate.code : undefined;
  const check = typeof candidate.check === "string" ? candidate.check : undefined;
  const message =
    typeof candidate.message === "string" ? candidate.message : String(error);
  return { code, check, message };
}

/** First column of the first row as a number (count queries). */
export function countOf(outcome: SimulationOutcome): number {
  const row = outcome.rows[0];
  if (row === undefined) {
    throw new Error(`expected a row, got error: ${JSON.stringify(outcome.error)}`);
  }
  const value = Object.values(row)[0];
  return Number(value);
}

export interface PairedSimulationOptions
  extends Omit<RestrictedRequestContextOptions, "tenant"> {
  readonly tenant?: RestrictedRequestContextOptions["tenant"];
}

/**
 * Run one request through the trusted bridge and roll back. Bridge failures
 * (role pairing, tenant validation) and SQL failures come back as
 * `outcome.error`; a successful statement returns its rows.
 */
export async function simulatePairedRequest(
  db: ClaimBridgeClient,
  options: PairedSimulationOptions,
  statement: string,
): Promise<SimulationOutcome> {
  try {
    await withRestrictedRequestContext(db, options, async (tx) => {
      const rows = toRows(await tx.execute(sql.raw(statement)));
      throw new RollbackSignal(rows);
    });
    return { rows: [], error: null };
  } catch (error) {
    if (error instanceof RollbackSignal) {
      return { rows: error.rows, error: null };
    }
    return { rows: [], error: describeError(error) };
  }
}

export interface RawSimulationOptions {
  /** Raw claims: object (minimized by JSON.stringify) or prebuilt string. */
  readonly claims: string | Record<string, unknown>;
  /**
   * Session role assumed with SET LOCAL ROLE before the statement. Omit for
   * a plain trusted backend session (role = 'none').
   */
  readonly dbRole?: string;
  /**
   * Tenant GUCs written WITHOUT validation plus the trusted marker - the
   * exact shape a misbehaving writer would produce; used to prove the SQL
   * gates still hold.
   */
  readonly tenant?: {
    readonly institutionId: string;
    readonly membershipId: string;
  };
  /** Optional local app_security plane set BEFORE the claims (merge tests). */
  readonly localContext?: DatabaseSecurityContext;
}

/**
 * Run one statement with explicitly constructed request state (raw claims,
 * optional unvalidated tenant markings, optional session role), then roll
 * back. This intentionally bypasses the bridge so the suite can prove what
 * the database itself guarantees.
 */
export async function simulateRawRequest(
  db: ClaimBridgeClient,
  options: RawSimulationOptions,
  statement: string,
): Promise<SimulationOutcome> {
  try {
    await db.transaction(async (tx) => {
      if (options.localContext !== undefined) {
        await setTransactionSecurityContext(tx, options.localContext);
      }
      const payload =
        typeof options.claims === "string"
          ? options.claims
          : JSON.stringify(options.claims);
      await tx.execute(
        sql`select set_config('request.jwt.claims', ${payload}, true)`,
      );
      if (options.tenant !== undefined) {
        await tx.execute(
          sql`select set_config('app_security.institution_id', ${options.tenant.institutionId}, true),
                      set_config('app_security.membership_id', ${options.tenant.membershipId}, true),
                      set_config('app_security.tenant_source', 'validated', true)`,
        );
      }
      if (options.dbRole !== undefined) {
        if (!SAFE_ROLE.test(options.dbRole)) {
          throw new TypeError("dbRole must be a safe unquoted identifier");
        }
        await tx.execute(sql.raw(`set local role "${options.dbRole}"`));
      }
      const rows = toRows(await tx.execute(sql.raw(statement)));
      throw new RollbackSignal(rows);
    });
    return { rows: [], error: null };
  } catch (error) {
    if (error instanceof RollbackSignal) {
      return { rows: error.rows, error: null };
    }
    return { rows: [], error: describeError(error) };
  }
}
