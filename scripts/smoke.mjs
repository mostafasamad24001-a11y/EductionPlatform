#!/usr/bin/env node
/* eslint-disable no-undef */
/**
 * Read-only post-deployment smoke checks (Release Hardening plan §50).
 *
 * Inputs (environment):
 *   SMOKE_API_BASE_URL  required — API base including version prefix, e.g. https://api.example.com/api/v1
 *   SMOKE_WEB_URL       optional — deployed web origin; when set, the web root is checked
 *
 * Checks (plan §50):
 *   1. GET {api}/health                 -> 200, status "ok", version string present
 *   2. GET {api}/health/ready           -> 200, status "ready"
 *   3. GET {api}/platform/administrators (no Authorization) -> 401
 *   4. GET {web}/                       -> 200, HTML contains id="root"   (only when SMOKE_WEB_URL set)
 *
 * Exit contract: every check passes -> 0; any failure -> 1 with the failed check named.
 * Prohibited: any POST/PUT/PATCH/DELETE, any credential use, any platform-admin
 * grant/revoke, any local database access, any secret output.
 */
'use strict';

const REQUEST_TIMEOUT_MS = 5000;

class SmokeFailure extends Error {
  constructor(check) {
    super(`smoke check failed: ${check}`);
    this.check = check;
  }
}

/**
 * Plan §50: print the named failed check and unwind (no hard process.exit —
 * exiting while fetch sockets are mid-teardown trips a libuv Windows
 * assertion that replaces the exit code with 0xC0000409).
 */
function fail(check, detail) {
  console.error(`SMOKE FAIL [${check}]: ${detail}`);
  throw new SmokeFailure(check);
}

function pass(check, detail) {
  console.log(`SMOKE PASS [${check}]${detail ? `: ${detail}` : ''}`);
}

async function fetchChecked(check, url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      ...options,
      redirect: 'manual',
      headers: { connection: 'close', ...(options.headers || {}) },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    fail(check, `request error for ${url} (${error && error.message ? error.message : 'unknown error'})`);
  }
  return response;
}

async function main() {
  const apiBase = process.env['SMOKE_API_BASE_URL'];
  const webUrl = process.env['SMOKE_WEB_URL'];

  // --- Input validation (never prints secrets; only echoes operator-supplied URLs) ---
  if (!apiBase) {
    fail('config', 'SMOKE_API_BASE_URL is required');
  }
  let apiUrl;
  try {
    apiUrl = new URL(apiBase);
    if (apiUrl.protocol !== 'http:' && apiUrl.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
  } catch {
    fail('config', `SMOKE_API_BASE_URL is not a valid http(s) URL: ${apiBase}`);
  }
  const api = apiUrl.toString().replace(/\/+$/, '');

  // --- Check 1: API liveness ---
  const health = await fetchChecked('api-liveness', `${api}/health`);
  if (health.status !== 200) {
    fail('api-liveness', `GET ${api}/health returned ${health.status}, expected 200`);
  }
  let healthBody;
  try {
    healthBody = await health.json();
  } catch {
    fail('api-liveness', 'GET /health did not return JSON');
  }
  if (!healthBody || healthBody.status !== 'ok') {
    fail('api-liveness', `GET /health status field is not "ok"`);
  }
  if (typeof healthBody.version !== 'string' || healthBody.version.length === 0) {
    fail('api-liveness', 'GET /health response is missing a version string');
  }
  pass('api-liveness', `200 status:"ok" version ${healthBody.version}`);

  // --- Check 2: API readiness ---
  const ready = await fetchChecked('api-readiness', `${api}/health/ready`);
  if (ready.status !== 200) {
    fail('api-readiness', `GET ${api}/health/ready returned ${ready.status}, expected 200`);
  }
  let readyBody;
  try {
    readyBody = await ready.json();
  } catch {
    fail('api-readiness', 'GET /health/ready did not return JSON');
  }
  if (!readyBody || readyBody.status !== 'ready') {
    fail('api-readiness', 'GET /health/ready status field is not "ready"');
  }
  pass('api-readiness', '200 status:"ready"');

  // --- Check 3: identity-protected route without credentials returns 401 ---
  const guarded = await fetchChecked('api-auth-guard', `${api}/platform/administrators`);
  if (guarded.status !== 401) {
    fail('api-auth-guard', `GET ${api}/platform/administrators without credentials returned ${guarded.status}, expected 401`);
  }
  pass('api-auth-guard', '401 without credentials');

  // --- Check 4 (optional): deployed web root ---
  if (webUrl) {
    let webTarget;
    try {
      webTarget = new URL(webUrl);
      if (webTarget.protocol !== 'http:' && webTarget.protocol !== 'https:') {
        throw new Error('unsupported protocol');
      }
    } catch {
      fail('config', `SMOKE_WEB_URL is not a valid http(s) URL: ${webUrl}`);
    }
    const web = await fetchChecked('web-root', `${webTarget.toString().replace(/\/+$/, '')}/`);
    if (web.status !== 200) {
      fail('web-root', `GET ${webUrl}/ returned ${web.status}, expected 200`);
    }
    const html = await web.text();
    if (!html.includes('id="root"')) {
      fail('web-root', 'GET / response HTML does not contain id="root"');
    }
    pass('web-root', '200 HTML contains id="root"');
  } else {
    console.log('SMOKE SKIP [web-root]: SMOKE_WEB_URL not set');
  }

  console.log('SMOKE OK: all checks passed');
}

main().catch((error) => {
  if (!(error instanceof SmokeFailure)) {
    console.error(
      `SMOKE FAIL [internal]: ${error && error.message ? error.message : 'unexpected smoke runner error'}`
    );
  }
  process.exitCode = 1;
});
