#!/usr/bin/env node
/* eslint-disable no-undef */
/**
 * Local verification gate — one command that proves the local-first
 * foundation end to end: environment contract, script syntax, database
 * determinism (seed -> migrate -> seed), and API auth behaviour.
 *
 * Usage:
 *   pnpm local:verify
 *
 * Phases (fail-fast between phases; within a phase every check runs):
 *   1. env contract   effective environment (process values override root .env):
 *                     loopback dev + test databases (distinct),
 *                     DB_TEST_CONFIRMATION=development, AUTH_MODE=local,
 *                     AUTH_LOCAL_JWT_SECRET >= 32 chars, VITE_AUTH_MODE=local,
 *                     no hosted/cloud credentials (key names only, never values)
 *   2. script syntax   node --check over scripts/*.mjs and scripts/lib/*.mjs
 *   3. system seed     roles=3, permissions=31, role_permissions=58 (frozen)
 *   4. demo seed       frozen demo-universe counts (baseline S1)
 *   5. migrate         idempotent re-run exits 0
 *   6. demo seed again counts identical to S1 and the frozen baseline (S2)
 *   7. API checks      boot (or reuse) the API, then: health, ready, guard,
 *                      3 persona logins, /auth/local/me, /me, institutions,
 *                      authorization roles+permissions, the member-safe
 *                      effective institution settings (exact 8-key projection,
 *                      readable by admin AND student, private/no-store,
 *                      timezone/support write->read round trip),
 *                      persona reject 403,
 *                      garbage token 401, refresh 200, the institution
 *                      lifecycle walk (create 201 + slug conflict 409, the
 *                      suspend/reactivate/archive state machine with 400/409
 *                      guards, platform-actor audit rows committed in-transaction,
 *                      the global user directory (guard, exact safe projection,
 *                      search/sort validation, detail 404, GET-only routes),
 *                      all on a swept throwaway tenant), and the realtime
 *                      transport: 401/400/403 guards, an SSE `connected`
 *                      frame, USER-scoped delivery to one membership only,
 *                      INSTITUTION-scoped delivery to the owning tenant only
 *                      (via a throwaway second institution), and a state
 *                      restore that leaves the frozen baselines untouched
 *
 * Exit 0 only when every check passes; failures are named and exit 1.
 * The temporary API server is always torn down before the script ends.
 * Never prints a secret value (key names and lengths only).
 */
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import path from "node:path";
import {
  API_DIR,
  API_V1,
  SCRIPTS_DIR,
  diffCounts,
  isLoopbackHostname,
  killTree,
  loadRootEnv,
  log,
  parseCountLines,
  pickCounts,
  readRootEnv,
  request,
  runCommand,
  runPnpm,
  spawnCommand,
  waitForHttp,
} from "./lib/local-common.mjs";

const SYSTEM_TIMEOUT_MS = 120000;
const API_BOOT_TIMEOUT_MS = 30000;
const SMOKE_TIMEOUT_MS = 60000;
/** Slot used by the realtime smoke session (inside the demo Term 1 window). */
const SMOKE_SESSION_DATE = "2025-09-22";
const SMOKE_SESSION_START = "14:00";
/** Client-facing realtime envelope — a delivery must never widen it. */
const EVENT_FIELDS = [
  "id",
  "institutionId",
  "occurredAt",
  "resourceId",
  "scope",
  "type",
  "version",
];
const CONNECTED_FIELDS = [
  "connectionId",
  "heartbeatIntervalMs",
  "institutionId",
  "version",
];

/** Frozen baselines — changed only by an explicit, reviewed product change. */
const EXPECTED_SYSTEM = {
  roles: 3,
  // P10 (Phase-8 closure) pin refresh: PermissionKey union = 31 keys and
  // ROLE_PERMISSION_MAPPINGS = 12 student + 19 teacher + 27 admin = 58 rows
  // (Phase-8 added support.cases.create / support.cases.manage and granted
  // attendance.read to student; the frozen 29/55 predated that seed change).
  permissions: 31,
  role_permissions: 58,
};

const EXPECTED_DEMO = {
  academicCohorts: 4,
  academicEnrollments: 20,
  academicLevels: 1,
  academicPrograms: 1,
  academicTerms: 4,
  academicYears: 1,
  announcements: 2,
  applicationUsers: 8,
  assessmentQuestionChoices: 2,
  assessmentQuestions: 2,
  assessments: 1,
  assignments: 2,
  assignmentSubmissions: 5,
  attendanceRecords: 5,
  auditLogs: 4,
  authUsers: 8,
  contentItems: 2,
  gradeEntries: 6,
  gradeEntryHistory: 6,
  gradeItems: 2,
  institutions: 1,
  membershipRoles: 8,
  memberships: 8,
  notificationRecipients: 10,
  notifications: 2,
  offeringEnrollments: 20,
  platformAdministrators: 1,
  rooms: 2,
  scheduledSessions: 4,
  scheduledSessionTeachers: 4,
  sessionTypes: 2,
  subjectOfferings: 4,
  subjects: 4,
  teachingAssignments: 4,
};

const FORBIDDEN_ENV_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "VITE_SUPABASE_URL",
  "VITE_SUPABASE_ANON_KEY",
  "SMTP_HOST",
  "SMTP_PORT",
  "SENDGRID_API_KEY",
  "CLOUDFLARE_API_TOKEN",
  "RENDER_API_KEY",
  "VERCEL_TOKEN",
  "SENTRY_DSN",
];

const failures = [];
let checkCount = 0;

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function recordPass(name, detail) {
  checkCount += 1;
  log("local-verify", `PASS [${name}]${detail ? `: ${detail}` : ""}`);
}

function recordFail(name, detail) {
  checkCount += 1;
  failures.push(`${name}: ${detail}`);
  log("local-verify", `FAIL [${name}]: ${detail}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    recordPass(name, detail);
    return true;
  } catch (error) {
    recordFail(name, error instanceof Error ? error.message : String(error));
    return false;
  }
}

function assertLoopbackPostgres(env, key) {
  const value = env[key];
  ensure(typeof value === "string" && value.length > 0, `${key} is not set`);
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${key} is not a valid URL`);
  }
  ensure(
    parsed.protocol === "postgres:" || parsed.protocol === "postgresql:",
    `${key} must be a postgres URL, got protocol "${parsed.protocol}"`,
  );
  ensure(
    isLoopbackHostname(parsed.hostname),
    `${key} must be a loopback host, got "${parsed.hostname}"`,
  );
  return parsed;
}

// ---------------------------------------------------------------------------
// Phase 1: environment contract
// ---------------------------------------------------------------------------
function checkEnvContract() {
  const fileEnv = readRootEnv();
  ensure(fileEnv !== null, ".env is missing at the workspace root (run: pnpm local:bootstrap)");
  const env = { ...fileEnv, ...process.env };

  const dev = assertLoopbackPostgres(env, "DATABASE_URL");
  const test = assertLoopbackPostgres(env, "TEST_DATABASE_URL");
  ensure(
    env["DATABASE_URL"] !== env["TEST_DATABASE_URL"],
    "DATABASE_URL and TEST_DATABASE_URL must be different databases",
  );
  ensure(dev.pathname !== test.pathname, "test database name must differ from the development database name");
  ensure(
    env["DB_TEST_CONFIRMATION"] === "development",
    'DB_TEST_CONFIRMATION must be exactly "development"',
  );
  ensure(env["AUTH_MODE"] === "local", 'AUTH_MODE must be "local"');
  ensure(env["VITE_AUTH_MODE"] === "local", 'VITE_AUTH_MODE must be "local"');

  const secret = env["AUTH_LOCAL_JWT_SECRET"];
  ensure(
    typeof secret === "string" && secret.length >= 32,
    "AUTH_LOCAL_JWT_SECRET must be present and at least 32 characters",
  );

  const present = FORBIDDEN_ENV_KEYS.filter((key) => {
    return [fileEnv[key], process.env[key]].some(
      (value) => typeof value === "string" && value.trim().length > 0,
    );
  });
  ensure(
    present.length === 0,
    `hosted/cloud keys must be empty in .env and the process environment: ${present.join(", ")}`,
  );
  return `AUTH_MODE=local, loopback dev+test databases distinct, secret ${secret.length} chars (value withheld)`;
}

