/* eslint-disable no-undef */
/**
 * Shared helpers for the local development scripts.
 *
 * ESM, zero dependencies (Node >= 20 built-ins only: fetch, AbortSignal).
 * Never prints a secret value: env diagnostics name keys only.
 */
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
export const SCRIPTS_DIR = path.join(ROOT_DIR, "scripts");
export const API_DIR = path.join(ROOT_DIR, "apps", "api");
export const WEB_DIR = path.join(ROOT_DIR, "apps", "web");

// WEB_PORT lets the Replit launcher use port 5000 without changing local defaults.
export const API_PORT = Number(process.env["API_PORT"] ?? 3001);
export const WEB_PORT = Number(process.env["WEB_PORT"] ?? 5173);
export const API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
export const API_V1 = `${API_ORIGIN}/api/v1`;
export const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;

export function log(prefix, message) {
  process.stdout.write(`[${prefix}] ${message}\n`);
}

export function logError(prefix, message) {
  process.stderr.write(`[${prefix}] ${message}\n`);
}

function parseEnvText(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/** Parse the workspace-root .env into a plain object; null when unreadable. */
export function readRootEnv() {
  try {
    return parseEnvText(readFileSync(path.join(ROOT_DIR, ".env"), "utf8"));
  } catch {
    return null;
  }
}

/** Fill process.env from the root .env without overriding existing values. */
export function loadRootEnv() {
  const parsed = readRootEnv();
  if (parsed === null) return false;
  for (const [key, value] of Object.entries(parsed)) {
    if (!(key in process.env)) process.env[key] = value;
  }
  return true;
}

export function isLoopbackHostname(hostname) {
  const value = String(hostname ?? "")
    .trim()
    .toLowerCase();
  if (value === "localhost" || value === "::1" || value === "[::1]") return true;
  return /^127(\.\d{1,3}){3}$/.test(value.replace(/^::ffff:/, ""));
}

/**
 * Bounded HTTP request built on the global fetch.
 * Resolves { ok, status, text, json, headers, error }; never throws.
 * `headers` is the live Headers object (needed to read Set-Cookie for the
 * cookie-based auth lifecycle).
 */
export async function request(url, options = {}, timeoutMs = 5000) {
  try {
    const { headers, ...rest } = options;
    const response = await fetch(url, {
      redirect: "manual",
      ...rest,
      headers: { connection: "close", ...(headers ?? {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    let json = null;
    try {
      json = text === "" ? null : JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: true, status: response.status, text, json, headers: response.headers };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      text: "",
      json: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Poll a URL until it answers with any HTTP status; false on timeout. */
export async function waitForHttp(url, timeoutMs = 30000, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const result = await request(url, {}, 2000);
    if (result.ok) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/**
 * Spawn a command in the background: returns { child, done } where done
 * resolves to { code, stdout, stderr }. Never throws.
 * On Windows the command runs through cmd.exe by default (so .cmd shims
 * such as pnpm resolve); pass { shell: false } for full-path executables.
 */
export function spawnCommand(command, args, options = {}) {
  const useShell = options.shell ?? process.platform === "win32";
  const capture = options.capture === true;
  // With shell:true Node only concatenates (and now warns DEP0190), so build
  // one quoted command line ourselves; with shell:false pass the argv array.
  const spawnTarget = useShell
    ? [command, ...args]
        .map((part) => (/\s/.test(part) ? `"${part}"` : part))
        .join(" ")
    : command;
  const child = spawn(spawnTarget, useShell ? [] : args, {
    cwd: options.cwd ?? ROOT_DIR,
    env: { ...process.env, ...(options.env ?? {}) },
    shell: useShell,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    windowsHide: true,
  });
  let stdout = "";
  let stderr = "";
  if (capture) {
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (options.echo === true) process.stdout.write(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
      if (options.echo !== false) process.stderr.write(chunk);
    });
  }
  let timer;
  const done = new Promise((resolve) => {
    const finish = (result) => {
      if (timer) clearTimeout(timer);
      resolve(result);
    };
    if (options.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        killTree(child);
        finish({
          code: 124,
          stdout,
          stderr: `${stderr}\ncommand timed out after ${options.timeoutMs}ms: ${command} ${args.join(" ")}`,
        });
      }, options.timeoutMs);
    }
    child.on("error", (error) => {
      finish({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on("close", (code, signal) => {
      finish({ code: code ?? (signal ? 1 : 0), stdout, stderr });
    });
  });
  return { child, done };
}

/**
 * Run a command to completion, inheriting stdio or capturing output.
 * Always resolves (never rejects): { code, stdout, stderr }.
 */
export function runCommand(command, args, options = {}) {
  return spawnCommand(command, args, options).done;
}

/** Convenience wrapper: pnpm <args> from the workspace root. */
export function runPnpm(args, options = {}) {
  return runCommand("pnpm", args, options);
}

/** Terminate a spawned child and (on Windows) its whole process tree. */
export function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    });
    return;
  }
  child.kill("SIGTERM");
  const timer = setTimeout(() => {
    if (child.exitCode === null) child.kill("SIGKILL");
  }, 3000);
  if (typeof timer.unref === "function") timer.unref();
}

/** Parse `key: <integer>` lines into an object (seed CLI output format). */
export function parseCountLines(text) {
  const counts = {};
  for (const line of String(text).split(/\r?\n/)) {
    const match = /^([A-Za-z][A-Za-z0-9_ ]*):\s*(\d+)\s*$/.exec(line.trim());
    if (match && match[1] !== undefined && match[2] !== undefined) {
      counts[match[1].trim()] = Number(match[2]);
    }
  }
  return counts;
}

/** Keep only the given keys (missing keys become undefined for diffing). */
export function pickCounts(counts, keys) {
  const out = {};
  for (const key of keys) out[key] = counts[key];
  return out;
}

/** Structural equality check returning human-readable differences. */
export function diffCounts(expected, actual) {
  const problems = [];
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  for (const key of [...keys].sort()) {
    const want = expected[key];
    const got = actual[key];
    if (want === undefined) problems.push(`${key}: unexpected count ${got}`);
    else if (got === undefined) problems.push(`${key}: missing (expected ${want})`);
    else if (want !== got) problems.push(`${key}: expected ${want}, got ${got}`);
  }
  return problems;
}
