import { z } from "zod";

// ---------------------------------------------------------------------------
// Scheduled Session Discovery — offering + teacher selection for timetable
// management. These endpoints are manage-only (timetable.manage) and are
// intentionally independent of any academics.read/manage permission.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Offering discovery query
// ---------------------------------------------------------------------------

export const offeringDiscoveryQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type OfferingDiscoveryQuery = z.infer<typeof offeringDiscoveryQuerySchema>;

// ---------------------------------------------------------------------------
// Offering discovery item / response
// ---------------------------------------------------------------------------

export const offeringDiscoverySubjectSchema = z.object({
  id: z.string().guid(),
  code: z.string().nullable(),
  name: z.string(),
});

export const offeringDiscoveryItemSchema = z.object({
  subjectOfferingId: z.string().guid(),
  subject: offeringDiscoverySubjectSchema,
  cohort: z.object({ id: z.string().guid(), name: z.string() }),
  term: z.object({ id: z.string().guid(), name: z.string() }),
  academicYear: z.object({ id: z.string().guid(), name: z.string() }),
});

export const offeringDiscoveryResponseSchema = z.object({
  offerings: z.array(offeringDiscoveryItemSchema),
  limit: z.number(),
  offset: z.number(),
  hasMore: z.boolean(),
});

export type OfferingDiscoveryItem = z.infer<typeof offeringDiscoveryItemSchema>;
export type OfferingDiscoveryResponse = z.infer<typeof offeringDiscoveryResponseSchema>;

// ---------------------------------------------------------------------------
// Teacher exact eligibility query
//
// The exact branch accepts ONLY membershipIds. It is STRICT so that any
// co-present q/limit/offset (or any other unknown key) fails validation —
// a malformed exact request can never silently fall back to browse mode.
//
// Raw single occurrence may arrive as a scalar string; repeated keys arrive
// as an array. The preprocess normalizes both into the array form before
// validating UUID + count (1..10 RAW entries).
// ---------------------------------------------------------------------------

export const teacherEligibilityQuerySchema = z
  .object({
    membershipIds: z.preprocess(
      (value) => {
        if (typeof value === "string") return [value];
        if (Array.isArray(value)) return value;
        return value;
      },
      z.array(z.string().guid()).min(1).max(10),
    ),
  })
  .strict();

export type TeacherEligibilityQuery = z.infer<typeof teacherEligibilityQuerySchema>;

// ---------------------------------------------------------------------------
// Teacher browse query
//
// Strict so membershipIds is forbidden here (§17). Defaults (limit/offset)
// are isolated from the exact branch via the union below.
// ---------------------------------------------------------------------------

export const teacherBrowseQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

export type TeacherBrowseQuery = z.infer<typeof teacherBrowseQuerySchema>;

// ---------------------------------------------------------------------------
// Teacher discovery query union
//
// Disjoint allowed-key sets per branch: {membershipIds} vs {q, limit, offset}.
// Any mixed request (e.g. membershipIds + limit) fails BOTH branches and
// therefore the union → 400, never a browse fallback.
// ---------------------------------------------------------------------------

export const teacherDiscoveryQuerySchema = z.union([
  teacherEligibilityQuerySchema,
  teacherBrowseQuerySchema,
]);

export type TeacherDiscoveryQuery = z.infer<typeof teacherDiscoveryQuerySchema>;

// ---------------------------------------------------------------------------
// Teacher discovery item / responses
//
// Privacy: membershipId/displayName/avatarUrl only. No email/phone/userId/
// roles/permissions/status.
// ---------------------------------------------------------------------------

export const teacherDiscoveryItemSchema = z.object({
  membershipId: z.string().guid(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});

export const teacherBrowseResponseSchema = z.object({
  teachers: z.array(teacherDiscoveryItemSchema),
  limit: z.number(),
  offset: z.number(),
  hasMore: z.boolean(),
});

export const teacherEligibilityResponseSchema = z.object({
  teachers: z.array(teacherDiscoveryItemSchema),
});

export type TeacherDiscoveryItem = z.infer<typeof teacherDiscoveryItemSchema>;
export type TeacherBrowseResponse = z.infer<typeof teacherBrowseResponseSchema>;
export type TeacherEligibilityResponse = z.infer<typeof teacherEligibilityResponseSchema>;