// ---------------------------------------------------------------------------
// Phase 2: script syntax
// ---------------------------------------------------------------------------
async function checkScriptSyntax() {
  const files = [
    ...readdirSync(SCRIPTS_DIR).filter((name) => name.endsWith(".mjs")),
    ...readdirSync(path.join(SCRIPTS_DIR, "lib"))
      .filter((name) => name.endsWith(".mjs"))
      .map((name) => path.join("lib", name)),
  ];
  ensure(files.length >= 5, `expected at least 5 scripts, found ${files.length}`);
  for (const relative of files) {
    const absolute = path.join(SCRIPTS_DIR, relative);
    const result = await runCommand(process.execPath, ["--check", absolute], {
      capture: true,
      shell: false,
      timeoutMs: 20000,
    });
    ensure(
      result.code === 0,
      `node --check failed for ${relative}: ${(result.stderr || result.stdout).trim().split("\n")[0]}`,
    );
  }
  return `${files.length} scripts pass node --check`;
}

// ---------------------------------------------------------------------------
// Phase 3/4/6: seeds and migration
// ---------------------------------------------------------------------------
async function runSeed(label, script) {
  const result = await runPnpm([script], {
    capture: true,
    echo: true,
    timeoutMs: SYSTEM_TIMEOUT_MS,
  });
  ensure(result.code === 0, `${label} exited with code ${result.code}`);
  return parseCountLines(`${result.stdout}\n${result.stderr}`);
}

function assertCounts(label, parsed, frozen) {
  const picked = pickCounts(parsed, Object.keys(frozen));
  const problems = diffCounts(frozen, picked);
  ensure(
    problems.length === 0,
    `${label} count mismatch: ${problems.join("; ")}`,
  );
}

// ---------------------------------------------------------------------------
// Phase 7: API checks
// ---------------------------------------------------------------------------
/** Read the edu_refresh / edu_csrf pair a login (or refresh) set. */
const readSessionCookies = (headers) => {
  const entries =
    headers && typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  const read = (name) => {
    const hit = entries.find((entry) => entry.startsWith(`${name}=`));
    return hit ? hit.slice(name.length + 1).split(";")[0] : "";
  };
  const refresh = read("edu_refresh");
  const csrf = read("edu_csrf");
  return { refresh, csrf, header: `edu_refresh=${refresh}; edu_csrf=${csrf}` };
};

const login = async (email) => {
  const response = await request(
    `${API_V1}/auth/local/login`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "local-dev" }),
    },
    5000,
  );
  ensure(response.ok && response.status === 200, `login for ${email} returned ${response.status}, expected 200`);
  ensure(response.json?.success === true && typeof response.json?.data?.token === "string", `login for ${email} did not return a local token`);
  ensure(response.json.data.source === "local", `login for ${email} source is not "local"`);
  return { ...response.json.data, cookies: readSessionCookies(response.headers) };
};

const authedGet = async (path, token, institutionId) => {
  const headers = { authorization: `Bearer ${token}` };
  if (institutionId) headers["x-institution-id"] = institutionId;
  return request(`${API_V1}${path}`, { headers }, 5000);
};

