/**
 * Root `.env` resolution for database-package CLIs.
 *
 * The repository's canonical local environment file lives at the workspace
 * root. Every database CLI resolves it from its own module URL, never from
 * `process.cwd()`, so the commands behave identically however they are
 * invoked (root script, `pnpm --filter`, editor task).
 *
 * Semantics match `--env-file`: the file only *fills* the process
 * environment. A key that is already exported by the caller always wins, so
 * an explicit `DATABASE_URL=... pnpm db:migrate` overrides the file.
 *
 * Never prints values or connection strings.
 */
import { existsSync } from "node:fs";

/**
 * Load `envFile` into `process.env` without overriding existing keys.
 * Returns true when the file existed and was applied, false otherwise.
 * A missing file is not an error.
 */
export function loadEnvFile(envFile: string): boolean {
  if (!existsSync(envFile)) {
    return false;
  }
  process.loadEnvFile(envFile);
  return true;
}
