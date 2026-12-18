import { onlineManager } from "@tanstack/react-query";
import { reloadApplication } from "./reload";

/**
 * Chunk-load failure recovery.
 *
 * A lazy route chunk can fail after a deploy (hashed asset names change) or
 * while offline. Recovery is conservative and session scoped:
 *
 * - recognized chunk failure + no recent recovery → write a marker and reload
 *   the application once;
 * - recognized chunk failure while a fresh marker exists → no reload, show the
 *   stable route fallback (prevents reload → chunk failure → reload loops);
 * - offline → no reload, show the offline fallback;
 * - a successful dynamic import clears the marker so future genuine failures
 *   can recover again; a stale marker (older than the window) also expires.
 *
 * The marker stores a numeric timestamp only — never tokens, credentials,
 * or any other sensitive value.
 */
export const CHUNK_RECOVERY_KEY = "education-template:chunk-recovery";

export const CHUNK_RECOVERY_WINDOW_MS = 30_000;

/**
 * Conservative chunk-load signatures across Chrome/Firefox/Safari/webpack.
 * Anything not recognized is treated as a normal render error.
 */
const CHUNK_LOAD_PATTERNS: readonly RegExp[] = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS for chunk/i,
  /Loading chunk [^\s]+ failed/i,
  /Loading CSS chunk [^\s]+ failed/i,
];

export function isChunkLoadError(error: unknown): boolean {
  if (error instanceof Error) {
    if (error.name === "ChunkLoadError") return true;
    return CHUNK_LOAD_PATTERNS.some((pattern) => pattern.test(error.message));
  }
  return false;
}

export type ChunkRecoveryAction = "reloaded" | "offline" | "blocked";

/**
 * In-memory companion of the sessionStorage marker. Covers the case where
 * storage is unavailable (privacy mode) so a single page session still never
 * reloads more than once inside the recovery window.
 */
let inMemoryAttemptAt: number | null = null;

export function attemptChunkRecovery(): ChunkRecoveryAction {
  if (onlineManager.isOnline() === false) {
    return "offline";
  }

  const now = Date.now();
  const lastAttemptAt = Math.max(readMarker() ?? 0, inMemoryAttemptAt ?? 0);
  if (lastAttemptAt > 0 && now - lastAttemptAt < CHUNK_RECOVERY_WINDOW_MS) {
    return "blocked";
  }

  inMemoryAttemptAt = now;
  writeMarker(now);
  reloadApplication();
  return "reloaded";
}

/**
 * Called after a dynamic route module resolves successfully: the asset graph
 * is healthy again, so the next genuine chunk failure may recover once more.
 */
export function clearChunkRecoveryMarker(): void {
  inMemoryAttemptAt = null;
  try {
    sessionStorage.removeItem(CHUNK_RECOVERY_KEY);
  } catch {
    // Storage unavailable (privacy mode) — expiry window still bounds recovery.
  }
}

function readMarker(): number | null {
  try {
    const raw = sessionStorage.getItem(CHUNK_RECOVERY_KEY);
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeMarker(value: number): void {
  try {
    sessionStorage.setItem(CHUNK_RECOVERY_KEY, String(value));
  } catch {
    // Storage unavailable — the in-memory guard above still bounds reloads
    // for this page session.
  }
}