async function apiPhase() {
  let adminToken;
  let adminSession;
  let teacherToken;
  let studentToken;
  let institutionId;

  await check("api-health", async () => {
    const health = await request(`${API_V1}/health`, {}, 3000);
    ensure(health.ok && health.status === 200 && health.json?.status === "ok", "GET /health did not report 200 status ok");
    ensure(typeof health.json?.version === "string" && health.json.version.length > 0, "GET /health missing version string");
    return `200 status:"ok" version ${health.json.version}`;
  });

  await check("api-ready", async () => {
    const ready = await request(`${API_V1}/health/ready`, {}, 3000);
    ensure(ready.ok && ready.status === 200 && ready.json?.status === "ready", "GET /health/ready did not report 200 status ready");
    return '200 status:"ready"';
  });

  await check("api-auth-guard", async () => {
    const guard = await request(`${API_V1}/platform/administrators`, {}, 3000);
    ensure(guard.ok && guard.status === 401, `unauthenticated GET /platform/administrators returned ${guard.status}, expected 401`);
    return "401 without credentials";
  });

  await check("login-admin", async () => {
    const admin = await login("admin@education-template.local");
    ensure(admin.role === "admin", `admin role is "${admin.role}"`);
    adminToken = admin.token;
    adminSession = admin.cookies;
    ensure(adminSession.refresh.length > 0 && adminSession.csrf.length > 0, "admin login did not set the session cookie pair");
    return "200 role admin, source local";
  });

  await check("login-teacher", async () => {
    const teacher = await login("teacher1@education-template.local");
    ensure(teacher.role === "teacher", `role is "${teacher.role}"`);
    teacherToken = teacher.token;
    return "200 role teacher, source local";
  });

  await check("login-student", async () => {
    const student = await login("student1@education-template.local");
    ensure(student.role === "student", `role is "${student.role}"`);
    studentToken = student.token;
    return "200 role student, source local";
  });

  await check("auth-local-me", async () => {
    ensure(adminToken, "admin login unavailable");
    const response = await authedGet("/auth/local/me", adminToken);
    ensure(response.ok && response.status === 200, `GET /auth/local/me returned ${response.status}, expected 200`);
    ensure(response.json?.data?.email === "admin@education-template.local", "unexpected persona email");
    ensure(response.json.data.source === "local", "source is not local");
    return "200 persona identity, source local";
  });

  await check("identity-me", async () => {
    ensure(adminToken, "admin login unavailable");
    const response = await authedGet("/me", adminToken);
    ensure(response.ok && response.status === 200, `GET /me returned ${response.status}, expected 200`);
    ensure(response.json?.data?.user?.email === "admin@education-template.local", "unexpected application identity");
    return "200 application identity";
  });

  await check("me-institutions", async () => {
    ensure(adminToken, "admin login unavailable");
    const response = await authedGet("/me/institutions", adminToken);
    ensure(response.ok && response.status === 200, `GET /me/institutions returned ${response.status}, expected 200`);
    const institutions = response.json?.data?.institutions;
    ensure(Array.isArray(institutions) && institutions.length >= 1, "expected at least one institution");
    institutionId = institutions[0]?.id;
    ensure(typeof institutionId === "string" && institutionId.length > 0, "institution id missing");
    return `${institutions.length} institution(s)`;
  });

  await check("authorization-context", async () => {
    ensure(adminToken && institutionId, "admin login or institution unavailable");
    const response = await authedGet("/me/authorization", adminToken, institutionId);
    ensure(response.ok && response.status === 200, `GET /me/authorization returned ${response.status}, expected 200`);
    const data = response.json?.data;
    ensure(data?.institutionId === institutionId, "institutionId mismatch");
    ensure(Array.isArray(data?.roles) && data.roles.includes("admin"), `roles ${JSON.stringify(data?.roles)} do not include "admin"`);
    ensure(Array.isArray(data?.permissions) && data.permissions.length >= 1, "expected at least one permission");
    return `${data.roles.length} role(s), ${data.permissions.length} permission(s)`;
  });

  await check("institution-config", async () => {
    ensure(adminToken && institutionId, "admin login or institution unavailable");
    const headers = { authorization: `Bearer ${adminToken}`, "x-institution-id": institutionId };

    const current = await request(`${API_V1}/institution-config`, { headers }, 5000);
    ensure(current.ok && current.status === 200, `GET /institution-config returned ${current.status}, expected 200`);
    const before = current.json?.data;
    ensure(before && typeof before.version === "number", "config payload missing version");
    ensure(before.institutionId === institutionId, "config institutionId mismatch");
    ensure(Boolean(before.localization?.timezone) && Boolean(before.localization?.defaultLocale), "localization missing from aggregate");

    // Stale expectedVersion is a 409 with no write.
    const stale = await request(`${API_V1}/institution-config`, {
      method: "PATCH",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ expectedVersion: before.version + 999, weekStartDay: 2 }),
    }, 5000);
    ensure(stale.status === 409 && stale.json?.error?.code === "CONFIG_VERSION_CONFLICT", `stale PATCH returned ${stale.status} ${stale.json?.error?.code}, expected 409 CONFIG_VERSION_CONFLICT`);

    // Teacher does not hold institutions.manage, so the surface is closed.
    const teacherGet = await request(`${API_V1}/institution-config`, {
      headers: { authorization: `Bearer ${teacherToken}`, "x-institution-id": institutionId },
    }, 5000);
    ensure(teacherGet.status === 403, `teacher GET /institution-config returned ${teacherGet.status}, expected 403`);

    // Reversible write: flip weekStartDay, then flip it back. Ends where it
    // started; both writes are audited by design (the audit row makes the
    // trail complete, not clean).
    const patchable = { ...headers, "content-type": "application/json" };
    const alt = before.localization.weekStartDay === 0 ? 1 : 0;
    const changed = await request(`${API_V1}/institution-config`, {
      method: "PATCH",
      headers: patchable,
      body: JSON.stringify({ expectedVersion: before.version, weekStartDay: alt }),
    }, 5000);
    ensure(changed.ok && changed.status === 200, `PATCH flip returned ${changed.status}`);
    ensure(changed.json?.data?.version === before.version + 1, `version is ${changed.json?.data?.version}, expected ${before.version + 1}`);
    ensure(changed.json?.data?.localization?.weekStartDay === alt, "weekStartDay not applied");

    const restored = await request(`${API_V1}/institution-config`, {
      method: "PATCH",
      headers: patchable,
      body: JSON.stringify({ expectedVersion: before.version + 1, weekStartDay: before.localization.weekStartDay }),
    }, 5000);
    ensure(restored.ok && restored.status === 200, `PATCH restore returned ${restored.status}`);
    ensure(restored.json?.data?.localization?.weekStartDay === before.localization.weekStartDay, "weekStartDay not restored");
    ensure(restored.json?.data?.version === before.version + 2, `version is ${restored.json?.data?.version}, expected ${before.version + 2}`);

    return `200 aggregate v${before.version}, 409 conflict, 403 teacher, reversible PATCH -> v${before.version + 2} (restored)`;
  });

  await check("institution-operational-settings", async () => {
    ensure(adminToken && studentToken && institutionId, "tokens or institution unavailable");
    const headers = { authorization: `Bearer ${adminToken}`, "x-institution-id": institutionId };

    // 1. Member-safe projection: the tenant's operational settings and
    //    NOTHING else (deny-by-default allow-list, no admin-only fields).
    const admin = await request(`${API_V1}/institution-config/effective`, { headers }, 5000);
    ensure(admin.ok && admin.status === 200, `admin GET /institution-config/effective returned ${admin.status}, expected 200`);
    const cache = admin.headers?.get?.("cache-control") ?? "";
    ensure(cache.includes("private") && cache.includes("no-store"), `effective cache-control "${cache}" is not private, no-store`);

    const effective = admin.json?.data;
    ensure(effective && typeof effective === "object" && !Array.isArray(effective), "effective payload missing");

    const ALLOWED_KEYS = [
      "institutionId",
      "timezone",
      "defaultLocale",
      "supportedLocales",
      "weekStartDay",
      "defaultAcademicYearId",
      "supportEmail",
      "supportUrl",
    ];
    const actualKeys = Object.keys(effective).sort();
    const leaked = actualKeys.filter((key) => !ALLOWED_KEYS.includes(key));
    const absent = ALLOWED_KEYS.filter((key) => !actualKeys.includes(key));
    ensure(leaked.length === 0, `effective response leaked key(s): ${leaked.join(", ")}`);
    ensure(absent.length === 0, `effective response missing key(s): ${absent.join(", ")}`);

    ensure(effective.institutionId === institutionId, "effective institutionId mismatch");
    ensure(typeof effective.timezone === "string" && effective.timezone.length > 0, "effective timezone missing");
    ensure(Array.isArray(effective.supportedLocales) && effective.supportedLocales.length >= 1, "effective supportedLocales empty");
    ensure(Number.isInteger(effective.weekStartDay) && effective.weekStartDay >= 0 && effective.weekStartDay <= 6, `weekStartDay ${effective.weekStartDay} out of range 0..6`);
    ensure(effective.defaultAcademicYearId === null || typeof effective.defaultAcademicYearId === "string", "defaultAcademicYearId has an unexpected type");

    // 2. Readable by a student: the shell renders timezone/week start for
    //    every member, so this cannot sit behind institutions.manage (the
    //    aggregate above is 403 for the teacher persona).
    const student = await authedGet("/institution-config/effective", studentToken, institutionId);
    ensure(student.ok && student.status === 200, `student GET /institution-config/effective returned ${student.status}, expected 200`);
    ensure(student.json?.data?.timezone === effective.timezone, "student sees a different timezone than admin");
    ensure(student.json?.data?.weekStartDay === effective.weekStartDay, "student sees a different week start than admin");

    // 3. Write -> read round trip, restored to the exact starting values.
    const current = await request(`${API_V1}/institution-config`, { headers }, 5000);
    ensure(current.ok && current.status === 200, `GET /institution-config returned ${current.status}`);
    const before = current.json?.data;
    ensure(before && typeof before.version === "number", "config payload missing version");
    const baseline = {
      timezone: before.localization.timezone,
      weekStartDay: before.localization.weekStartDay,
      supportEmail: before.communication.supportEmail,
      supportUrl: before.communication.supportUrl,
      version: before.version,
    };

    const nextTimezone = baseline.timezone === "Asia/Baghdad" ? "Europe/London" : "Asia/Baghdad";
    const nextEmail = "support@operational-settings.local";
    const nextUrl = "https://education-template.local/support";

    const patched = await request(`${API_V1}/institution-config`, {
      method: "PATCH",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        expectedVersion: baseline.version,
        timezone: nextTimezone,
        supportEmail: nextEmail,
        supportUrl: nextUrl,
      }),
    }, 5000);
    ensure(patched.ok && patched.status === 200, `PATCH operational settings returned ${patched.status}, expected 200`);

    const afterWrite = await request(`${API_V1}/institution-config/effective`, { headers }, 5000);
    ensure(afterWrite.ok && afterWrite.status === 200, `effective re-read returned ${afterWrite.status}, expected 200`);
    ensure(afterWrite.json?.data?.timezone === nextTimezone, `effective timezone is "${afterWrite.json?.data?.timezone}", expected "${nextTimezone}"`);
    ensure(afterWrite.json?.data?.supportEmail === nextEmail, `effective supportEmail is "${afterWrite.json?.data?.supportEmail}", expected "${nextEmail}"`);
    ensure(afterWrite.json?.data?.supportUrl === nextUrl, `effective supportUrl is "${afterWrite.json?.data?.supportUrl}", expected "${nextUrl}"`);

    const restored = await request(`${API_V1}/institution-config`, {
      method: "PATCH",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        expectedVersion: baseline.version + 1,
        timezone: baseline.timezone,
        weekStartDay: baseline.weekStartDay,
        supportEmail: baseline.supportEmail,
        supportUrl: baseline.supportUrl,
      }),
    }, 5000);
    ensure(restored.ok && restored.status === 200, `PATCH restore returned ${restored.status}, expected 200`);

    const final = await request(`${API_V1}/institution-config/effective`, { headers }, 5000);
    ensure(final.ok && final.status === 200, `effective final read returned ${final.status}, expected 200`);
    ensure(final.json?.data?.timezone === baseline.timezone, "timezone not restored");
    ensure(final.json?.data?.weekStartDay === baseline.weekStartDay, "weekStartDay not restored");
    ensure(final.json?.data?.supportEmail === baseline.supportEmail, "supportEmail not restored");
    ensure(final.json?.data?.supportUrl === baseline.supportUrl, "supportUrl not restored");

    return `200 exact 8-key projection (admin + student), private/no-store, write->read round trip restored`;
  });

  await check("branding-logo-reservation", async () => {
    ensure(adminToken && institutionId, "admin login or institution unavailable");
    const headers = { authorization: `Bearer ${adminToken}`, "x-institution-id": institutionId };

    const current = await request(`${API_V1}/institution-config`, { headers }, 5000);
    const before = current.json?.data;
    ensure(before && typeof before.version === "number", "config unavailable for branding check");

    const reserve = await request(`${API_V1}/institution-config/branding/logo/reservations`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ expectedVersion: before.version, contentType: "image/png", byteSize: 676 }),
    }, 5000);
    ensure(reserve.ok && reserve.status === 200, `POST .../branding/logo/reservations returned ${reserve.status}, expected 200`);
    const data = reserve.json?.data;
    ensure(typeof data?.objectKey === "string" && data.objectKey.includes("/branding/logo/"), "reservation objectKey is not in the branding namespace");
    ensure(typeof data?.uploadUrl === "string" && data.uploadUrl.includes("/dev-storage/write/"), "reservation must return a dev-storage capability URL");
    ensure(typeof data?.uploadExpiresAt === "string" && data.uploadExpiresAt.length > 0, "reservation missing uploadExpiresAt");

    // Stale expectedVersion on reserve is a 409 before any upload is accepted.
    const staleReserve = await request(`${API_V1}/institution-config/branding/logo/reservations`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ expectedVersion: before.version + 999, contentType: "image/png", byteSize: 676 }),
    }, 5000);
    ensure(staleReserve.status === 409 && staleReserve.json?.error?.code === "CONFIG_VERSION_CONFLICT", `stale reserve returned ${staleReserve.status} ${staleReserve.json?.error?.code}`);

    return `200 reservation + 409 stale pre-flight (no bytes uploaded)`;
  });

  await check("persona-reject", async () => {
    const response = await request(
      `${API_V1}/auth/local/login`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "not-a-persona@example.com", password: "local-dev" }),
      },
      5000,
    );
    ensure(response.ok && response.status === 403, `unknown persona login returned ${response.status}, expected 403`);
    ensure(
      response.json?.success === false && response.json?.error?.code === "AUTH_PERSONA_NOT_ALLOWED",
      "expected error code AUTH_PERSONA_NOT_ALLOWED",
    );
    return "403 AUTH_PERSONA_NOT_ALLOWED";
  });

  await check("token-reject", async () => {
    const response = await authedGet("/me", "not-a-real-token");
    ensure(response.ok && response.status === 401, `GET /me with garbage token returned ${response.status}, expected 401`);
    return "401 invalid token";
  });

  await check("refresh", async () => {
    // Canonical cookie session (PHASE 2 PROMPT 5): POST /auth/refresh consumes
    // the HttpOnly edu_refresh cookie (rotating, single use) and requires the
    // X-CSRF-Token header to echo the readable edu_csrf cookie. The legacy
    // bearer path POST /auth/local/refresh is 404 by design.
    ensure(adminSession, "admin session cookies unavailable");
    const response = await request(
      `${API_V1}/auth/refresh`,
      {
        method: "POST",
        headers: {
          cookie: adminSession.header,
          "x-csrf-token": adminSession.csrf,
        },
      },
      5000,
    );
    ensure(response.ok && response.status === 200, `POST /auth/refresh returned ${response.status}, expected 200`);
    ensure(
      typeof response.json?.data?.accessToken === "string" && response.json.data.accessToken.length > 0,
      "expected a fresh access token in the success envelope",
    );
    ensure(response.json.data.source === "local", `refresh source is "${response.json.data.source}", expected "local"`);
    const rotated = readSessionCookies(response.headers);
    ensure(rotated.refresh.length > 0, "refresh did not rotate the edu_refresh cookie");
    ensure(rotated.refresh !== adminSession.refresh, "refresh did not rotate the edu_refresh cookie value");
    return "200 fresh access token, rotated refresh cookie";
  });

  await institutionLifecycleCheck({ adminToken, studentToken });

  await userDirectoryCheck({ adminToken, studentToken });

  await realtimePhase({ adminToken, teacherToken, studentToken, institutionId });
}

