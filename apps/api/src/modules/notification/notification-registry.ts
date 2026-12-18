/**
 * Prompt 4 — canonical notification policy registry (code-level authority).
 *
 * Single source of truth for, per notification event type:
 *  - whether the type is MANDATORY (never user-suppressible),
 *  - which channels are allowed for the type at all.
 *
 * Layer separation (absolute rule):
 *   domain event -> notification (in-app row) -> preference plan -> delivery intent -> attempt
 * This registry is consulted only when building the PREFERENCE PLAN and when
 * orchestration decides which external channels to consider. It never
 * delivers anything itself.
 *
 * Delivery failures are NEVER inferred here: a suppressed channel simply is
 * not in the plan (absence of intent), and an unreachable destination is a
 * delivery-attempt concern, not a policy concern.
 *
 * Registry values are engineering decisions owned by this file. Nothing in
 * here is a business threshold imported from Prompt 1 — attendance alert
 * thresholds live in attendance_risk_policies and are never recomputed,
 * re-interpreted, or re-stated here.
 */

export type Channel = "in_app" | "email" | "sms" | "push";

export interface NotificationPolicy {
  /** Notification event type (matches notifications.event_type). */
  readonly type: NotificationType;
  /** Human-readable label (diagnostics only, never translated content). */
  readonly label: string;
  /**
   * Mandatory types bypass user preference suppression for external
   * channels (still bounded by allowedChannels and destination
   * availability). Attendance alerts are operationally mandatory.
   */
  readonly mandatory: boolean;
  /**
   * Channels this type may ever be planned on.
   * in_app is always materialized by the committed notification row itself
   * and is listed for completeness; push is excluded while no canonical
   * push-token destination model exists (no invented destinations).
   */
  readonly allowedChannels: readonly Channel[];
}

/**
 * Mandatory types — engineering decision, not a Prompt-1 attendance
 * threshold. These match the attendance alert event types produced by the
 * Prompt-3 alert -> Prompt-4 notification bridge.
 */
export const MANDATORY_NOTIFICATION_TYPES = [
  "attendance risk alert",
  "attendance threshold alert",
] as const;

/**
 * Canonical event types. Declared as an explicit union BEFORE the registry
 * (a `keyof typeof registry` alias would be circular while the registry is
 * annotated `Record<NotificationType, ...>`).
 */
export type NotificationType =
  | "schedule_changed"
  | "attendance risk alert"
  | "attendance threshold alert"
  | "announcement_published"
  | "assignment_published"
  | "grade_released"
  | "assessment_published"
  | "support_case_created"
  | "support_case_reply"
  | "support_case_status_changed";

const BASE_CHANNELS: readonly Channel[] = ["in_app", "email", "sms"];

export const NOTIFICATION_REGISTRY: Record<NotificationType, NotificationPolicy> = {
  schedule_changed: {
    type: "schedule_changed",
    label: "Schedule changed",
    mandatory: false,
    allowedChannels: BASE_CHANNELS,
  },
  "attendance risk alert": {
    type: "attendance risk alert",
    label: "Attendance risk alert",
    mandatory: true,
    allowedChannels: BASE_CHANNELS,
  },
  "attendance threshold alert": {
    type: "attendance threshold alert",
    label: "Attendance threshold alert",
    mandatory: true,
    allowedChannels: BASE_CHANNELS,
  },
  announcement_published: {
    type: "announcement_published",
    label: "Announcement published",
    mandatory: false,
    allowedChannels: BASE_CHANNELS,
  },
  assignment_published: {
    type: "assignment_published",
    label: "Assignment published",
    mandatory: false,
    allowedChannels: BASE_CHANNELS,
  },
  grade_released: {
    type: "grade_released",
    label: "Grade released",
    mandatory: false,
    allowedChannels: BASE_CHANNELS,
  },
  assessment_published: {
    type: "assessment_published",
    label: "Assessment published",
    mandatory: false,
    allowedChannels: BASE_CHANNELS,
  },
  // Support V2 (Phase 8, Prompt 7) - all OPTIONAL: no source backs mandatory
  // support communication, so user preferences can suppress external channels
  // exactly like announcements. The Support module never bypasses this policy.
  support_case_created: {
    type: "support_case_created",
    label: "Support case created",
    mandatory: false,
    allowedChannels: BASE_CHANNELS,
  },
  support_case_reply: {
    type: "support_case_reply",
    label: "Support case reply",
    mandatory: false,
    allowedChannels: BASE_CHANNELS,
  },
  support_case_status_changed: {
    type: "support_case_status_changed",
    label: "Support case status changed",
    mandatory: false,
    allowedChannels: BASE_CHANNELS,
  },
};

export type NotificationTypeFromRegistry = keyof typeof NOTIFICATION_REGISTRY;

/**
 * Returns the policy for an event type, or null when the type is unknown
 * (V1-only types such as content_published have no external policy and
 * therefore never plan external channels — a safe default, not a failure).
 */
export function getNotificationPolicy(type: string): NotificationPolicy | null {
  return NOTIFICATION_REGISTRY[type as NotificationType] ?? null;
}

export function getAllNotificationPolicies(): NotificationPolicy[] {
  return Object.values(NOTIFICATION_REGISTRY);
}

export function isNotificationMandatory(type: string): boolean {
  return getNotificationPolicy(type)?.mandatory === true;
}

export function getAllowedChannels(type: string): readonly Channel[] {
  return getNotificationPolicy(type)?.allowedChannels ?? [];
}
