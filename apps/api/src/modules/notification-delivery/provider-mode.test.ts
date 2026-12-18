import { afterEach, describe, expect, it, vi } from "vitest";
import { getProvider } from "./notification-delivery.providers.js";
import {
  NotificationProviderConfigurationError,
  resolveNotificationProviderMode,
} from "./provider-mode.js";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("notification provider mode", () => {
  it("uses fake providers by default only outside production", () => {
    expect(resolveNotificationProviderMode({}, "development")).toBe("fake");
    expect(resolveNotificationProviderMode({}, "test")).toBe("fake");
    expect(resolveNotificationProviderMode({}, "production")).toBe("disabled");
    expect(
      resolveNotificationProviderMode({ NODE_ENV: "production" }),
    ).toBe("disabled");
  });

  it("allows explicit provider disabling in every environment", () => {
    expect(
      resolveNotificationProviderMode(
        { NOTIFICATION_PROVIDER_MODE: "disabled" },
        "development",
      ),
    ).toBe("disabled");
    expect(
      resolveNotificationProviderMode(
        { NOTIFICATION_PROVIDER_MODE: "disabled" },
        "production",
      ),
    ).toBe("disabled");
  });

  it("rejects fake provider success in production", () => {
    expect(() =>
      resolveNotificationProviderMode(
        { NOTIFICATION_PROVIDER_MODE: "fake" },
        "production",
      ),
    ).toThrow(NotificationProviderConfigurationError);
  });

  it("does not return a fake delivery adapter in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NOTIFICATION_PROVIDER_MODE", "");
    expect(getProvider("email")).toBeNull();
  });

  it("selects the configured Resend adapter only when explicitly enabled", () => {
    const env = {
      NODE_ENV: "production",
      NOTIFICATION_PROVIDER_MODE: "disabled",
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "unit-test-key",
      EMAIL_FROM_ADDRESS: "notifications@example.com",
    };
    expect(getProvider("email", env)?.name).toBe("resend");
    expect(getProvider("sms", env)).toBeNull();
  });

  it("never selects a network provider in the test process", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NOTIFICATION_PROVIDER_MODE", "disabled");
    vi.stubEnv("EMAIL_PROVIDER", "resend");
    vi.stubEnv("RESEND_API_KEY", "unit-test-key");
    vi.stubEnv("EMAIL_FROM_ADDRESS", "notifications@example.com");
    expect(() => getProvider("email")).toThrow("test mode");
  });

  it.each(["sendgrid", "true"])(
    "rejects an unsupported provider mode without echoing it",
    (mode) => {
      const env = { NOTIFICATION_PROVIDER_MODE: mode };
      expect(() => resolveNotificationProviderMode(env, "test")).toThrow(
        NotificationProviderConfigurationError,
      );
      try {
        resolveNotificationProviderMode(env, "test");
      } catch (error) {
        expect((error as Error).message).not.toContain(mode.trim());
      }
    },
  );

  it("treats a blank optional provider setting as unset", () => {
    expect(
      resolveNotificationProviderMode(
        { NOTIFICATION_PROVIDER_MODE: " " },
        "development",
      ),
    ).toBe("fake");
  });
});
