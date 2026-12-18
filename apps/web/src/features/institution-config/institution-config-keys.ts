import type { QueryKey } from "@tanstack/react-query";

/**
 * Institution configuration query key factory.
 *
 * Canonical key structure:
 * ["institution-config", institutionId]                     — the admin aggregate
 * ["institution-config", institutionId, "effective"]        — the member-safe view
 *
 * Rules:
 * - EVERY institution-scoped key includes institutionId (tenant dimension).
 * - Mutations invalidate ONLY the current tenant's key — never a global root,
 *   never another tenant.
 * - `current` is a strict prefix of `effective`, so an exact invalidation of
 *   the aggregate never disturbs the member-safe cache and vice versa.
 */
export const institutionConfigKeys = {
  all: ["institution-config"] as const,

  /** The single configuration aggregate for one institution. */
  current: (institutionId: string): QueryKey => [
    "institution-config",
    institutionId,
  ],

  /**
   * The member-safe effective settings (timezone, locale, week start,
   * support contact) for one institution — readable by every member.
   */
  effective: (institutionId: string): QueryKey => [
    "institution-config",
    institutionId,
    "effective",
  ],
};
