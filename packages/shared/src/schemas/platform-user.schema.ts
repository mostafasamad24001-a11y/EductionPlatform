/**
 * Platform user directory — shared contracts (Phase 3, Prompt 5).
 *
 * Read-only global user directory: list + detail. Request/query schemas define
 * the exact accepted input (`.strict()` rejects unknown keys such as tenant id,
 * membership id, phone, provider, or any mutation field). Response schemas
 * define the exact serialized DTO shapes — they are the projection boundary:
 * anything a schema does not declare is stripped before it reaches a client.
 *
 * Deliberate exclusions (Prompt 5 decision gates):
 * - `phone`, `avatarUrl`, `authUserId` (raw auth subject), first/last name
 *   split, provider label, program/cohort — none are declared, so none can be
 *   serialized. Email IS exposed: operational search by email is the point of
 *   a directory, and the Platform plane already exposes it
 *   (`platformAdministratorItemSchema.user.email`).
 * - No membership mutation, impersonation, or login-as field exists here.
 */

import { z } from "zod";
import { accountStatusSchema } from "./invitations.schema.js";
import { institutionStatusSchema, membershipStatusSchema } from "./me-institutions.schema.js";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

/**
 * Application-account lifecycle. Mirrors the `application_users.status` CHECK
 * constraint (`invited|active|suspended|deactivated`) — re-used from
 * `invitations.schema.ts` rather than re-declared.
 */
export type PlatformUserStatus = z.infer<typeof accountStatusSchema>;

/** Institution membership lifecycle — `me-institutions.schema.ts`. */
export type PlatformMembershipStatus = z.infer<typeof membershipStatusSchema>;

// ---------------------------------------------------------------------------
// Params
// ---------------------------------------------------------------------------

export const platformUserIdParamsSchema = z
  .object({ applicationUserId: uuid })
  .strict();

// ---------------------------------------------------------------------------
// Query schemas
// ---------------------------------------------------------------------------

/**
 * Directory sort columns. `createdAt` + `desc` mirrors the institution list
 * default so both Platform directories order deterministically the same way.
 */
export const platformUserSortBySchema = z.enum([
  "email",
  "displayName",
  "status",
  "createdAt",
  "updatedAt",
]);

export const platformUserSortDirectionSchema = z.enum(["asc", "desc"]);

/**
 * GET /api/v1/platform/users — `status` omitted means no filter.
 *
 * `search` is an optional case-insensitive substring matched against email,
 * display name and first/last name (trimmed, at most 100 characters; empty
 * resolves to no filter). `sortBy`/`sortDirection` choose the ordering with
 * `id` as the deterministic tiebreaker.
 */
export const listPlatformUsersQuerySchema = z
  .object({
    ...pagination,
    status: accountStatusSchema.optional(),
    search: z
      .string()
      .trim()
      .max(100, "Search must be at most 100 characters")
      .optional(),
    sortBy: platformUserSortBySchema.default("createdAt"),
    sortDirection: platformUserSortDirectionSchema.default("desc"),
  })
  .strict();

// ---------------------------------------------------------------------------
// Response schemas
// ---------------------------------------------------------------------------

export const platformUserItemSchema = z
  .object({
    id: uuid,
    email: z.string().email(),
    displayName: z.string().nullable(),
    status: accountStatusSchema,
    preferredLanguage: z.enum(["en", "ar"]),
    /** Total institution memberships across every institution. */
    membershipCount: z.number().int().min(0),
    /** Memberships whose own status is `active` (institution status excluded). */
    activeMembershipCount: z.number().int().min(0),
    createdAt: instant,
    updatedAt: instant,
  })
  .strict();

export const platformUserMembershipSchema = z
  .object({
    membershipId: uuid,
    status: membershipStatusSchema,
    joinedAt: instant,
    /** Role keys only (`student`, `teacher`, `admin`, …) — never permission lists. */
    roles: z.array(z.string()),
    institution: z
      .object({
        id: uuid,
        name: z.string(),
        slug: z.string(),
        status: institutionStatusSchema,
      })
      .strict(),
  })
  .strict();

export const platformUserDetailSchema = platformUserItemSchema
  .extend({ memberships: z.array(platformUserMembershipSchema) })
  .strict();

export const listPlatformUsersResponseSchema = z
  .object({
    items: z.array(platformUserItemSchema),
    total: z.number().int().min(0),
    limit: z.number().int(),
    offset: z.number().int(),
    hasMore: z.boolean(),
  })
  .strict();

export const platformUserDetailResponseSchema = z
  .object({ user: platformUserDetailSchema })
  .strict();

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PlatformUserIdParams = z.infer<typeof platformUserIdParamsSchema>;
export type PlatformUserSortBy = z.infer<typeof platformUserSortBySchema>;
export type PlatformUserSortDirection = z.infer<typeof platformUserSortDirectionSchema>;
export type ListPlatformUsersQuery = z.infer<typeof listPlatformUsersQuerySchema>;
export type PlatformUserItem = z.infer<typeof platformUserItemSchema>;
export type PlatformUserMembership = z.infer<typeof platformUserMembershipSchema>;
export type PlatformUserDetail = z.infer<typeof platformUserDetailSchema>;
export type ListPlatformUsersResponse = z.infer<typeof listPlatformUsersResponseSchema>;
export type PlatformUserDetailResponse = z.infer<typeof platformUserDetailResponseSchema>;
