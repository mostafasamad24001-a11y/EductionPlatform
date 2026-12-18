import { describe, expect, it } from "vitest";
import {
  EmailProviderConfigurationError,
  resolveEmailProviderConfig,
} from "./email-provider-config.js";

const resendEnv = {
  NODE_ENV: "development",
  NOTIFICATION_PROVIDER_MODE: "disabled",
  EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: "test-key-never-use-for-network",
  EMAIL_FROM_ADDRESS: "notifications@example.com",
};

describe("application email provider configuration", () => {
  it("defaults to disabled without changing local/test behavior", () => {
    expect(resolveEmailProviderConfig({}, "development")).toEqual({
      provider: "disabled",
    });
    expect(resolveEmailProviderConfig({}, "production")).toEqual({
      provider: "disabled",
    });
  });

  it("accepts a complete Resend configuration only when fake mode is disabled", () => {
    expect(resolveEmailProviderConfig(resendEnv, "development")).toEqual({
      provider: "resend",
      apiKey: resendEnv.RESEND_API_KEY,
      fromAddress: resendEnv.EMAIL_FROM_ADDRESS,
      timeoutMs: 10_000,
    });
  });

  it("fails closed on an unsupported provider name without echoing it", () => {
    expect(() =>
      resolveEmailProviderConfig({ EMAIL_PROVIDER: "unsupported-mailer" }),
    ).toThrow(EmailProviderConfigurationError);
    try {
      resolveEmailProviderConfig({ EMAIL_PROVIDER: "unsupported-mailer" });
    } catch (error) {
      expect((error as Error).message).toContain("EMAIL_PROVIDER");
      expect((error as Error).message).not.toContain("unsupported-mailer");
    }
  });

  it("rejects an incomplete Resend configuration and names only the missing key", () => {
    expect(() =>
      resolveEmailProviderConfig(
        { ...resendEnv, RESEND_API_KEY: "" },
        "development",
      ),
    ).toThrow("RESEND_API_KEY");
  });

  it("rejects a malformed sender and timeout without echoing their values", () => {
    for (const env of [
      { ...resendEnv, EMAIL_FROM_ADDRESS: "not-an-address" },
      { ...resendEnv, EMAIL_PROVIDER_TIMEOUT_MS: "not-a-number" },
      { ...resendEnv, EMAIL_PROVIDER_TIMEOUT_MS: "30000" },
      { ...resendEnv, EMAIL_PROVIDER_TIMEOUT_MS: "250" },
    ]) {
      expect(() => resolveEmailProviderConfig(env, "development")).toThrow(
        EmailProviderConfigurationError,
      );
    }
  });

  it("rejects real provider configuration in tests", () => {
    expect(() => resolveEmailProviderConfig(resendEnv, "test")).toThrow(
      "test mode",
    );
    expect(() =>
      resolveEmailProviderConfig(
        { ...resendEnv, NODE_ENV: "production", VITEST: "true" },
        "production",
      ),
    ).toThrow("test mode");
  });

  it("rejects Resend when the deterministic fake provider is selected", () => {
    expect(() =>
      resolveEmailProviderConfig(
        { ...resendEnv, NOTIFICATION_PROVIDER_MODE: "fake" },
        "development",
      ),
    ).toThrow("NOTIFICATION_PROVIDER_MODE");
  });
});
