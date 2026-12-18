import type { SupportCaseStatus, SupportCaseStatusAction } from "@education-template/shared";

/**
 * Support V2 lifecycle policy (Phase 8, Prompt 7).
 *
 * Server-authoritative: every status change is an explicit command resolved
 * through this matrix; there is no generic status PATCH. Requesters never
 * appear in any transition — only holders of `support.cases.manage` may
 * apply a status action.
 *
 * Transitions (staff-only):
 *   start:   open                  -> in_progress
 *   resolve: open | in_progress    -> resolved      (sets resolved_at)
 *   close:   resolved              -> closed        (sets closed_at)
 *   reopen:  resolved | closed     -> open          (clears both timestamps)
 *
 * Rationale for the closed-state reply block: a closed case is final; the
 * only path back to conversation is an explicit staff reopen (no silent
 * reply-driven status side effects).
 */
export interface SupportTransitionRule {
  readonly from: readonly SupportCaseStatus[];
  readonly to: SupportCaseStatus;
}

export const SUPPORT_TRANSITIONS: Readonly<
  Record<SupportCaseStatusAction, SupportTransitionRule>
> = {
  start: { from: ["open"], to: "in_progress" },
  resolve: { from: ["open", "in_progress"], to: "resolved" },
  close: { from: ["resolved"], to: "closed" },
  reopen: { from: ["resolved", "closed"], to: "open" },
};

/** Resolve an action against the current status; null when invalid. */
export function resolveTransition(
  action: SupportCaseStatusAction,
  current: SupportCaseStatus,
): SupportCaseStatus | null {
  const rule = SUPPORT_TRANSITIONS[action];
  return rule.from.includes(current) ? rule.to : null;
}

/** Public replies (requester OR staff) are allowed on every state except closed. */
export function canReplyOnStatus(status: SupportCaseStatus): boolean {
  return status !== "closed";
}

/**
 * Only requester-meaningful transitions emit a requester Notification:
 * resolved (outcome delivered) and open-via-reopen (case is live again).
 * `in_progress` and `closed` are working/bookkeeping states — no noise.
 */
export function wantsRequesterStatusNotification(to: SupportCaseStatus): boolean {
  return to === "resolved" || to === "open";
}

/**
 * Normalize a user's case-number search term to the canonical `SC-\d{6,}`
 * form (Prompt 8). Accepts `SC-000042`, `sc-42`, `42`, `000042`, etc.
 * Returns null when the term is not a plausible case number, which the caller
 * turns into an empty result (anti-enumeration: indistinguishable from a
 * miss). Pure — no tenant, no database.
 */
export function normalizeCaseNumberInput(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, "");
  const match = /^(?:SC-)?(\d{1,12})$/.exec(cleaned);
  if (!match) return null;
  const captured = match[1];
  if (captured === undefined) return null;
  const digits = captured.replace(/^0+(?=\d)/, "");
  const padded = digits.padStart(6, "0");
  if (padded.length > 12) return null;
  return `SC-${padded}`;
}
