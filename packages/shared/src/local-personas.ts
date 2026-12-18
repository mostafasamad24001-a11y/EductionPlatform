/**
 * Local development personas — single source of truth for local auth.
 *
 * Consumed by three parties so no list can drift from another:
 *   - API  : apps/api/src/auth/local-strategy.ts (allowlist + token subjects)
 *   - DB   : packages/database/src/seeds/seed-demo.ts (rows it provisions)
 *   - Web  : apps/web local login screen (persona picker)
 *
 * Each persona UUID is a valid RFC-4122 version-4 UUID and is used as:
 *   - application_users.id
 *   - application_users.auth_user_id (auth.users.id, local development only)
 *   - the `sub` claim of the local development JWT
 *
 * These identities exist ONLY when AUTH_MODE=local and are never recognised by
 * the hosted identity provider.
 */

export type LocalPersonaRole = "admin" | "teacher" | "student";

export interface LocalPersona {
  /** Deterministic UUID shared by the local auth subject and application user. */
  readonly userId: string;
  /** Login email; also application_users.email (unique, case-insensitive). */
  readonly email: string;
  /** System role key granted to this persona's membership. */
  readonly role: LocalPersonaRole;
  readonly firstName: string;
  readonly lastName: string;
  /** Convenience label for UI surfaces (login picker, audit actor labels). */
  readonly displayName: string;
}

export const LOCAL_PERSONAS: readonly LocalPersona[] = [
  {
    userId: "10000000-0000-4000-8000-000000000001",
    email: "admin@education-template.local",
    role: "admin",
    firstName: "Amal",
    lastName: "Admin",
    displayName: "Amal Admin",
  },
  {
    userId: "10000000-0000-4000-8000-000000000002",
    email: "teacher1@education-template.local",
    role: "teacher",
    firstName: "Tariq",
    lastName: "Teacher",
    displayName: "Tariq Teacher",
  },
  {
    userId: "10000000-0000-4000-8000-000000000003",
    email: "teacher2@education-template.local",
    role: "teacher",
    firstName: "Layla",
    lastName: "Teacher",
    displayName: "Layla Teacher",
  },
  {
    userId: "10000000-0000-4000-8000-000000000010",
    email: "student1@education-template.local",
    role: "student",
    firstName: "Sami",
    lastName: "Student",
    displayName: "Sami Student",
  },
  {
    userId: "10000000-0000-4000-8000-000000000011",
    email: "student2@education-template.local",
    role: "student",
    firstName: "Nour",
    lastName: "Student",
    displayName: "Nour Student",
  },
  {
    userId: "10000000-0000-4000-8000-000000000012",
    email: "student3@education-template.local",
    role: "student",
    firstName: "Omar",
    lastName: "Student",
    displayName: "Omar Student",
  },
  {
    userId: "10000000-0000-4000-8000-000000000013",
    email: "student4@education-template.local",
    role: "student",
    firstName: "Hala",
    lastName: "Student",
    displayName: "Hala Student",
  },
  {
    userId: "10000000-0000-4000-8000-000000000014",
    email: "student5@education-template.local",
    role: "student",
    firstName: "Ziad",
    lastName: "Student",
    displayName: "Ziad Student",
  },
];

/** Allowlist form: the only emails local authentication will ever accept. */
export const LOCAL_PERSONA_EMAILS: readonly string[] = LOCAL_PERSONAS.map(
  (persona) => persona.email,
);

const PERSONA_BY_EMAIL: ReadonlyMap<string, LocalPersona> = new Map(
  LOCAL_PERSONAS.map((persona) => [persona.email, persona]),
);

const PERSONA_BY_USER_ID: ReadonlyMap<string, LocalPersona> = new Map(
  LOCAL_PERSONAS.map((persona) => [persona.userId, persona]),
);

/** Case- and whitespace-insensitive persona lookup; undefined when unknown. */
export function findLocalPersona(email: string): LocalPersona | undefined {
  if (typeof email !== "string") {
    return undefined;
  }
  return PERSONA_BY_EMAIL.get(email.trim().toLowerCase());
}

/** Persona lookup by deterministic UUID (local JWT subject). */
export function findLocalPersonaById(userId: string): LocalPersona | undefined {
  if (typeof userId !== "string") {
    return undefined;
  }
  return PERSONA_BY_USER_ID.get(userId.trim().toLowerCase());
}