// ---------------------------------------------------------------------------
// Phase 7 (cont): institution lifecycle — create/suspend/reactivate/archive
// ---------------------------------------------------------------------------

/**
 * Walks the full platform lifecycle over the real HTTP surface against a
 * throwaway tenant (slug `lifecycle-smoke-target`), then sweeps it away so
 * the frozen demo baselines stay untouched. The sweep runs in `finally`, so a
 * half-finished walk never survives the check.
 */
async function institutionLifecycleCheck({ adminToken, studentToken }) {
  const SLUG = "lifecycle-smoke-target";
  const NAME = "Lifecycle Smoke Target";
  const REASON = "Phase 7 lifecycle smoke";
  const platformHeaders = {
    authorization: `Bearer ${adminToken}`,
    "content-type": "application/json",
  };

  const createBody = (slug = SLUG) =>
    JSON.stringify({ name: NAME, slug, defaultLanguage: "en", timezone: "UTC" });
  const lifecycle = (institutionId, action, body) =>
    request(`${API_V1}/platform/institutions/${institutionId}/${action}`, {
      method: "POST",
      headers: platformHeaders,
      body: JSON.stringify(body),
    }, 5000);

  try {
    await check("lifecycle-platform-guard", async () => {
      const forbidden = await request(`${API_V1}/platform/institutions`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${studentToken}`,
          "content-type": "application/json",
        },
        body: createBody(),
      }, 5000);
      ensure(forbidden.status === 403,
        `student POST /platform/institutions returned ${forbidden.status}, expected 403`);
      ensure(forbidden.json?.error?.code === "PLATFORM_ADMIN_REQUIRED",
        `expected PLATFORM_ADMIN_REQUIRED, got "${forbidden.json?.error?.code}"`);

      const unauthenticated = await request(`${API_V1}/platform/institutions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: createBody(),
      }, 5000);
      ensure(unauthenticated.status === 401,
        `unauthenticated POST /platform/institutions returned ${unauthenticated.status}, expected 401`);
      return "403 non-platform-admin, 401 without credentials";
    });

    let institutionId = null;

    await check("lifecycle-create", async () => {
      const created = await request(`${API_V1}/platform/institutions`, {
        method: "POST",
        headers: platformHeaders,
        body: createBody(),
      }, 5000);
      ensure(created.status === 201,
        `POST /platform/institutions returned ${created.status}, expected 201: ${lastLine(created.text ?? "")}`);
      const institution = created.json?.data?.institution;
      ensure(isUuid(institution?.id), "created institution id is not a uuid");
      ensure(institution?.status === "active",
        `new institution status is "${institution?.status}", expected "active"`);
      ensure(institution?.slug === SLUG, `new institution slug is "${institution?.slug}"`);
      ensure(institution?.createdAt === institution?.updatedAt,
        "createdAt and updatedAt must match on a fresh row");
      institutionId = institution.id;

      const duplicate = await request(`${API_V1}/platform/institutions`, {
        method: "POST",
        headers: platformHeaders,
        body: createBody(),
      }, 5000);
      ensure(duplicate.status === 409,
        `duplicate slug returned ${duplicate.status}, expected 409`);
      ensure(duplicate.json?.error?.code === "INSTITUTION_SLUG_CONFLICT",
        `expected INSTITUTION_SLUG_CONFLICT, got "${duplicate.json?.error?.code}"`);
      return `201 active + 409 INSTITUTION_SLUG_CONFLICT (id ${institutionId.slice(0, 8)})`;
    });

    await check("lifecycle-transitions", async () => {
      ensure(institutionId !== null, "lifecycle institution was not created");

      const missingReason = await lifecycle(institutionId, "suspend", {});
      ensure(missingReason.status === 400,
        `suspend without a reason returned ${missingReason.status}, expected 400`);
      ensure(missingReason.json?.error?.code === "VALIDATION_ERROR",
        `expected VALIDATION_ERROR, got "${missingReason.json?.error?.code}"`);

      const suspended = await lifecycle(institutionId, "suspend", { reason: REASON });
      ensure(suspended.status === 200,
        `suspend returned ${suspended.status}, expected 200: ${lastLine(suspended.text ?? "")}`);
      ensure(suspended.json?.data?.institution?.status === "suspended",
        `after suspend status is "${suspended.json?.data?.institution?.status}"`);

      const reactivated = await lifecycle(institutionId, "reactivate", { reason: REASON });
      ensure(reactivated.status === 200,
        `reactivate returned ${reactivated.status}, expected 200: ${lastLine(reactivated.text ?? "")}`);
      ensure(reactivated.json?.data?.institution?.status === "active",
        `after reactivate status is "${reactivated.json?.data?.institution?.status}"`);

      const reactivateWhileActive = await lifecycle(institutionId, "reactivate", { reason: REASON });
      ensure(reactivateWhileActive.status === 409,
        `reactivating an active institution returned ${reactivateWhileActive.status}, expected 409`);
      ensure(reactivateWhileActive.json?.error?.code === "INVALID_INSTITUTION_TRANSITION",
        `expected INVALID_INSTITUTION_TRANSITION, got "${reactivateWhileActive.json?.error?.code}"`);

      const archived = await lifecycle(institutionId, "archive", { reason: REASON });
      ensure(archived.status === 200,
        `archive returned ${archived.status}, expected 200: ${lastLine(archived.text ?? "")}`);
      ensure(archived.json?.data?.institution?.status === "archived",
        `after archive status is "${archived.json?.data?.institution?.status}"`);

      const suspendArchived = await lifecycle(institutionId, "suspend", { reason: REASON });
      ensure(suspendArchived.status === 409,
        `suspending an archived institution returned ${suspendArchived.status}, expected 409`);
      ensure(suspendArchived.json?.error?.code === "INVALID_INSTITUTION_TRANSITION",
        `expected INVALID_INSTITUTION_TRANSITION, got "${suspendArchived.json?.error?.code}"`);

      const archiveAgain = await lifecycle(institutionId, "archive", { reason: REASON });
      ensure(archiveAgain.status === 409,
        `re-archiving returned ${archiveAgain.status}, expected 409 (archived is terminal)`);

      return "400 missing reason, suspend->reactivate->archive walk, 409s for invalid + terminal transitions";
    });

    await check("lifecycle-audit-rows", async () => {
      // Every lifecycle step must have committed its audit row in the same
      // transaction (audit-in-tx), all of them as platform-actor rows with the
      // reason living in metadata. Tenant-side invisibility of those rows is
      // proven by the live-DB suite (audit-log.platform-actor test).
      const counted = await runLifecycleScript(["count-audit", SLUG]);
      ensure(counted.code === 0, `count-audit failed: ${lastLine(smokeOutput(counted))}`);
      const platformRows = Number(smokeValue(counted, "platformAuditRows"));
      const tenantRows = Number(smokeValue(counted, "tenantAuditRows"));
      ensure(Number.isInteger(platformRows) && platformRows >= 4,
        `expected >= 4 platform audit rows, got "${smokeValue(counted, "platformAuditRows")}"`);
      ensure(tenantRows === 0,
        `expected 0 tenant audit rows on the lifecycle target, got "${smokeValue(counted, "tenantAuditRows")}"`);
      return `${platformRows} platform-actor audit rows, 0 tenant rows`;
    });

    await check("institution-list-query", async () => {
      // Prompt 4: search/sort/configReady over the real HTTP surface. The
      // lifecycle target is archived by this point — search must still find
      // it (status-independent) and every item must carry a boolean
      // configReady flag from the institution_configs LEFT JOIN.
      const matched = await request(
        `${API_V1}/platform/institutions?search=lifecycle-smoke&sortBy=name&sortDirection=asc`,
        { method: "GET", headers: { authorization: `Bearer ${adminToken}` } }, 5000);
      ensure(matched.status === 200,
        `list with search returned ${matched.status}, expected 200: ${lastLine(matched.text ?? "")}`);
      const items = matched.json?.data?.items;
      ensure(Array.isArray(items) && items.length >= 1,
        `search "lifecycle-smoke" returned ${items?.length ?? "?"} item(s), expected >= 1`);
      ensure(items.every((item) => typeof item.configReady === "boolean"),
        "every listed institution must carry a boolean configReady");

      const rejected = await request(
        `${API_V1}/platform/institutions?sortBy=bogus`,
        { method: "GET", headers: { authorization: `Bearer ${adminToken}` } }, 5000);
      ensure(rejected.status === 400,
        `sortBy=bogus returned ${rejected.status}, expected 400`);
      ensure(rejected.json?.error?.code === "VALIDATION_ERROR",
        `expected VALIDATION_ERROR, got "${rejected.json?.error?.code}"`);
      return `search hits with boolean configReady, sortBy=bogus → 400 VALIDATION_ERROR`;
    });
  } finally {
    await check("lifecycle-cleanup", async () => {
      const swept = await runLifecycleScript(["cleanup-demo-state"]);
      ensure(swept.code === 0, `cleanup-demo-state failed: ${lastLine(smokeOutput(swept))}`);
      return lastLine(swept.stdout ?? "");
    });
  }
}

