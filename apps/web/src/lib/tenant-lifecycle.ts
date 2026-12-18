/**
 * Institution lifecycle notification registry (Phase 3 — Prompt 3).
 *
 * The tenant request helper emits an event when a request fails with
 * INSTITUTION_SUSPENDED or INSTITUTION_ARCHIVED — the platform has just
 * transitioned the institution out of active status. The InstitutionProvider
 * subscribes here to clear the stale selection and drop every cached query
 * for the affected institution, so a suspended/archived tenant can never
 * linger as the active selection.
 */
export type InstitutionLifecycleCode =
  | "INSTITUTION_SUSPENDED"
  | "INSTITUTION_ARCHIVED";

export type InstitutionLifecycleListener = (
  institutionId: string,
  code: InstitutionLifecycleCode,
) => void;

const listeners = new Set<InstitutionLifecycleListener>();

/** Subscribe — returns an unsubscribe function. */
export function onInstitutionLifecycleEvent(
  listener: InstitutionLifecycleListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Emit a lifecycle event — called by the tenant request helper. */
export function notifyInstitutionLifecycle(
  institutionId: string,
  code: InstitutionLifecycleCode,
): void {
  for (const listener of listeners) {
    try {
      listener(institutionId, code);
    } catch {
      // A broken subscriber must never break the request path.
    }
  }
}
