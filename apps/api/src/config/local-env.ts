/**
 * Root `.env` loading for the API server.
 *
 * The workspace root holds the canonical local environment file. It is an
 * optional *fill-in* source, never an override source:
 *
 * - a key already present in `process.env` always wins, so
 *   `NODE_ENV=production pnpm start` still behaves as production;
 * - a missing file is a normal condition, not an error (production images
 *   ship no `.env`);
 * - error output names keys only - never values, never connection strings.
 *
 * Resolution is relative to this module (not `process.cwd()`), so the file
 * is found identically under `tsx src/server.ts` and `node dist/server.js`.
 *
 * This module must be called BEFORE configuration validation. See server.ts.
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

/** Repository-root `.env`, resolved from this file's own location. */
export const LOCAL_ENV_FILE = fileURLToPath(
  new URL("../../../../.env", import.meta.url),
);

const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Apply `envFile` to `target`, filling only keys that are not already set.
 * Returns true when the file existed and was applied.
 */
export function loadLocalEnv(
  envFile: string = LOCAL_ENV_FILE,
  target: NodeJS.ProcessEnv = process.env,
): boolean {
  if (!existsSync(envFile)) {
    return false;
  }

  const parsed = parseEnv(readFileSync(envFile, "utf8"));
  for (const [key, value] of Object.entries(parsed)) {
    if (value === undefined || !ENV_KEY_PATTERN.test(key)) {
      continue;
    }
    if (target[key] === undefined) {
      target[key] = value;
    }
  }
  return true;
}
