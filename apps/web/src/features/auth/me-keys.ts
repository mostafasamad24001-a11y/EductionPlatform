import type { QueryKey } from "@tanstack/react-query";

/**
 * Canonical query key family for the authenticated user's own bootstrap data
 * (PHASE 2 PROMPT 8).
 *
 * Canonical key structure:
 * ["me"]                       — the /me identity query itself, doubling as
 *                                the invalidation root for the whole family
 * ["me", "institutions"]       — memberships list
 *
 * Because `self` sits at the root, `invalidateQueries({ queryKey: meKeys.all })`
 * prefix-matches every key in the family (self included). Use this factory
 * everywhere instead of hand-written ["me"] literals — the shapes are pinned
 * byte-identical to the historical keys so existing cache consumers and tests
 * keep working.
 */
export const meKeys: {
  all: QueryKey;
  self: QueryKey;
  institutions: QueryKey;
} = {
  all: ["me"],
  self: ["me"],
  institutions: ["me", "institutions"],
};