// ---------------------------------------------------------------------------
// Phase 3 Prompt 5: global user directory — read-only over the real HTTP surface
// ---------------------------------------------------------------------------

/** Exact serialized projection of one directory row (the DTO is the boundary). */
const USER_ITEM_KEYS = [
  "id",
  "email",
  "displayName",
  "status",
  "preferredLanguage",
  "membershipCount",
  "activeMembershipCount",
  "createdAt",
  "updatedAt",
];

/** Fields the directory must never serialize, whatever the row contains. */
const USER_ITEM_FORBIDDEN = [
  "phone",
  "avatarUrl",
  "authUserId",
  "firstName",
  "lastName",
  "tenantId",
  "institutionId",
  "membershipId",
  "memberships",
  "password",
];

/**
 * Search, projection, detail and guard checks for the platform user directory
 * (Phase 3, Prompt 5). Everything here is read-only: the check also proves no
 * mutation route exists and that a tenant header changes nothing.
 */
async function userDirectoryCheck({ adminToken, studentToken }) {
  const adminAuth = { authorization: `Bearer ${adminToken}` };
  let seededUserId = null;
  let seededEmail = null;

  await check("user-directory-guard", async () => {
    const forbidden = await request(`${API_V1}/platform/users`, {
      method: "GET",
      headers: { authorization: `Bearer ${studentToken}` },
    }, 5000);
    ensure(forbidden.status === 403,
      `student GET /platform/users returned ${forbidden.status}, expected 403`);
    ensure(forbidden.json?.error?.code === "PLATFORM_ADMIN_REQUIRED",
      `expected PLATFORM_ADMIN_REQUIRED, got "${forbidden.json?.error?.code}"`);

    const unauthenticated = await request(`${API_V1}/platform/users`, {
      method: "GET",
      headers: {},
    }, 5000);
    ensure(unauthenticated.status === 401,
      `unauthenticated GET /platform/users returned ${unauthenticated.status}, expected 401`);
    return "403 non-platform-admin, 401 without credentials";
  });

  await check("user-directory-projection", async () => {
    const list = await request(`${API_V1}/platform/users?limit=5`, {
      method: "GET",
      headers: adminAuth,
    }, 5000);
    ensure(list.status === 200,
      `GET /platform/users returned ${list.status}, expected 200: ${lastLine(list.text ?? "")}`);
    const data = list.json?.data;
    ensure(Array.isArray(data?.items) && data.items.length >= 1,
      `expected >= 1 seeded application user, got ${data?.items?.length ?? "?"}`);
    ensure(Number.isInteger(data.total) && typeof data.hasMore === "boolean",
      "pagination envelope must carry an integer total and a boolean hasMore");

    const expectedKeys = [...USER_ITEM_KEYS].sort();
    for (const item of data.items) {
      const keys = Object.keys(item).sort();
      ensure(JSON.stringify(keys) === JSON.stringify(expectedKeys),
        `unexpected item projection: ${keys.join(",")}`);
      for (const banned of USER_ITEM_FORBIDDEN) {
        ensure(!(banned in item), `directory item leaked "${banned}"`);
      }
      ensure(typeof item.membershipCount === "number"
        && typeof item.activeMembershipCount === "number",
        "membership counts must be numbers");
      ensure(item.activeMembershipCount <= item.membershipCount,
        `active membership count ${item.activeMembershipCount} exceeds total ${item.membershipCount}`);
    }

    seededUserId = data.items[0].id;
    seededEmail = data.items[0].email;
    ensure(isUuid(seededUserId), "listed user id is not a uuid");
    return `${data.items.length} item(s), exact ${expectedKeys.length}-key projection, no phone/auth/name split`;
  });

  await check("user-directory-search-sort", async () => {
    ensure(seededEmail, "no seeded user available for the search probe");
    const token = seededEmail.split("@")[0] ?? "";
    ensure(token.length >= 3, `email "${seededEmail}" is too short to search on`);

    const matched = await request(
      `${API_V1}/platform/users?search=${encodeURIComponent(token)}&sortBy=email&sortDirection=asc`,
      { method: "GET", headers: adminAuth }, 5000);
    ensure(matched.status === 200,
      `search returned ${matched.status}, expected 200: ${lastLine(matched.text ?? "")}`);
    const hits = matched.json?.data?.items;
    ensure(Array.isArray(hits) && hits.length >= 1,
      `search "${token}" returned ${hits?.length ?? "?"} item(s), expected >= 1`);

    const uppercased = await request(
      `${API_V1}/platform/users?search=${encodeURIComponent(token.toUpperCase())}`,
      { method: "GET", headers: adminAuth }, 5000);
    ensure(uppercased.status === 200 && (uppercased.json?.data?.items?.length ?? 0) >= 1,
      "search must be case-insensitive");

    const bogusSort = await request(`${API_V1}/platform/users?sortBy=bogus`, {
      method: "GET",
      headers: adminAuth,
    }, 5000);
    ensure(bogusSort.status === 400,
      `sortBy=bogus returned ${bogusSort.status}, expected 400`);
    ensure(bogusSort.json?.error?.code === "VALIDATION_ERROR",
      `expected VALIDATION_ERROR, got "${bogusSort.json?.error?.code}"`);

    const bogusStatus = await request(`${API_V1}/platform/users?status=bogus`, {
      method: "GET",
      headers: adminAuth,
    }, 5000);
    ensure(bogusStatus.status === 400,
      `status=bogus returned ${bogusStatus.status}, expected 400`);

    const tenantIgnores = await request(`${API_V1}/platform/users`, {
      method: "GET",
      headers: { ...adminAuth, "x-institution-id": randomUUID() },
    }, 5000);
    ensure(tenantIgnores.status === 200,
      `x-institution-id must be ignored by the global plane, got ${tenantIgnores.status}`);

    return "case-insensitive search hits, 400 VALIDATION_ERROR on bad sort/status, tenant header ignored";
  });

  await check("user-directory-detail", async () => {
    ensure(seededUserId, "no seeded user id available for the detail probe");
    const detail = await request(`${API_V1}/platform/users/${seededUserId}`, {
      method: "GET",
      headers: adminAuth,
    }, 5000);
    ensure(detail.status === 200,
      `detail returned ${detail.status}, expected 200: ${lastLine(detail.text ?? "")}`);
    const user = detail.json?.data?.user;
    ensure(user?.id === seededUserId,
      `detail returned id "${user?.id}", expected "${seededUserId}"`);
    ensure(Array.isArray(user?.memberships),
      "detail must carry a memberships array");

    for (const membership of user.memberships) {
      const keys = Object.keys(membership).sort();
      ensure(JSON.stringify(keys)
        === JSON.stringify(["institution", "joinedAt", "membershipId", "roles", "status"].sort()),
        `unexpected membership projection: ${keys.join(",")}`);
      const institutionKeys = Object.keys(membership.institution ?? {}).sort();
      ensure(JSON.stringify(institutionKeys)
        === JSON.stringify(["id", "name", "slug", "status"].sort()),
        `unexpected institution projection: ${institutionKeys.join(",")}`);
      ensure(Array.isArray(membership.roles) && membership.roles.every((r) => typeof r === "string"),
        "roles must be an array of role keys (strings), never permission objects");
      for (const banned of ["permissions", "authUserId", "phone", "tenantId"]) {
        ensure(!(banned in membership) && !(banned in membership.institution),
          `membership overview leaked "${banned}"`);
      }
    }
    return `${user.memberships.length} membership(s), roles as keys only`;
  });

  await check("user-directory-not-found", async () => {
    const missing = await request(`${API_V1}/platform/users/${randomUUID()}`, {
      method: "GET",
      headers: adminAuth,
    }, 5000);
    ensure(missing.status === 404,
      `unknown user returned ${missing.status}, expected 404`);
    ensure(missing.json?.error?.code === "APPLICATION_USER_NOT_FOUND",
      `expected APPLICATION_USER_NOT_FOUND, got "${missing.json?.error?.code}"`);

    const invalid = await request(`${API_V1}/platform/users/not-a-uuid`, {
      method: "GET",
      headers: adminAuth,
    }, 5000);
    ensure(invalid.status === 400,
      `non-uuid id returned ${invalid.status}, expected 400`);
    return "404 APPLICATION_USER_NOT_FOUND, 400 for a non-uuid id";
  });

  await check("user-directory-read-only", async () => {
    ensure(seededUserId, "no seeded user id available for the read-only probe");
    const mutatingHeaders = { ...adminAuth, "content-type": "application/json" };
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const listAttempt = await request(`${API_V1}/platform/users`, {
        method,
        headers: mutatingHeaders,
        body: "{}",
      }, 5000);
      ensure(listAttempt.status === 404,
        `${method} /platform/users returned ${listAttempt.status}, expected 404 (no mutation route)`);
    }
    const detailAttempt = await request(`${API_V1}/platform/users/${seededUserId}`, {
      method: "POST",
      headers: mutatingHeaders,
      body: "{}",
    }, 5000);
    ensure(detailAttempt.status === 404,
      `POST /platform/users/:id returned ${detailAttempt.status}, expected 404 (no mutation route)`);
    return "GET-only: POST/PUT/PATCH/DELETE → 404 on list and detail";
  });
}

