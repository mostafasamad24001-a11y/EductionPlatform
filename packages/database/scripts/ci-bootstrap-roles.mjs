/**
 * GitHub Actions disposable PostgreSQL 18 fixture ONLY.
 * Create cluster-level role identities before 0055/0056, and prepare both
 * fixture databases for the migration runner's explicit object-owner role.
 * Never use this script for a local persistent or hosted database.
 */
import postgres from "postgres";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const owner = "education_platform_owner";
const migrator = "education_platform_migrator";
const runtime = "education_platform_runtime";
const restricted = "education_platform_restricted";
const authenticated = "education_platform_authenticated";
const anon = "education_platform_anon";

export function validateCiRoleEnvironment(env) {
  if (env.CI !== "true" || env.GITHUB_ACTIONS !== "true" ||
      env.NODE_ENV !== "test" || env.DB_TEST_CONFIRMATION !== "development") {
    throw new Error("CI role bootstrap requires the GitHub Actions disposable test fixture.");
  }
  function checkedUrl(key, database) {
    let url;
    try { url = new URL(env[key]); } catch { throw new Error(`Invalid ${key}`); }
    if (!["postgres:", "postgresql:"].includes(url.protocol) ||
        !["127.0.0.1", "localhost"].includes(url.hostname) ||
        url.port !== "5432" || url.username !== "postgres" ||
        url.pathname !== `/${database}` || url.search || url.hash) {
      throw new Error(`Refusing unexpected CI database identity for ${key}`);
    }
    if (!url.password) throw new Error(`Missing disposable admin authentication for ${key}`);
    return url;
  }
  const dev = checkedUrl("DATABASE_URL", "app_dev");
  const test = checkedUrl("TEST_DATABASE_URL", "app_test");
  const migration = checkedUrl("DATABASE_MIGRATION_URL", "app_dev");
  if (dev.hostname !== test.hostname || dev.port !== test.port ||
      dev.password !== test.password || dev.href !== migration.href) {
    throw new Error("CI fixture databases must share the same explicit service endpoint.");
  }
  const password = env.TEST_DATABASE_ROLE_PASSWORD;
  // The workflow generates fresh 256-bit hex on every job. No SQL interpolation
  // of arbitrary text and no password printed to build logs.
  if (typeof password !== "string" || !/^[a-f0-9]{64}$/.test(password)) {
    throw new Error("Missing generated CI-only role credential.");
  }
  const admin = new URL(dev);
  admin.pathname = "/postgres";
  return { admin: admin.href, dev: dev.href, test: test.href, password };
}

async function bootstrapCiRoles(target) {
  const admin = postgres(target.admin, { max: 1, onnotice: () => {} });
  try {
    const [identity] = await admin`SELECT current_database() AS db, session_user AS login,
      current_setting('server_version_num')::integer AS version,
      (SELECT rolsuper FROM pg_roles WHERE rolname = session_user) AS superuser`;
    if (identity?.db !== "postgres" || identity.login !== "postgres" ||
        identity.version < 180000 || identity.version >= 190000 ||
        identity.superuser !== true) {
      throw new Error("Unexpected CI PostgreSQL service identity.");
    }
    const databases = await admin`SELECT datname FROM pg_database ORDER BY datname`;
    const expected = ["app_dev", "app_test", "postgres", "template0", "template1"];
    if (JSON.stringify(databases.map(({ datname }) => datname)) !== JSON.stringify(expected)) {
      throw new Error("Refusing a cluster other than the two-database CI fixture.");
    }
    const existing = await admin`SELECT rolname FROM pg_roles
      WHERE rolname IN ${admin([owner, migrator, runtime, restricted, authenticated, anon])}`;
    if (existing.length) {
      throw new Error("CI role bootstrap expects a fresh service without application roles.");
    }

    // Explicit safe attributes, authenticated LOGIN only for migrator/runtime.
    // Nothing is created in a historical migration or its ledger.
    const safe = "NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS";
    await admin.begin(async tx => {
      await tx.unsafe("SET LOCAL password_encryption = 'scram-sha-256'");
      for (const role of [owner, restricted, authenticated, anon]) {
        await tx.unsafe(`CREATE ROLE "${role}" NOLOGIN ${safe}`);
      }
      for (const role of [migrator, runtime]) {
        await tx.unsafe(`CREATE ROLE "${role}" LOGIN ${safe} PASSWORD '${target.password}'`);
      }
      await tx.unsafe(`GRANT "${owner}" TO "${migrator}" WITH ADMIN FALSE, INHERIT FALSE, SET TRUE`);
      await tx.unsafe(`GRANT "${restricted}" TO "${runtime}" WITH ADMIN FALSE, INHERIT FALSE, SET TRUE`);
    });
    // Database ownership permits the designated NOLOGIN owner to create the
    // application schemas and objects; the test client remains a fixture admin.
    for (const name of ["app_dev", "app_test"]) {
      await admin.unsafe(`ALTER DATABASE "${name}" OWNER TO "${owner}"`);
    }
  } finally {
    await admin.end();
  }

  // auth.users is an external identity-provider stub created by
  // local:db:prepare. Give the object owner only the required FK access.
  for (const url of [target.dev, target.test]) {
    const client = postgres(url, { max: 1, onnotice: () => {} });
    try {
      await client.begin(async tx => {
        await tx.unsafe(`GRANT USAGE ON SCHEMA auth TO "${owner}"`);
        await tx.unsafe(`GRANT REFERENCES ON TABLE auth.users TO "${owner}"`);
      });
    } finally {
      await client.end();
    }
  }

  // Verify actual authenticated login before migrations. The test service must
  // not silently use trust authentication or give runtime an owner membership.
  for (const [role, assumed] of [[runtime, restricted], [migrator, owner]]) {
    const url = new URL(target.test);
    url.username = role;
    url.password = target.password;
    const client = postgres(url.href, { max: 1, connect_timeout: 5, onnotice: () => {} });
    try {
      await client.begin(async tx => {
        const [before] = await tx`SELECT session_user AS login, current_user AS role`;
        if (before?.login !== role || before.role !== role) {
          throw new Error("Unexpected authenticated CI role identity.");
        }
        await tx.unsafe(`SET LOCAL ROLE "${assumed}"`);
        const [after] = await tx`SELECT session_user AS login, current_user AS role`;
        if (after?.login !== role || after.role !== assumed) {
          throw new Error("CI role could not assume its approved role.");
        }
      });
    } finally {
      await client.end();
    }
    // Explicitly require password rejection; merely opening a session on a
    // trust-authenticated fixture must not count as authentication evidence.
    url.password = "invalid-" + target.password;
    const wrong = postgres(url.href, { max: 1, connect_timeout: 5, onnotice: () => {} });
    let rejected = false;
    try {
      await wrong`SELECT 1`;
    } catch (error) {
      if (error?.code !== "28P01") throw error;
      rejected = true;
    } finally {
      await wrong.end();
    }
    if (!rejected) throw new Error("CI role authentication accepted an invalid password.");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await bootstrapCiRoles(validateCiRoleEnvironment(process.env));
    console.log("CI role prerequisites and object ownership prepared.");
  } catch (error) {
    // A SQLSTATE is diagnostic but never contains URL or credential data.
    const state = typeof error?.code === "string" && /^[0-9A-Z]{5}$/.test(error.code) ? ` (SQLSTATE ${error.code})` : "";
    console.error(`CI role bootstrap failed${state}. Check disposable service identity, role prerequisites, authentication and database ownership.`);
    process.exitCode = 1;
  }
}
