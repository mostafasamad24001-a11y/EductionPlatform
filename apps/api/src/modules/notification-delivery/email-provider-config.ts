import { z } from "zod";
import {
  resolveNotificationProviderMode,
  type RuntimeMode,
} from "./provider-mode.js";

export class EmailProviderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailProviderConfigurationError";
  }
}

export type EmailProviderConfig =
  | { provider: "disabled" }
  | {
      provider: "resend";
      apiKey: string;
      fromAddress: string;
      timeoutMs: number;
    };

export type ResendEmailProviderConfig = Extract<
  EmailProviderConfig,
  { provider: "resend" }
>;

const DEFAULT_TIMEOUT_MS = 10_000;
const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 20_000;
const emailAddressSchema = z.string().email();

function readPresent(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key]?.trim();
  return value ? value : undefined;
}

function resolveRuntimeMode(
  env: NodeJS.ProcessEnv,
  runtimeMode?: RuntimeMode,
): RuntimeMode {
  if (runtimeMode) return runtimeMode;
  if (env["NODE_ENV"]?.trim() === "production") return "production";
  if (env["NODE_ENV"]?.trim() === "test" || env["VITEST"] !== undefined) {
    return "test";
  }
  return "development";
}

/**
 * Server-only Resend configuration. Disabled is the safe default in every
 * environment; the selected provider never falls back to a fake adapter.
 */
export function resolveEmailProviderConfig(
  env: NodeJS.ProcessEnv = process.env,
  runtimeMode?: RuntimeMode,
): EmailProviderConfig {
  const configured = readPresent(env, "EMAIL_PROVIDER")?.toLowerCase();
  const provider = configured ?? "disabled";

  if (provider !== "disabled" && provider !== "resend") {
    throw new EmailProviderConfigurationError(
      "EMAIL_PROVIDER must be either 'disabled' or 'resend'.",
    );
  }
  if (provider === "disabled") return { provider };

  const mode = resolveRuntimeMode(env, runtimeMode);
  if (mode === "test" || env["VITEST"] !== undefined) {
    throw new EmailProviderConfigurationError(
      "EMAIL_PROVIDER must not select a network provider in test mode.",
    );
  }

  if (resolveNotificationProviderMode(env, runtimeMode) === "fake") {
    throw new EmailProviderConfigurationError(
      "EMAIL_PROVIDER=resend conflicts with NOTIFICATION_PROVIDER_MODE=fake.",
    );
  }

  const apiKey = readPresent(env, "RESEND_API_KEY");
  if (!apiKey) {
    throw new EmailProviderConfigurationError(
      "RESEND_API_KEY is required when EMAIL_PROVIDER is 'resend'.",
    );
  }
  if (/[\r\n]/.test(apiKey)) {
    throw new EmailProviderConfigurationError(
      "RESEND_API_KEY contains invalid header characters.",
    );
  }

  const fromAddress = readPresent(env, "EMAIL_FROM_ADDRESS");
  if (!fromAddress || !emailAddressSchema.safeParse(fromAddress).success) {
    throw new EmailProviderConfigurationError(
      "EMAIL_FROM_ADDRESS must be a valid email address.",
    );
  }

  const timeoutValue = readPresent(env, "EMAIL_PROVIDER_TIMEOUT_MS");
  const timeoutMs =
    timeoutValue === undefined ? DEFAULT_TIMEOUT_MS : Number(timeoutValue);
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < MIN_TIMEOUT_MS ||
    timeoutMs > MAX_TIMEOUT_MS
  ) {
    throw new EmailProviderConfigurationError(
      `EMAIL_PROVIDER_TIMEOUT_MS must be an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}.`,
    );
  }

  return { provider, apiKey, fromAddress, timeoutMs };
}
