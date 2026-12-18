/**
 * System role definitions — source of truth for role seeds.
 *
 * These are the built-in system roles (is_system = true).
 * Keys are immutable. Application must not rename or delete them.
 */
export const SYSTEM_ROLES = [
  { key: "student", name: "Student", description: "Student role with limited access to own data and content" },
  { key: "teacher", name: "Teacher", description: "Teacher role with institution-scoped instructional access" },
  { key: "admin", name: "Admin", description: "Administrator role with full institution management capabilities" },
] as const;

export type SystemRoleKey = (typeof SYSTEM_ROLES)[number]["key"];
