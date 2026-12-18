#!/usr/bin/env node
/* eslint-disable no-undef */
/**
 * Local development smoke validation — read-only checks against the running
 * local runtime (started by `pnpm local:dev`).
 *
 * Usage:
 *   pnpm local:smoke
 *
 * Contract:
 *   - Read-only HTTP checks against http://127.0.0.1:3001 and :5173.
 *   - Uses the published local demo personas; any non-empty password.
 *   - No writes, no database access, no secret output (tokens are never
 *     printed), no cloud endpoints.
 *   - Exit 0 only when every check passes; exit 1 names the failed check.
 *
 * Checks:
 *   1.  api-liveness              GET /health                     -> 200, status "ok", version
 *   2.  api-readiness             GET /health/ready               -> 200, status "ready"
 *   3.  api-auth-guard            GET /platform/administrators    -> 401 (no credentials)
 *   4.  web-root                  GET /                           -> 200, HTML has id="root"
 *   5.  login-admin               POST /auth/local/login          -> 200, role admin, local token
 *   6.  login-teacher             POST /auth/local/login          -> 200, role teacher, local token
 *   7.  login-student             POST /auth/local/login          -> 200, role student, local token
 *   8.  local-me                  GET /auth/local/me              -> 200, persona email, source local
 *   9.  identity-me               GET /me                         -> 200, persona identity
 *   10. tenant-discovery          GET /me/institutions            -> 200, >= 1 institution
 *   11. authorization-context     GET /me/authorization           -> 200, roles + permissions
 *   12. academics-read            GET /academic-years             -> 200, >= 1 year (admin)
 *   13. offerings-read            GET /subject-offerings          -> 200, >= 4 offerings (admin)
 *   14. timetable-read            GET /scheduled-sessions?date=…  -> 200 (admin)
 *   15. student-assignments       GET /me/assignments             -> 200, >= 1 assignment (student)
 *   16. student-grades            GET /me/grades                  -> 200 (student)
 *   17. student-notifications     GET /notifications              -> 200, >= 1 (student)
 *   18. announcements-read        GET /announcements              -> 200, items array (admin)
 *   19. platform-admin-read       GET /platform/administrators    -> 200 (admin is platform admin)
 *   20. platform-admin-guard      GET /platform/administrators    -> 403 (student is not)
 *   21. negative-authz-audit      GET /audit-logs                 -> 403 (student lacks audit.read)
 *   22. persona-reject            POST /auth/local/login          -> 403 AUTH_PERSONA_NOT_ALLOWED
 *   23. token-reject              GET /me (garbage bearer)        -> 401
 *   24. refresh                   POST /auth/refresh              -> 200, fresh access token (cookie + CSRF)
 *   25. logout                    POST /auth/logout               -> 200 success (cookie + CSRF)
 */
import { API_V1, WEB_ORIGIN, loadRootEnv } from "./lib/local-common.mjs";

const REQUEST_TIMEOUT_MS = 5000;

const ADMIN_EMAIL = "admin@education-template.local";
const TEACHER_EMAIL = "teacher1@education-template.local";
const STUDENT_EMAIL = "student1@education-template.local";
const DEV_PASSWORD = "local-dev";

class SmokeFailure extends Error {
  constructor(check) {
    super(`local smoke check failed: ${check}`);
    this.check = check;
  }
}

/** Print the named failed check and unwind (no hard process.exit). */
function fail(check, detail) {
  console.error(`SMOKE FAIL [${check}]: ${detail}`);
  throw new SmokeFailure(check);
}

function pass(check, detail) {
  console.log(`SMOKE PASS [${check}]${detail ? `: ${detail}` : ""}`);
}

async function call(check, url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      redirect: "manual",
      headers: { connection: "close", ...(options.headers || {}) },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    fail(
      check,
      `request error for ${url} (${error && error.message ? error.message : "unknown error"})`,
    );
  }
  return response;
}

async function jsonOf(check, response) {
  try {
    return await response.json();
  } catch {
    fail(check, "response body was not JSON");
    return undefined;
  }
}

