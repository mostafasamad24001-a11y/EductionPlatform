import { z } from "zod";

/**
 * Canonical permission catalog - single source of truth.
 *
 * 31 approved application capabilities.
 * This list is closed and validated at both compile time and runtime.
 * No arbitrary strings are accepted as PermissionKey.
 */
export const PERMISSION_KEYS = [
  "users.read",
  "users.manage",
  "institutions.read",
  "institutions.manage",
  "memberships.read",
  "memberships.manage",
  "attendance.read",
  "attendance.record",
  "assignments.read",
  "assignments.manage",
  "assignments.submit",
  "assessments.read",
  "assessments.manage",
  "assessments.take",
  "grades.read_own",
  "grades.read_authorized",
  "grades.manage",
  "content.read",
  "content.manage",
  "timetable.read",
  "timetable.manage",
  "notifications.read",
  "notifications.manage",
  "reports.read",
  "academics.read",
  "academics.manage",
  "announcements.read",
  "announcements.manage",
  "audit.read",
  "support.cases.create",
  "support.cases.manage",
] as const;

/**
 * PermissionKey — compile-time closed union of all approved permission keys.
 * Arbitrary strings will not satisfy this type.
 */
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

/**
 * Zod schema for runtime validation of permission keys.
 * Rejects any string not in the canonical catalog.
 */
export const PermissionKeySchema = z.enum(PERMISSION_KEYS);

/**
 * Parse and validate a string as a PermissionKey.
 *
 * Returns the validated PermissionKey on success.
 * Throws z.ZodError on unknown permission key — do NOT use for DB-resolved
 * strings that should fail closed; use parsePermissionKey instead.
 *
 * @param value - String to validate
 * @returns Validated PermissionKey
 * @throws {z.ZodError} If value is not in the canonical catalog
 */
export function parsePermissionKey(value: string): PermissionKey {
  return PermissionKeySchema.parse(value);
}

/**
 * Safe check: returns true if value is a valid PermissionKey.
 * Use for conditional logic without throwing.
 */
export function isValidPermissionKey(value: string): value is PermissionKey {
  return PermissionKeySchema.safeParse(value).success;
}
