/**
 * Platform Admin V1 — shared contracts (Phase 1).
 *
 * Frozen by PLATFORM-ADMIN-PLAN.md §15. Request/params/query schemas define
 * the exact accepted input (`.strict()` rejects unknown keys such as email,
 * role, tenant id, membership id, or status-in-body). Response schemas define
 * the exact serialized DTO shapes for the five operational routes (§13).
 *
 * No routes, services, repositories, seed scripts, or migrations exist yet —
 * this module is contract-only until Phase 3 wires it to Fastify.
 */

import { z } from "zod";
import { institutionStatusSchema } from "./me-institutions.schema.js";
import { accountStatusSchema } from "./invitations.schema.js";
import { timezoneSchema } from "./institution-config.schema.js";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

const pagination = {
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
};

// ---------------------------------------------------------------------------
// Enums / primitives
// ---------------------------------------------------------------------------

/**
 * Platform administrator lifecycle status.
 * Mirrors the platform_administrators.status CHECK constraint.
 */
export const platformAdministratorStatusSchema = z.enum(["active", "revoked"]);

/**
 * Single source: `me-institutions.schema.ts`. Re-exported so this module is
 * self-contained for Platform Admin consumers — not a duplicate declaration.
 */
export { institutionStatusSchema };

/**
 * Institution default language. Mirrors the `institutions.default_language`
 * drizzle column enum.
 */
export const institutionDefaultLanguageSchema = z.enum(["en", "ar"]);

// ---------------------------------------------------------------------------
// Params
// ---------------------------------------------------------------------------

export const revokePlatformAdministratorParamsSchema = z.object({
  platformAdministratorId: uuid,
}).strict();

export const platformInstitutionIdParamsSchema = z.object({
  institutionId: uuid,
}).strict();

// ---------------------------------------------------------------------------
// Request schemas
// ---------------------------------------------------------------------------

/**
 * POST /api/v1/platform/administrators — grant or regrant.
 * No email, role, tenant id, membership id, status, or metadata fields.
 */
export const grantPlatformAdministratorRequestSchema = z.object({
  applicationUserId: uuid,
}).strict();

/**
 * Institution slug: lowercase alphanumeric with single hyphens, mirroring
 * the database CHECK constraint. Length bounds match common slug conventions.
 */
export const institutionSlugSchema = z
  .string()
  .trim()
  .min(3, "Slug must be at least 3 characters")
  .max(63, "Slug must be at most 63 characters")
  .regex(
    /^[a-z0-9]+(-[a-z0-9]+)*$/,
    "Slug must contain only lowercase letters, numbers, and single hyphens",
  );

/**
 * POST /api/v1/platform/institutions — create a new institution.
 * status is deliberately absent — every created institution starts active.
 */
export const createInstitutionRequestSchema = z
  .object({
    name: z
      .string({
        error: (issue) =>
          issue.input === undefined ? "Name is required" : undefined,
      })
      .trim()
      .min(3, "Name must be at least 3 characters")
      .max(255, "Name must be at most 255 characters"),
    slug: institutionSlugSchema,
    defaultLanguage: institutionDefaultLanguageSchema.default("en"),
    timezone: timezoneSchema.default("UTC"),
  })
  .strict();

/**
 * POST /api/v1/platform/institutions/:institutionId/suspend|reactivate|archive.
 * A reason is required for auditability; stored only in audit metadata.
 * Allows newline, carriage return and tab; rejects all other control chars.
 * (Character-code scan rather than a regex: control characters in a pattern
 * trip the no-control-regex lint rule.)
 */
function hasInvalidControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue; // tab, LF, CR
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export const institutionLifecycleRequestSchema = z
  .object({
    reason: z
      .string({
        error: (issue) =>
          issue.input === undefined ? "Reason is required" : undefined,
      })
      .trim()
      .min(1, "Reason is required")
      .max(500, "Reason must be at most 500 characters")
      .refine(
        (value) => !hasInvalidControlCharacter(value),
        { message: "Reason contains invalid control characters" },
      ),
  })
  .strict();

// ---------------------------------------------------------------------------
// Query schemas
// ---------------------------------------------------------------------------

/**
 * GET /api/v1/platform/administrators — `status` omitted means no filter.
 */
export const listPlatformAdministratorsQuerySchema = z.object({
  ...pagination,
  status: platformAdministratorStatusSchema.optional(),
}).strict();

/**
 * Institution list sort columns (Phase 3 — Prompt 4). `createdAt` + `desc`
 * matches the plan §19 default ordering (`created_at DESC, id DESC`).
 */
export const institutionSortBySchema = z.enum([
  "name",
  "slug",
  "status",
  "createdAt",
  "updatedAt",
]);

