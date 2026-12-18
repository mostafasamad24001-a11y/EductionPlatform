/**
 * Generic timezone helpers used across domains.
 *
 * These functions were extracted from the Assignments feature to enable
 * reuse without circular coupling between modules. Behavior is identical
 * to the original implementations.
 */

export function toDate(value: string | null | undefined): Date | null | undefined {
  return value === undefined ? undefined : value === null ? null : new Date(value);
}

export function iso(value: Date | string | null): string | null {
  return value === null
    ? null
    : value instanceof Date
      ? value.toISOString()
      : new Date(value).toISOString();
}