// ---------------------------------------------------------------------------
// Phase 7 (cont): realtime transport — local SSE over authenticated fetch
// ---------------------------------------------------------------------------
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

function smokeOutput(result) {
  return `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim();
}

function smokeValue(result, key) {
  const match = new RegExp(`^${key}=(\\S+)`, "m").exec(result.stdout ?? "");
  return match ? match[1] : null;
}

function lastLine(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return lines[lines.length - 1] ?? "";
}

/** Run packages/database/scripts/realtime-smoke.ts through the workspace. */
async function runSmokeScript(args) {
  return runPnpm(
    [
      "--filter",
      "@education-template/database",
      "exec",
      "tsx",
      "scripts/realtime-smoke.ts",
      ...args,
    ],
    { capture: true, echo: false, timeoutMs: SMOKE_TIMEOUT_MS },
  );
}

/** Run packages/database/scripts/lifecycle-smoke.ts through the workspace. */
async function runLifecycleScript(args) {
  return runPnpm(
    [
      "--filter",
      "@education-template/database",
      "exec",
      "tsx",
      "scripts/lifecycle-smoke.ts",
      ...args,
    ],
    { capture: true, echo: false, timeoutMs: SMOKE_TIMEOUT_MS },
  );
}

/**
 * A single Server-Sent-Events subscription read straight off a fetch body.
 *
 * Node has no EventSource, and the local transport deliberately keeps the
 * bearer token in the Authorization header, so the stream is consumed from a
 * `ReadableStream` reader and parsed into frames by hand.
 */
class RealtimeProbe {
  constructor(label) {
    this.label = label;
    this.frames = [];
    this.status = 0;
    this.headers = null;
    this.body = "";
    this.ended = false;
    this.error = null;
    this._buffer = "";
    this._controller = new AbortController();
  }

  async open(token, institutionId) {
    const headers = {
      authorization: `Bearer ${token}`,
      accept: "text/event-stream",
    };
    if (institutionId !== undefined) headers["x-institution-id"] = institutionId;

    // `fetch` only settles once the response headers arrive, so this bounds
    // the handshake without putting a deadline on the stream itself.
    let timer = null;
    const handshake = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        this._controller.abort();
        reject(new Error(`${this.label}: no response headers within 10s`));
      }, 10000);
    });

    try {
      const response = await Promise.race([
        fetch(`${API_V1}/realtime`, { headers, signal: this._controller.signal }),
        handshake,
      ]);
      this.status = response.status;
      this.headers = response.headers;
      if (!response.ok) {
        this.body = await response.text();
        this.ended = true;
        return this;
      }
      if (!response.body) {
        this.ended = true;
        throw new Error(`${this.label}: 200 response carried no readable body`);
      }
      this.reader = response.body.getReader();
      void this._pump();
      return this;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  close() {
    try {
      this._controller.abort();
    } catch {
      // Already torn down.
    }
    this.ended = true;
  }

  async _pump() {
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        if (value) this._feed(decoder.decode(value, { stream: true }));
      }
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name !== "AbortError" && name !== "TimeoutError") this.error = error;
    } finally {
      this.ended = true;
    }
  }

  _feed(chunk) {
    this._buffer += chunk;
    let boundary = this._buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const raw = this._buffer.slice(0, boundary);
      this._buffer = this._buffer.slice(boundary + 2);
      this._dispatch(raw.replace(/\r/g, ""));
      boundary = this._buffer.indexOf("\n\n");
    }
  }

  _dispatch(raw) {
    let event = "message";
    let id = null;
    const data = [];
    let sawField = false;
    for (const line of raw.split("\n")) {
      if (line === "") continue;
      if (line.startsWith(":")) continue; // heartbeat comment
      const separator = line.indexOf(":");
      const field = separator === -1 ? line : line.slice(0, separator);
      let value = separator === -1 ? "" : line.slice(separator + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "event") {
        event = value;
        sawField = true;
      } else if (field === "data") {
        data.push(value);
        sawField = true;
      } else if (field === "id") {
        id = value;
      }
    }
    if (!sawField) return; // comment-only block (heartbeat)
    const text = data.join("\n");
    let json = null;
    if (text.length > 0) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    this.frames.push({ event, id, text, data: json });
  }

  _saw() {
    return this.frames.length === 0
      ? "no frames"
      : this.frames.map((frame) => frame.event).join(", ");
  }

  async waitFor(predicate, { timeoutMs = 5000, from = 0, describe = "frame" } = {}) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      for (let index = from; index < this.frames.length; index += 1) {
        const frame = this.frames[index];
        if (predicate(frame)) return frame;
      }
      if (this.error) {
        throw new Error(`${this.label}: stream failed while waiting for ${describe}: ${this.error.message}`);
      }
      if (this.ended) {
        throw new Error(`${this.label}: stream ended while waiting for ${describe} (saw ${this._saw()})`);
      }
      if (Date.now() >= deadline) {
        throw new Error(`${this.label}: timed out waiting for ${describe} (saw ${this._saw()})`);
      }
      await sleep(25);
    }
  }

  /** Frames that arrived during the quiet window (nothing should, by design). */
  async quiet(ms) {
    const before = this.frames.length;
    await sleep(ms);
    return this.frames.slice(before);
  }
}

async function openProbe(probes, label, token, institutionId) {
  const probe = new RealtimeProbe(label);
  probes.push(probe);
  await probe.open(token, institutionId);
  return probe;
}

function assertConnected(probe) {
  ensure(probe.status === 200, `${probe.label}: GET /realtime returned ${probe.status}, expected 200`);
  const contentType = probe.headers?.get("content-type") ?? "";
  ensure(
    contentType.startsWith("text/event-stream"),
    `${probe.label}: unexpected content-type "${contentType}"`,
  );
  ensure(
    (probe.headers?.get("cache-control") ?? "").includes("no-cache"),
    `${probe.label}: expected a no-cache Cache-Control header`,
  );
  return probe.waitFor(
    (frame) => frame.event === "connected",
    { describe: "the connected frame" },
  );
}

/**
 * A delivered event must carry exactly the client-facing contract: version,
 * id, type, scope, occurredAt, institutionId, resourceId — and never the
 * membership targeting list the hub is supposed to strip.
 */
function assertEventEnvelope(frame, expected) {
  ensure(
    frame.event === expected.type,
    `expected a ${expected.type} frame, got ${frame.event}`,
  );
  const data = frame.data;
  ensure(data !== null && typeof data === "object", `${expected.type}: frame has no JSON payload`);
  ensure(Object.keys(data).sort().join(",") === EVENT_FIELDS.join(","),
    `${expected.type}: unexpected payload keys [${Object.keys(data).join(", ")}]`);
  ensure(data.version === 1, `${expected.type}: version is ${data.version}, expected 1`);
  ensure(isUuid(data.id), `${expected.type}: id is not a uuid`);
  ensure(data.type === expected.type, `${expected.type}: type field is "${data.type}"`);
  ensure(data.scope === expected.scope, `${expected.type}: scope is "${data.scope}", expected "${expected.scope}"`);
  ensure(
    typeof data.occurredAt === "string" && !Number.isNaN(Date.parse(data.occurredAt)),
    `${expected.type}: occurredAt is not a parseable timestamp`,
  );
  ensure(data.institutionId === expected.institutionId,
    `${expected.type}: institutionId is "${data.institutionId}"`);
  ensure(data.resourceId === expected.resourceId,
    `${expected.type}: resourceId is "${data.resourceId}"`);
  ensure(!("targetMembershipIds" in data),
    `${expected.type}: membership targeting leaked into the delivered payload`);
}

async function realtimePhase({ adminToken, teacherToken, studentToken, institutionId }) {
  const probes = [];
  const state = { tempSessionId: null };

  try {
    await check("realtime-auth-guard", async () => {
      const guard = await request(`${API_V1}/realtime`, {}, 5000);
      ensure(guard.ok && guard.status === 401, `unauthenticated GET /realtime returned ${guard.status}, expected 401`);
      return "401 without credentials";
    });

    await check("realtime-tenant-guards", async () => {
      ensure(adminToken, "admin login unavailable");
      const missing = await request(`${API_V1}/realtime`, { headers: { authorization: `Bearer ${adminToken}` } }, 5000);
      ensure(missing.ok && missing.status === 400, `GET /realtime without X-Institution-Id returned ${missing.status}, expected 400`);
      ensure(missing.json?.error?.code === "INSTITUTION_CONTEXT_REQUIRED",
        `expected INSTITUTION_CONTEXT_REQUIRED, got "${missing.json?.error?.code}"`);

      const malformed = await request(`${API_V1}/realtime`, {
        headers: { authorization: `Bearer ${adminToken}`, "x-institution-id": "not-a-uuid" },
      }, 5000);
      ensure(malformed.ok && malformed.status === 400, `GET /realtime with a malformed institution returned ${malformed.status}, expected 400`);
      ensure(malformed.json?.error?.code === "INVALID_INSTITUTION_CONTEXT",
        `expected INVALID_INSTITUTION_CONTEXT, got "${malformed.json?.error?.code}"`);

      const foreign = await request(`${API_V1}/realtime`, {
        headers: { authorization: `Bearer ${adminToken}`, "x-institution-id": randomUUID() },
      }, 5000);
      ensure(foreign.ok && foreign.status === 403, `GET /realtime for an unknown institution returned ${foreign.status}, expected 403`);
      ensure(foreign.json?.error?.code === "INSTITUTION_ACCESS_DENIED",
        `expected INSTITUTION_ACCESS_DENIED, got "${foreign.json?.error?.code}"`);
      return "400 required, 400 malformed, 403 unknown institution";
    });

    await check("realtime-connection", async () => {
      ensure(adminToken && institutionId, "admin login or institution unavailable");
      const probe = await openProbe(probes, "admin@live", adminToken, institutionId);
      try {
        const frame = await assertConnected(probe);
        const data = frame.data;
        ensure(data !== null && typeof data === "object", "connected frame has no JSON payload");
        ensure(Object.keys(data).sort().join(",") === CONNECTED_FIELDS.join(","),
          `unexpected connected payload keys [${Object.keys(data).join(", ")}]`);
        ensure(data.version === 1, `connected version is ${data.version}, expected 1`);
        ensure(data.institutionId === institutionId, `connected institutionId is "${data.institutionId}"`);
        ensure(isUuid(data.connectionId), "connected connectionId is not a uuid");
        ensure(typeof data.heartbeatIntervalMs === "number" && data.heartbeatIntervalMs > 0,
          "connected heartbeatIntervalMs is missing");
        return `200 text/event-stream, connection ${data.connectionId.slice(0, 8)}`;
      } finally {
        probe.close();
      }
    });

    await check("realtime-notification-isolation", async () => {
      ensure(studentToken && teacherToken && institutionId, "persona logins or institution unavailable");

      const student = await openProbe(probes, "student", studentToken, institutionId);
      const teacher = await openProbe(probes, "teacher", teacherToken, institutionId);
      try {
        await assertConnected(student);
        await assertConnected(teacher);

        const list = await authedGet("/notifications?unreadOnly=true&limit=10", studentToken, institutionId);
        ensure(list.ok && list.status === 200, `GET /notifications returned ${list.status}, expected 200`);
        const notifications = list.json?.data?.notifications;
        ensure(Array.isArray(notifications) && notifications.length > 0,
          "student has no unread notification to mark read");
        const target = notifications[0];
        ensure(isUuid(target?.id), "unread notification id is not a uuid");

        const before = student.frames.length;
        const marked = await request(`${API_V1}/notifications/${encodeURIComponent(target.id)}/read`, {
          method: "POST",
          headers: { authorization: `Bearer ${studentToken}`, "x-institution-id": institutionId },
        }, 5000);
        ensure(marked.ok && marked.status === 200,
          `marking a notification read returned ${marked.status}, expected 200`);

        const event = await student.waitFor((frame) => frame.event === "notification.updated", {
          from: before,
          describe: "notification.updated for the recipient",
        });
        assertEventEnvelope(event, {
          type: "notification.updated",
          scope: "USER",
          institutionId,
          resourceId: target.id,
        });

        const leaked = (await teacher.quiet(800)).filter((frame) => frame.event !== "connected");
        ensure(leaked.length === 0,
          `a non-recipient membership received: ${leaked.map((frame) => frame.event).join(", ")}`);
        return "USER-scoped event reached the recipient only, envelope minimal";
      } finally {
        student.close();
        teacher.close();
      }
    });

    await check("realtime-schedule-isolation", async () => {
      ensure(adminToken && institutionId, "admin login or institution unavailable");

      const me = await authedGet("/me", adminToken);
      ensure(me.ok && me.status === 200, `GET /me returned ${me.status}, expected 200`);
      const applicationUserId = me.json?.data?.user?.id;
      ensure(isUuid(applicationUserId), "could not resolve the admin application user id");

      // The demo universe ships one tenant, so tenant isolation over the real
      // transport needs a throwaway second one.
      const sandbox = await runSmokeScript(["create-sandbox", applicationUserId]);
      ensure(sandbox.code === 0, `create-sandbox failed: ${lastLine(smokeOutput(sandbox))}`);
      const sandboxInstitutionId = smokeValue(sandbox, "sandboxInstitutionId");
      ensure(isUuid(sandboxInstitutionId), "create-sandbox did not print a sandbox institution id");

      const live = await openProbe(probes, "admin@live", adminToken, institutionId);
      const foreign = await openProbe(probes, "admin@sandbox", adminToken, sandboxInstitutionId);
      try {
        await assertConnected(live);
        await assertConnected(foreign);

        const discovery = await authedGet(
          "/scheduled-sessions/discovery/offerings?q=Mathematics&limit=10",
          adminToken,
          institutionId,
        );
        ensure(discovery.ok && discovery.status === 200,
          `offering discovery returned ${discovery.status}, expected 200`);
        const offerings = discovery.json?.data?.offerings;
        const offering = Array.isArray(offerings)
          ? offerings.find((item) => item?.subject?.name === "Mathematics")
          : undefined;
        ensure(offering !== undefined, "no Mathematics offering found for the smoke session");

        const created = await request(`${API_V1}/scheduled-sessions`, {
          method: "POST",
          headers: { authorization: `Bearer ${adminToken}`, "x-institution-id": institutionId, "content-type": "application/json" },
          body: JSON.stringify({
            subjectOfferingId: offering.subjectOfferingId,
            date: SMOKE_SESSION_DATE,
            startTime: SMOKE_SESSION_START,
            endTime: "15:00",
          }),
        }, 5000);
        ensure(created.status === 201,
          `creating the smoke session returned ${created.status}, expected 201: ${lastLine(created.text ?? "")}`);
        const sessionId = created.json?.data?.id;
        ensure(isUuid(sessionId), "smoke session id is not a uuid");
        state.tempSessionId = sessionId;

        const createEvent = await live.waitFor((frame) => frame.event === "schedule.changed", {
          describe: "schedule.changed after create",
        });
        assertEventEnvelope(createEvent, {
          type: "schedule.changed",
          scope: "INSTITUTION",
          institutionId,
          resourceId: sessionId,
        });

        const leakedCreate = (await foreign.quiet(800)).filter((frame) => frame.event !== "connected");
        ensure(leakedCreate.length === 0,
          `a foreign tenant received: ${leakedCreate.map((frame) => frame.event).join(", ")}`);

        const beforeDelete = live.frames.length;
        const removed = await request(`${API_V1}/scheduled-sessions/${encodeURIComponent(sessionId)}`, {
          method: "DELETE",
          headers: { authorization: `Bearer ${adminToken}`, "x-institution-id": institutionId },
        }, 5000);
        ensure(removed.status === 204, `deleting the smoke session returned ${removed.status}, expected 204`);
        state.tempSessionId = null;

        const deleteEvent = await live.waitFor((frame) => frame.event === "schedule.changed", {
          from: beforeDelete,
          describe: "schedule.changed after delete",
        });
        assertEventEnvelope(deleteEvent, {
          type: "schedule.changed",
          scope: "INSTITUTION",
          institutionId,
          resourceId: sessionId,
        });

        const leftover = await authedGet(
          `/scheduled-sessions?date=${SMOKE_SESSION_DATE}&limit=50`,
          adminToken,
          institutionId,
        );
        ensure(leftover.ok && leftover.status === 200,
          `listing sessions for ${SMOKE_SESSION_DATE} returned ${leftover.status}, expected 200`);
        const remaining = leftover.json?.data?.scheduledSessions;
        ensure(Array.isArray(remaining) && remaining.length === 0,
          `${remaining?.length ?? "?"} session(s) left behind on ${SMOKE_SESSION_DATE}`);
        return "INSTITUTION-scoped create+delete stayed inside the owning tenant, no leftover rows";
      } finally {
        live.close();
        foreign.close();
      }
    });
  } finally {
    // Whatever happened above, leave the frozen demo baseline intact so the
    // next `pnpm local:verify` run starts from the same counts.
    await check("realtime-cleanup", async () => {
      for (const probe of probes) probe.close();
      await sleep(200);

      if (state.tempSessionId !== null) {
        const removed = await request(`${API_V1}/scheduled-sessions/${encodeURIComponent(state.tempSessionId)}`, {
          method: "DELETE",
          headers: { authorization: `Bearer ${adminToken}`, "x-institution-id": institutionId },
        }, 5000);
        ensure(removed.status === 204 || removed.status === 404,
          `could not remove the smoke session: HTTP ${removed.status}`);
        state.tempSessionId = null;
      }

      const restored = await runSmokeScript(["restore-demo-state"]);
      ensure(restored.code === 0, `restore-demo-state failed: ${lastLine(smokeOutput(restored))}`);
      const summary = lastLine(restored.stdout ?? "");
      return summary.length > 0 ? summary : "sandbox tenant and demo state restored";
    });
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  loadRootEnv();
  log("local-verify", "phase 1/7: environment contract");
  const envOk = await check("env-contract", async () => checkEnvContract());
  if (!envOk) return;

  log("local-verify", "phase 2/7: script syntax");
  const syntaxOk = await check("script-syntax", async () => checkScriptSyntax());
  if (!syntaxOk) return;

  // An earlier run that died mid-realtime-smoke could have left a second
  // institution behind; phase 4 counts `institutions` and expects exactly one.
  const sweepOk = await check("realtime-fixtures-reset", async () => {
    const result = await runSmokeScript(["restore-demo-state"]);
    ensure(result.code === 0, `restore-demo-state failed: ${lastLine(smokeOutput(result))}`);
    return lastLine(result.stdout ?? "");
  });
  if (!sweepOk) return;

  // Same reasoning for the lifecycle smoke tenant: a run that died inside the
  // phase-7 lifecycle walk must not leak a second institution into the frozen
  // counts below.
  const lifecycleSweepOk = await check("lifecycle-fixtures-reset", async () => {
    const result = await runLifecycleScript(["cleanup-demo-state"]);
    ensure(result.code === 0, `cleanup-demo-state failed: ${lastLine(smokeOutput(result))}`);
    return lastLine(result.stdout ?? "");
  });
  if (!lifecycleSweepOk) return;

  log("local-verify", "phase 3/7: system seed (frozen counts)");
  const systemOk = await check("system-seed", async () => {
    const parsed = await runSeed("db:seed:system", "db:seed:system");
    assertCounts("system seed", parsed, EXPECTED_SYSTEM);
    return `roles=${EXPECTED_SYSTEM.roles}, permissions=${EXPECTED_SYSTEM.permissions}, role_permissions=${EXPECTED_SYSTEM.role_permissions}`;
  });
  if (!systemOk) return;

  log("local-verify", "phase 4/7: demo seed baseline (S1)");
  const s1 = await check("demo-seed-baseline", async () => {
    const parsed = await runSeed("db:seed:demo", "db:seed:demo");
    assertCounts("demo seed S1", parsed, EXPECTED_DEMO);
    return `${Object.keys(EXPECTED_DEMO).length} deterministic counts`;
  });
  if (!s1) return;

  log("local-verify", "phase 5/7: migrate (idempotent re-run)");
  const migrateOk = await check("migrate-idempotent", async () => {
    const result = await runPnpm(["db:migrate"], { timeoutMs: SYSTEM_TIMEOUT_MS });
    ensure(result.code === 0, `db:migrate exited with code ${result.code}`);
    return "db:migrate exit 0";
  });
  if (!migrateOk) return;

  log("local-verify", "phase 6/7: demo seed stability (S2)");
  const s2 = await check("demo-seed-stability", async () => {
    const parsed = await runSeed("db:seed:demo", "db:seed:demo");
    assertCounts("demo seed S2", parsed, EXPECTED_DEMO);
    return "identical to baseline after migrate";
  });
  if (!s2) return;

  log("local-verify", "phase 7/7: API checks");
  let spawned = null;
  try {
    const probe = await request(`${API_V1}/health`, {}, 2000);
    if (probe.ok && probe.status === 200 && probe.json?.status === "ok") {
      log("local-verify", `reusing the API already listening on ${API_V1}`);
    } else {
      log("local-verify", "starting a temporary API server");
      spawned = spawnCommand(process.execPath, ["--import", "tsx", "src/server.ts"], {
        cwd: API_DIR,
        shell: false,
        env: { LOG_LEVEL: "error" },
      });
      const booted = await waitForHttp(`${API_V1}/health`, API_BOOT_TIMEOUT_MS);
      if (!booted) {
        const exitCode = spawned.child.exitCode;
        throw new Error(
          exitCode !== null
            ? `temporary API server exited with code ${exitCode} before becoming healthy`
            : "temporary API server did not become healthy in time",
        );
      }
    }

    await apiPhase();
  } finally {
    if (spawned) {
      killTree(spawned.child);
      await spawned.done;
      log("local-verify", "temporary API server stopped");
    }
  }
}

function finish() {
  if (failures.length > 0) {
    log("local-verify", `${checkCount} checks, ${failures.length} failed:`);
    for (const failure of failures) log("local-verify", `  - ${failure}`);
    log("local-verify", "LOCAL VERIFY FAILED");
    process.exitCode = 1;
    return;
  }
  log("local-verify", `LOCAL VERIFY OK (${checkCount} checks)`);
  process.exitCode = 0;
}

main()
  .then(() => finish())
  .catch((error) => {
    recordFail("internal", error instanceof Error ? error.message : String(error));
    finish();
  });
