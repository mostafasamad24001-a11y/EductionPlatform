import type { PassThrough } from "node:stream";

/**
 * SSE stream registry — tracks every open realtime transport stream and the
 * institution it belongs to (Phase 3 — Prompt 3).
 *
 * The registry enables post-commit institution revocation: when an
 * institution is suspended or archived, every open SSE stream for that
 * institution is ended so no live connection outlives the lifecycle change.
 * The client's reconnect attempt then fails tenant resolution (suspended or
 * archived institution) and the stream stays closed.
 */
const streamInstitutions = new Map<PassThrough, string>();

/** Register an open stream against its institution. */
export function registerRealtimeStream(
  stream: PassThrough,
  institutionId: string,
): void {
  streamInstitutions.set(stream, institutionId);
}

/** Unregister a stream (idempotent). */
export function unregisterRealtimeStream(stream: PassThrough): void {
  streamInstitutions.delete(stream);
}

/**
 * End every open stream. Called from the Fastify onClose hook so a shutdown
 * never leaves a privileged connection dangling.
 */
export function closeRealtimeStreams(): void {
  for (const stream of streamInstitutions.keys()) {
    try {
      if (!stream.writableEnded) stream.end();
    } catch {
      // A stream that refuses to close is still removed below.
    }
  }
  streamInstitutions.clear();
}

/** End every open stream belonging to one institution (post-commit revoke). */
export function revokeInstitutionStreams(institutionId: string): void {
  for (const [stream, streamInstitutionId] of streamInstitutions) {
    if (streamInstitutionId !== institutionId) continue;
    streamInstitutions.delete(stream);
    try {
      if (!stream.writableEnded) stream.end();
    } catch {
      // Already gone.
    }
  }
}

/** Number of live streams — observability for tests and shutdown assertions. */
export function realtimeStreamCount(): number {
  return streamInstitutions.size;
}
