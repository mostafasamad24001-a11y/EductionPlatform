/**
 * Smoke-runner process tests (Release Hardening plan §50/§68).
 *
 * scripts/smoke.mjs is executed as a real child process against a local stub
 * HTTP server (or a deliberately unreachable base URL). No real API, database,
 * or credentials are involved.
 *
 * Cases (plan §75 — 3 here; combined with migrate-runner.db.test.ts = 7 total):
 *   1. all checks against a fully passing stub -> exit 0
 *   2. unreachable/invalid API base -> exit 1 with the failed check named
 *   3. missing SMOKE_API_BASE_URL -> exit 1 naming the missing variable
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import { resolve } from "node:path";

const SMOKE_PATH = resolve(process.cwd(), "../../scripts/smoke.mjs");

let server: Server;
let stubOrigin: string;

function runSmoke(env: Record<string, string | undefined>): Promise<{ code: number; output: string }> {
  return new Promise((resolvePromise) => {
    const childEnv: NodeJS.ProcessEnv = { ...process.env };
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) {
        delete childEnv[key];
      } else {
        childEnv[key] = value;
      }
    }
    const child = spawn(process.execPath, [SMOKE_PATH], {
      cwd: process.cwd(),
      env: childEnv,
    });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    child.on("close", (code) => {
      resolvePromise({ code: code === null ? -1 : code, output });
    });
  });
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = req.url ?? "/";
    if (url.startsWith("/api/v1/health/ready")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "ready" }));
      return;
    }
    if (url.startsWith("/api/v1/health")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "ok", version: "0.1.0", timestamp: "2026-01-01T00:00:00.000Z" }));
      return;
    }
    if (url.startsWith("/api/v1/platform/administrators")) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: false, error: { code: "AUTH_MISSING_TOKEN" } }));
      return;
    }
    if (url === "/") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end('<!doctype html><html><body><div id="root"></div></body></html>');
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  });
  await new Promise<void>((resolvePromise) => {
    server.listen(0, "127.0.0.1", () => resolvePromise());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("stub server failed to bind an ephemeral port");
  }
  stubOrigin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  if (server) {
    await new Promise<void>((resolvePromise) => {
      server.close(() => resolvePromise());
    });
  }
});

describe("post-deployment smoke runner (scripts/smoke.mjs) — plan §50 exit contract", () => {
  it("exits 0 when every check passes against a healthy deployment", async () => {
    const { code, output } = await runSmoke({
      SMOKE_API_BASE_URL: `${stubOrigin}/api/v1`,
      SMOKE_WEB_URL: stubOrigin,
    });
    expect(output).toContain("SMOKE PASS [api-liveness]");
    expect(output).toContain("SMOKE PASS [api-readiness]");
    expect(output).toContain("SMOKE PASS [api-auth-guard]");
    expect(output).toContain("SMOKE PASS [web-root]");
    expect(output).toContain("SMOKE OK: all checks passed");
    expect(code).toBe(0);
  }, 30000);

  it("exits 1 and names the failed check when the API base is unreachable", async () => {
    const { code, output } = await runSmoke({
      SMOKE_API_BASE_URL: "http://127.0.0.1:9/api/v1",
      SMOKE_WEB_URL: undefined,
    });
    expect(output).toContain("SMOKE FAIL [api-liveness]");
    expect(code).toBe(1);
  }, 30000);

  it("exits 1 naming SMOKE_API_BASE_URL when the required variable is missing", async () => {
    const { code, output } = await runSmoke({
      SMOKE_API_BASE_URL: undefined,
      SMOKE_WEB_URL: undefined,
    });
    expect(output).toContain("SMOKE_API_BASE_URL is required");
    expect(output).toContain("SMOKE FAIL [config]");
    expect(code).toBe(1);
  }, 30000);
});