export const institutionSortDirectionSchema = z.enum(["asc", "desc"]);

/**
 * GET /api/v1/platform/institutions — `status` omitted means no filter.
 *
 * `search` is an optional case-insensitive substring matched against name and
 * slug (trimmed, at most 100 characters; empty resolves to no filter).
 * `sortBy`/`sortDirection` choose the ordering with `id` as the deterministic
 * tiebreaker. Unknown keys are rejected (strict) — Phase 3, Prompt 4.
 */
export const listPlatformInstitutionsQuerySchema = z
  .object({
    ...pagination,
    status: institutionStatusSchema.optional(),
    search: z.string().trim().max(100, "Search must be at most 100 characters").optional(),
    sortBy: institutionSortBySchema.default("createdAt"),
    sortDirection: institutionSortDirectionSchema.default("desc"),
  })
  .strict();

// ---------------------------------------------------------------------------
// Response schemas
// ---------------------------------------------------------------------------

export const platformAdministratorItemSchema = z.object({
  id: uuid,
  applicationUserId: uuid,
  status: platformAdministratorStatusSchema,
  grantedAt: instant,
  revokedAt: instant.nullable(),
  createdAt: instant,
  updatedAt: instant,
  user: z.object({
    email: z.string().email(),
    displayName: z.string().nullable(),
    status: accountStatusSchema,
  }).strict(),
}).strict();

export const listPlatformAdministratorsResponseSchema = z.object({
  items: z.array(platformAdministratorItemSchema),
  total: z.number().int().min(0),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
}).strict();

export const grantPlatformAdministratorResponseSchema = z.object({
  administrator: platformAdministratorItemSchema,
  created: z.boolean(),
}).strict();

export const revokePlatformAdministratorResponseSchema = z.object({
  administrator: platformAdministratorItemSchema,
}).strict();

export const platformInstitutionItemSchema = z.object({
  id: uuid,
  name: z.string(),
  slug: z.string(),
  status: institutionStatusSchema,
  defaultLanguage: institutionDefaultLanguageSchema,
  timezone: z.string(),
  createdAt: instant,
  updatedAt: instant,
  /**
   * True when the institution's configuration row already exists
   * (`institution_configs`, LEFT JOINed by the read side). The config row is
   * bootstrapped lazily by the tenant aggregate, so a freshly created
   * institution reports false (Phase 3 — Prompt 4).
   */
  configReady: z.boolean(),
}).strict();

export const listPlatformInstitutionsResponseSchema = z.object({
  items: z.array(platformInstitutionItemSchema),
  total: z.number().int().min(0),
  limit: z.number().int(),
  offset: z.number().int(),
  hasMore: z.boolean(),
}).strict();

export const platformInstitutionDetailResponseSchema = z.object({
  institution: platformInstitutionItemSchema,
}).strict();

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PlatformAdministratorStatus = z.infer<typeof platformAdministratorStatusSchema>;
export type InstitutionDefaultLanguage = z.infer<typeof institutionDefaultLanguageSchema>;
export type RevokePlatformAdministratorParams = z.infer<typeof revokePlatformAdministratorParamsSchema>;
export type PlatformInstitutionIdParams = z.infer<typeof platformInstitutionIdParamsSchema>;
export type GrantPlatformAdministratorRequest = z.infer<typeof grantPlatformAdministratorRequestSchema>;
export type ListPlatformAdministratorsQuery = z.infer<typeof listPlatformAdministratorsQuerySchema>;
export type ListPlatformInstitutionsQuery = z.infer<typeof listPlatformInstitutionsQuerySchema>;
export type PlatformAdministratorItem = z.infer<typeof platformAdministratorItemSchema>;
export type ListPlatformAdministratorsResponse = z.infer<typeof listPlatformAdministratorsResponseSchema>;
export type GrantPlatformAdministratorResponse = z.infer<typeof grantPlatformAdministratorResponseSchema>;
export type RevokePlatformAdministratorResponse = z.infer<typeof revokePlatformAdministratorResponseSchema>;
export type PlatformInstitutionItem = z.infer<typeof platformInstitutionItemSchema>;
export type ListPlatformInstitutionsResponse = z.infer<typeof listPlatformInstitutionsResponseSchema>;
export type PlatformInstitutionDetailResponse = z.infer<typeof platformInstitutionDetailResponseSchema>;
export type CreateInstitutionRequest = z.infer<typeof createInstitutionRequestSchema>;
export type InstitutionLifecycleRequest = z.infer<typeof institutionLifecycleRequestSchema>;
export type InstitutionSortBy = z.infer<typeof institutionSortBySchema>;
export type InstitutionSortDirection = z.infer<typeof institutionSortDirectionSchema>;
