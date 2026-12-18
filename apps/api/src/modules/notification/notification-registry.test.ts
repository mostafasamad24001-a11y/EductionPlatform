import { describe, expect, it } from "vitest";
import {
  MANDATORY_NOTIFICATION_TYPES,
  NOTIFICATION_REGISTRY,
  getAllNotificationPolicies,
  getAllowedChannels,
  getNotificationPolicy,
  isNotificationMandatory,
  type NotificationType,
} from "./notification-registry.js";
import {
  createNotificationPreferencesService,
  notificationPreferencesService,
} from "./preferences.service.js";

describe("notification-registry", () => {
  it("registers the canonical event types", () => {
    expect(Object.keys(NOTIFICATION_REGISTRY).sort()).toEqual(
      [
        "announcement_published",
        "assessment_published",
        "assignment_published",
        "attendance risk alert",
        "attendance threshold alert",
        "grade_released",
        "schedule_changed",
        "support_case_created",
        "support_case_reply",
        "support_case_status_changed",
      ].sort(),
    );
    expect(getAllNotificationPolicies()).toHaveLength(10);
  });

  it("marks exactly the attendance alert types as mandatory", () => {
    expect([...MANDATORY_NOTIFICATION_TYPES].sort()).toEqual(
      ["attendance risk alert", "attendance threshold alert"].sort(),
    );
    for (const type of Object.keys(NOTIFICATION_REGISTRY) as NotificationType[]) {
      const expected = (MANDATORY_NOTIFICATION_TYPES as readonly string[]).includes(type);
      expect(isNotificationMandatory(type)).toBe(expected);
      expect(NOTIFICATION_REGISTRY[type].mandatory).toBe(expected);
    }
  });

  it("allows in_app/email/sms and never invents a push channel", () => {
    for (const type of Object.keys(NOTIFICATION_REGISTRY) as NotificationType[]) {
      const channels = getAllowedChannels(type);
      expect(channels).toContain("in_app");
      expect(channels).toContain("email");
      expect(channels).toContain("sms");
      expect(channels).not.toContain("push");
    }
  });

  it("returns null policy for unknown types (V1-only types stay in-app)", () => {
    expect(getNotificationPolicy("content_published")).toBeNull();
    expect(getAllowedChannels("content_published")).toEqual([]);
    expect(isNotificationMandatory("content_published")).toBe(false);
  });
});

describe("preferences.service", () => {
  it("defaults optional channels to enabled", () => {
    const result = notificationPreferencesService.resolve(
      "assignment_published",
      "membership-1",
    );
    expect(result.channels.email).toBe(true);
    expect(result.channels.sms).toBe(true);
    expect(result.channels.in_app).toBe(true);
    expect(result.channels.push).toBe(false);
    expect(result.mandatory).toBe(false);
  });

  it("applies a per-recipient opt-out for optional types", () => {
    const service = createNotificationPreferencesService({
      getOverrides: () => ({ "membership-1": { email: false } }),
    });
    expect(
      service.resolve("assignment_published", "membership-1").channels.email,
    ).toBe(false);
    // other recipients unaffected
    expect(
      service.resolve("assignment_published", "membership-2").channels.email,
    ).toBe(true);
    expect(
      service.isSuppressed("assignment_published", "membership-1", "email"),
    ).toBe(true);
    expect(
      service.isSuppressed("assignment_published", "membership-2", "email"),
    ).toBe(false);
  });

  it("mandatory attendance alerts bypass opt-outs (still not delivery)", () => {
    const service = createNotificationPreferencesService({
      getOverrides: () => ({ "membership-1": { email: false, sms: false } }),
    });
    const result = service.resolve("attendance risk alert", "membership-1");
    expect(result.mandatory).toBe(true);
    expect(result.channels.email).toBe(true);
    expect(result.channels.sms).toBe(true);
    expect(
      service.isSuppressed("attendance risk alert", "membership-1", "email"),
    ).toBe(false);
  });

  it("never suppresses in_app and never enables push", () => {
    const service = createNotificationPreferencesService({
      getOverrides: () => ({ "membership-1": { in_app: false, push: true } }),
    });
    expect(
      service.isSuppressed("assignment_published", "membership-1", "in_app"),
    ).toBe(false);
    expect(
      service.resolve("assignment_published", "membership-1").channels.push,
    ).toBe(false);
  });

  it("treats types outside the registry as policy-suppressed, not failed", () => {
    expect(
      notificationPreferencesService.isSuppressed(
        "content_published",
        "membership-1",
        "email",
      ),
    ).toBe(true);
  });
});
