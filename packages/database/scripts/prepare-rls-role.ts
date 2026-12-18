/**
 * Idempotent restricted-role provisioning for Row-Level Security.
 *
 * Run from the repository root:  pnpm local:db:prepare-rls-role
 * (also the final step of       pnpm local:db:prepare)
 *
 * Pass --database=TEST_DATABASE_URL to provision against the disposable test
 * target instead of the development target (the database integration tests
 * also self-provision through ensureRestrictedRole, so CI never depends on
 * this script).
 *
 * Roles are cluster-level objects, which is why this lives in tooling instead
 * of migration 0022: a fresh migration replay must succeed before any role
 * exists (the policies are scoped TO PUBLIC and never name a role). This
 * script is safe to repeat and reconciles drift:
 *   1. load the workspace-root .env (process environment wins)
 *   2. fail closed if the local contract is unsafe
 *   3. ensure the role exists with safe attributes (NOLOGIN, no superuser,
 *      no createdb / createrole / bypassrls / replication)
 *   4. refuse if the role owns any relation
 *   5. provision (or verify) the two PostgREST-style request roles for the
 *      claim simulation: education_platform_authenticated (full restricted
 *      set) and education_platform_anon (SELECT on four representative
 *      tables only) - both NOLOGIN, both fail-safe on name collision
 *   6. revoke everything, then grant the minimum derived from the
 *      tenant-ownership and global-exposure registries: schema USAGE,
 *      SELECT/INSERT/UPDATE/DELETE on the DIRECT_TENANT and TRANSITIVE_TENANT
 *      tables, SELECT-only on SELF_ONLY exposures, EXECUTE on the
 *      app_security helpers
 *
 * Output never contains a connection string or a credential.
 */
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { loadEnvFile } from "../src/env/local-env.js";
import {
  TestDatabaseGuardError,
  assertLocalDevelopmentDatabaseUrl,
  assertSafeTestDatabaseUrl,
} from "../src/env/test-database-guard.js";
import {
  RESTRICTED_ROLE_NAME,
  ensureRestrictedRole,
} from "../src/security/restricted-role.js";
import { ensureRequestSimulationRoles } from "../src/security/request-roles.js";

const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));

class RlsRoleError extends Error {
  readonly check: string;
  constructor(check: string, message: string) {
    super(message);
    this.name = "RlsRoleError";
    this.check = check;
  }
}

function abort(check: string, message: string): never {
  throw new RlsRoleError(check, message);
}

/** Redact any connection string before it can reach stdout/stderr. */
function sanitize(message: string): string {
  return message.replace(/(postgres(?:ql)?:\/\/)\S+/gi, "$1[redacted]");
}

type TargetKey = "DATABASE_URL" | "TEST_DATABASE_URL";

/**
 * Which half of the split-database contract to provision against:
 *   DATABASE_URL      (default) - the development target
 *   TEST_DATABASE_URL           - the disposable test target
 * The role itself is cluster-level; the target only decides which database
 * session provisions it.
 */
function targetKeyOf(): TargetKey {
  const arg = process.argv.find((value) => value.startsWith("--database="));
  if (arg === undefined) {
    return "DATABASE_URL";
  }
  const key = arg.slice("--database=".length);
  if (key === "DATABASE_URL" || key === "TEST_DATABASE_URL") {
    return key;
  }
  abort("args", "--database must be DATABASE_URL or TEST_DATABASE_URL");
}

async function main(): Promise<void> {
  if (!loadEnvFile(ROOT_ENV_FILE)) {
    abort("env-file", "root .env not found - run: cp .env.example .env");
  }

  // Fail closed before any DDL: local, non-production, and not the test DB
  // unless explicitly requested through the same guards local-db-prepare uses.
  assertLocalDevelopmentDatabaseUrl(process.env);
  assertSafeTestDatabaseUrl(process.env);

  const targetKey = targetKeyOf();
  const targetUrl = process.env[targetKey];
  if (targetUrl === undefined || targetUrl.trim() === "") {
    abort("env", `${targetKey} is required`);
  }

  const client = postgres(targetUrl.trim(), { max: 1, onnotice: () => {} });
  const db = drizzle(client);
  try {
    const report = await ensureRestrictedRole(db);
    const state = report.created ? "created" : "already present";
    const reconciliation =
      report.reconciledAttributes.length > 0
        ? `, reconciled ${report.reconciledAttributes.join("/")}`
        : "";
    console.log(
      `LOCAL DB PASS [rls-role]: ${state} ${report.role} ` +
        `(${report.grantedTables} tenant tables + ${report.grantedReadOnlyTables} read-only, ` +
        `${report.grantedFunctions} functions granted${reconciliation})`,
    );
    const requestRoles = await ensureRequestSimulationRoles(db);
    const auth = requestRoles.authenticated;
    const anon = requestRoles.anon;
    console.log(
      `LOCAL DB PASS [request-roles]: ` +
        `${auth.role} (${auth.grantedTables} tenant DML + ${auth.grantedReadOnlyTables} read-only), ` +
        `${anon.role} (SELECT on ${anon.grantedReadOnlyTables} representative tables)`,
    );
    console.log(`LOCAL DB OK: ${targetKey} ready for restricted RLS use`);
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  const check =
    error instanceof RlsRoleError
      ? error.check
      : error instanceof TestDatabaseGuardError
        ? "local-contract"
        : "internal";
  const detail =
    error instanceof Error ? error.message : "unexpected role provisioning error";
  console.error(`LOCAL DB FAIL [${check}]: ${sanitize(detail)}`);
  process.exitCode = 1;
});
