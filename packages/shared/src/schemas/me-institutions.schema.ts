import { z } from "zod";

/**
 * Institution status as returned by the discovery endpoint.
 * Mirrors the database CHECK constraint.
 */
export const institutionStatusSchema = z.enum(["active", "suspended", "archived"]);

/**
 * Membership status as returned by the discovery endpoint.
 * Mirrors the database CHECK constraint.
 */
export const membershipStatusSchema = z.enum(["invited", "active", "suspended", "archived"]);

/**
 * A single institution membership entry from GET /api/v1/me/institutions.
 *
 * Contains the minimum data needed for institution selection.
 * No roles, permissions, or platform-admin data.
 */
export const meInstitutionItemSchema = z.object({
  /** institution UUID */
  id: z.string().guid(),
  /** institution display name */
  name: z.string(),
  /** institution URL slug */
  slug: z.string(),
  /** membership UUID linking this user to this institution */
  membershipId: z.string().guid(),
  /** membership status — determines if selectable */
  membershipStatus: membershipStatusSchema,
  /** institution status — determines if selectable */
  institutionStatus: institutionStatusSchema,
});

/**
 * Derived selectability flag.
 * ACTIVE institution + ACTIVE membership = selectable.
 * This is a frontend convenience — backend does NOT re-validate here.
 */
export const selectableInstitutionSchema = meInstitutionItemSchema.extend({
  /** true when institution is active AND membership is active */
  selectable: z.boolean(),
});

/**
 * Full response shape for GET /api/v1/me/institutions.
 */
export const meInstitutionsResponseSchema = z.object({
  institutions: z.array(selectableInstitutionSchema),
});

/**
 * TypeScript types derived from schemas.
 */
export type MeInstitutionItem = z.infer<typeof meInstitutionItemSchema>;
export type SelectableInstitution = z.infer<typeof selectableInstitutionSchema>;
export type MeInstitutionsResponse = z.infer<typeof meInstitutionsResponseSchema>;