/** Read the edu_refresh / edu_csrf pair a login (or refresh) set. */
function readSessionCookies(headers) {
  const entries =
    headers && typeof headers.getSetCookie === "function" ? headers.getSetCookie() : [];
  const read = (name) => {
    const hit = entries.find((entry) => entry.startsWith(`${name}=`));
    return hit ? hit.slice(name.length + 1).split(";")[0] : "";
  };
  const refresh = read("edu_refresh");
  const csrf = read("edu_csrf");
  return { refresh, csrf, header: `edu_refresh=${refresh}; edu_csrf=${csrf}` };
}

function postJson(check, url, body, headers = {}) {
  const options = { method: "POST", headers: { ...headers } };
  if (body !== undefined) {
    // An empty body with content-type: application/json makes Fastify answer
    // 400 FST_ERR_CTP_EMPTY_JSON_BODY - omit both when there is nothing to send.
    options.headers["content-type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  return call(check, url, options);
}

/** POST /auth/local/login and assert the local persona login contract. */
async function login(check, email) {
  const response = await postJson(check, `${API_V1}/auth/local/login`, {
    email,
    password: DEV_PASSWORD,
  });
  if (response.status !== 200) {
    fail(check, `login for ${email} returned ${response.status}, expected 200`);
  }
  const body = await jsonOf(check, response);
  if (!body || body.success !== true || !body.data) {
    fail(check, `login for ${email} did not return a success envelope`);
  }
  if (typeof body.data.token !== "string" || body.data.token.length === 0) {
    fail(check, `login for ${email} did not return a token`);
  }
  if (body.data.source !== "local") {
    fail(check, `login for ${email} source is not "local"`);
  }
  if (typeof body.data.role !== "string" || body.data.role.length === 0) {
    fail(check, `login for ${email} did not return a role`);
  }
  return { ...body.data, cookies: readSessionCookies(response.headers) };
}

/** Authenticated GET helper returning {status, body}. */
async function authedGet(check, path, token, extraHeaders = {}) {
  const response = await call(check, `${API_V1}${path}`, {
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
  });
  const body = await jsonOf(check, response);
  return { status: response.status, body };
}

async function main() {
  loadRootEnv();
  const authMode = process.env["AUTH_MODE"] || "supabase";
  if (authMode !== "local") {
    fail("config", `AUTH_MODE must be "local" (got "${authMode}") - local auth routes are not registered`);
  }

  // --- 1. API liveness ------------------------------------------------------
  {
    const response = await call("api-liveness", `${API_V1}/health`);
    if (response.status !== 200) {
      fail("api-liveness", `GET /health returned ${response.status}, expected 200`);
    }
    const body = await jsonOf("api-liveness", response);
    if (!body || body.status !== "ok") {
      fail("api-liveness", 'GET /health status field is not "ok"');
    }
    if (typeof body.version !== "string" || body.version.length === 0) {
      fail("api-liveness", "GET /health response is missing a version string");
    }
    pass("api-liveness", `200 status:"ok" version ${body.version}`);
  }

  // --- 2. API readiness -----------------------------------------------------
  {
    const response = await call("api-readiness", `${API_V1}/health/ready`);
    if (response.status !== 200) {
      fail("api-readiness", `GET /health/ready returned ${response.status}, expected 200`);
    }
    const body = await jsonOf("api-readiness", response);
    if (!body || body.status !== "ready") {
      fail("api-readiness", 'GET /health/ready status field is not "ready"');
    }
    pass("api-readiness", '200 status:"ready"');
  }

  // --- 3. Auth guard (no credentials) ---------------------------------------
  {
    const response = await call("api-auth-guard", `${API_V1}/platform/administrators`);
    if (response.status !== 401) {
      fail("api-auth-guard", `GET /platform/administrators without credentials returned ${response.status}, expected 401`);
    }
    pass("api-auth-guard", "401 without credentials");
  }

  // --- 4. Web root ----------------------------------------------------------
  {
    const response = await call("web-root", `${WEB_ORIGIN}/`);
    if (response.status !== 200) {
      fail("web-root", `GET ${WEB_ORIGIN}/ returned ${response.status}, expected 200`);
    }
    const html = await response.text();
    if (!html.includes('id="root"')) {
      fail("web-root", 'GET / response HTML does not contain id="root"');
    }
    pass("web-root", '200 HTML contains id="root"');
  }

  // --- 5-7. Persona logins --------------------------------------------------
  const admin = await login("login-admin", ADMIN_EMAIL);
  if (admin.role !== "admin") fail("login-admin", `role is "${admin.role}", expected "admin"`);
  pass("login-admin", "200 role admin, source local");

  const teacher = await login("login-teacher", TEACHER_EMAIL);
  if (teacher.role !== "teacher") fail("login-teacher", `role is "${teacher.role}", expected "teacher"`);
  pass("login-teacher", "200 role teacher, source local");

  const student = await login("login-student", STUDENT_EMAIL);
  if (student.role !== "student") fail("login-student", `role is "${student.role}", expected "student"`);
  pass("login-student", "200 role student, source local");

  // --- 8. Local identity ----------------------------------------------------
  {
    const { status, body } = await authedGet("local-me", "/auth/local/me", admin.token);
    if (status !== 200) fail("local-me", `GET /auth/local/me returned ${status}, expected 200`);
    if (!body || body.success !== true || !body.data) fail("local-me", "missing success envelope");
    if (body.data.email !== ADMIN_EMAIL) fail("local-me", `email is "${body.data.email}", expected persona email`);
    if (body.data.source !== "local") fail("local-me", `source is "${body.data.source}", expected "local"`);
    pass("local-me", "200 persona email, source local");
  }

  // --- 9. Application identity ---------------------------------------------
  {
    const { status, body } = await authedGet("identity-me", "/me", student.token);
    if (status !== 200) fail("identity-me", `GET /me returned ${status}, expected 200`);
    if (!body || !body.data || !body.data.user) fail("identity-me", "missing data.user");
    if (body.data.user.email !== STUDENT_EMAIL) fail("identity-me", `email is "${body.data.user.email}"`);
    if (!body.data.user.id) fail("identity-me", "missing user id");
    pass("identity-me", "200 persona identity");
  }

  // --- 10. Tenant discovery -------------------------------------------------
  let institutionId;
  {
    const { status, body } = await authedGet("tenant-discovery", "/me/institutions", student.token);
    if (status !== 200) fail("tenant-discovery", `GET /me/institutions returned ${status}, expected 200`);
    if (!body || !Array.isArray(body.data?.institutions) || body.data.institutions.length < 1) {
      fail("tenant-discovery", "expected at least one institution");
    }
    institutionId = body.data.institutions[0]?.id;
    if (typeof institutionId !== "string" || institutionId.length === 0) {
      fail("tenant-discovery", "institution id missing");
    }
    pass("tenant-discovery", `1+ institution, id ${institutionId.slice(0, 8)}…`);
  }

  const tenantHeaders = { "x-institution-id": institutionId };

  // --- 11. Authorization context --------------------------------------------
  {
    const { status, body } = await authedGet(
      "authorization-context",
      "/me/authorization",
      student.token,
      tenantHeaders,
    );
    if (status !== 200) fail("authorization-context", `GET /me/authorization returned ${status}, expected 200`);
    if (!body || !body.data) fail("authorization-context", "missing data");
    if (body.data.institutionId !== institutionId) fail("authorization-context", "institutionId mismatch");
    if (!Array.isArray(body.data.roles) || !body.data.roles.includes("student")) {
      fail("authorization-context", `roles ${JSON.stringify(body.data.roles)} do not include "student"`);
    }
    if (!Array.isArray(body.data.permissions) || body.data.permissions.length < 1) {
      fail("authorization-context", "expected at least one permission");
    }
    pass("authorization-context", `roles=[${body.data.roles.join(", ")}], ${body.data.permissions.length} permissions`);
  }

  // --- 12. Academic years (admin) -------------------------------------------
  {
    const { status, body } = await authedGet("academics-read", "/academic-years", admin.token, tenantHeaders);
    if (status !== 200) fail("academics-read", `GET /academic-years returned ${status}, expected 200`);
    if (!body || !Array.isArray(body.data?.academicYears) || body.data.academicYears.length < 1) {
      fail("academics-read", "expected at least one academic year");
    }
    pass("academics-read", `${body.data.academicYears.length} academic year(s)`);
  }

  // --- 13. Subject offerings (admin) ----------------------------------------
  {
    const { status, body } = await authedGet("offerings-read", "/subject-offerings", admin.token, tenantHeaders);
    if (status !== 200) fail("offerings-read", `GET /subject-offerings returned ${status}, expected 200`);
    if (!body || !Array.isArray(body.data?.subjectOfferings) || body.data.subjectOfferings.length < 4) {
      fail("offerings-read", "expected at least 4 subject offerings");
    }
    pass("offerings-read", `${body.data.subjectOfferings.length} subject offerings`);
  }

  // --- 14. Timetable (admin, date query required) ---------------------------
  {
    const { status, body } = await authedGet(
      "timetable-read",
      "/scheduled-sessions?date=2025-09-08",
      admin.token,
      tenantHeaders,
    );
    if (status !== 200) fail("timetable-read", `GET /scheduled-sessions?date=… returned ${status}, expected 200`);
    if (!body || body.success !== true) fail("timetable-read", "missing success envelope");
    pass("timetable-read", "200 with date query");
  }

  // --- 15. Student assignments ----------------------------------------------
  {
    const { status, body } = await authedGet("student-assignments", "/me/assignments", student.token, tenantHeaders);
    if (status !== 200) fail("student-assignments", `GET /me/assignments returned ${status}, expected 200`);
    if (!body || !Array.isArray(body.data?.assignments) || body.data.assignments.length < 1) {
      fail("student-assignments", "expected at least one assignment");
    }
    if (typeof body.data.institutionTimezone !== "string" || body.data.institutionTimezone.length === 0) {
      fail("student-assignments", "missing institutionTimezone");
    }
    pass("student-assignments", `${body.data.assignments.length} assignment(s)`);
  }

  // --- 16. Student grades ----------------------------------------------------
  {
    const { status, body } = await authedGet("student-grades", "/me/grades", student.token, tenantHeaders);
    if (status !== 200) fail("student-grades", `GET /me/grades returned ${status}, expected 200`);
    if (!body || body.success !== true) fail("student-grades", "missing success envelope");
    pass("student-grades", "200 success envelope");
  }

  // --- 17. Student notifications --------------------------------------------
  {
    const { status, body } = await authedGet("student-notifications", "/notifications", student.token, tenantHeaders);
    if (status !== 200) fail("student-notifications", `GET /notifications returned ${status}, expected 200`);
    if (!body || !Array.isArray(body.data?.notifications) || body.data.notifications.length < 1) {
      fail("student-notifications", "expected at least one notification");
    }
    pass("student-notifications", `${body.data.notifications.length} notification(s)`);
  }

  // --- 18. Announcements (admin) ---------------------------------------------
  {
    const { status, body } = await authedGet("announcements-read", "/announcements", admin.token, tenantHeaders);
    if (status !== 200) fail("announcements-read", `GET /announcements returned ${status}, expected 200`);
    if (!body || !Array.isArray(body.data?.items)) {
      fail("announcements-read", "expected data.items array");
    }
    pass("announcements-read", `${body.data.items.length} announcement(s)`);
  }

  // --- 19. Platform admin read (admin is a platform administrator) ----------
  {
    const { status, body } = await authedGet("platform-admin-read", "/platform/administrators", admin.token);
    if (status !== 200) fail("platform-admin-read", `GET /platform/administrators returned ${status}, expected 200`);
    if (!body || body.success !== true || !Array.isArray(body.data?.items)) {
      fail("platform-admin-read", "expected success envelope with data.items");
    }
    pass("platform-admin-read", `200, ${body.data.items.length} platform administrator(s)`);
  }

  // --- 20. Platform admin guard (student is not) -----------------------------
  {
    const { status } = await authedGet("platform-admin-guard", "/platform/administrators", student.token);
    if (status !== 403) fail("platform-admin-guard", `student GET /platform/administrators returned ${status}, expected 403`);
    pass("platform-admin-guard", "403 for non-platform-admin");
  }

  // --- 21. Negative authorization (student lacks audit.read) -----------------
  {
    const { status } = await authedGet("negative-authz-audit", "/audit-logs", student.token, tenantHeaders);
    if (status !== 403) fail("negative-authz-audit", `student GET /audit-logs returned ${status}, expected 403`);
    pass("negative-authz-audit", "403 PERMISSION_DENIED");
  }

  // --- 22. Unknown persona is rejected ---------------------------------------
  {
    const response = await postJson("persona-reject", `${API_V1}/auth/local/login`, {
      email: "not-a-persona@example.com",
      password: DEV_PASSWORD,
    });
    if (response.status !== 403) fail("persona-reject", `login returned ${response.status}, expected 403`);
    const body = await jsonOf("persona-reject", response);
    if (!body || body.success !== false || body.error?.code !== "AUTH_PERSONA_NOT_ALLOWED") {
      fail("persona-reject", `expected error code AUTH_PERSONA_NOT_ALLOWED, got ${JSON.stringify(body?.error?.code)}`);
    }
    pass("persona-reject", "403 AUTH_PERSONA_NOT_ALLOWED");
  }

  // --- 23. Garbage token is rejected -----------------------------------------
  {
    const { status } = await authedGet("token-reject", "/me", "not-a-real-token");
    if (status !== 401) fail("token-reject", `GET /me with garbage token returned ${status}, expected 401`);
    pass("token-reject", "401 invalid token");
  }

  // --- 24. Refresh (canonical cookie session) --------------------------------
  // POST /auth/refresh consumes the HttpOnly edu_refresh cookie (rotating,
  // single use) and requires X-CSRF-Token to echo the readable edu_csrf
  // cookie. The legacy bearer path POST /auth/local/refresh is 404 by design.
  {
    if (!admin.cookies.refresh || !admin.cookies.csrf) {
      fail("refresh", "admin login did not set the edu_refresh and edu_csrf cookie pair");
    }
    const response = await postJson("refresh", `${API_V1}/auth/refresh`, undefined, {
      cookie: admin.cookies.header,
      "x-csrf-token": admin.cookies.csrf,
    });
    if (response.status !== 200) fail("refresh", `POST /auth/refresh returned ${response.status}, expected 200`);
    const body = await jsonOf("refresh", response);
    if (!body || body.success !== true || typeof body.data?.accessToken !== "string" || body.data.accessToken.length === 0) {
      fail("refresh", "expected a fresh accessToken in the success envelope");
    }
    if (body.data.source !== "local") {
      fail("refresh", `refresh source is "${body.data.source}", expected "local"`);
    }
    const rotated = readSessionCookies(response.headers);
    if (!rotated.refresh || rotated.refresh === admin.cookies.refresh) {
      fail("refresh", "response did not rotate the edu_refresh cookie");
    }
    admin.cookies = rotated;
    pass("refresh", "200 fresh access token, rotated refresh cookie");
  }

  // --- 25. Logout (canonical cookie session) ---------------------------------
  {
    const response = await postJson("logout", `${API_V1}/auth/logout`, undefined, {
      cookie: admin.cookies.header,
      "x-csrf-token": admin.cookies.csrf,
    });
    if (response.status !== 200) fail("logout", `POST /auth/logout returned ${response.status}, expected 200`);
    const body = await jsonOf("logout", response);
    if (!body || body.success !== true) fail("logout", "missing success envelope");
    pass("logout", "200 success");
  }

  console.log("SMOKE OK: all checks passed");
}

main().catch((error) => {
  if (!(error instanceof SmokeFailure)) {
    console.error(
      `SMOKE FAIL [internal]: ${error && error.message ? error.message : "unexpected smoke runner error"}`,
    );
  }
  process.exitCode = 1;
});
