import type { QueryKey } from "@tanstack/react-query";

/**
 * Canonical query key factory for admin invitation lists
 * (PHASE 2 PROMPT 8).
 *
 * Canonical key structure:
 * ["invitations", institutionId]
 *
 * Tenant dimension is mandatory — invitation lists (emails, tokens status)
 * must never be shared across institutions. The root enables broad
 * invalidation of every tenant's list after a write; the list key itself is
 * what create/reissue/revoke mutations target.
 */
export const invitationKeys = {
  all: ["invitations"] as const,
  list: (institutionId: string | null): QueryKey => [
    "invitations",
    institutionId,
  ],
};
