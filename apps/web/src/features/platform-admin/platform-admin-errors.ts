import type { TFunction } from "i18next";
import { ApiClientError } from "@/lib/api-client";

type PlatformAdminT = TFunction<"platform-admin">;

/**
 * Platform Admin error-code → localized message map (plan §16).
 *
 * Every code the platform routes can return has a shipped EN + AR string in
 * `resources/{en,ar}/platform-admin.json` under `errors.<CODE>`. Anything
 * else (network failure, unknown code, response validation failure) falls
 * back to `errors.generic`.
 *
 * Raw server messages, constraint names and SQL are never surfaced.
 */
export const PLATFORM_ADMIN_ERROR_CODES = [
  "PLATFORM_ADMIN_REQUIRED",
  "PLATFORM_ADMIN_REVOKED",
  "PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN",
  "PLATFORM_ADMIN_TARGET_INACTIVE",
  "PLATFORM_ADMIN_NOT_FOUND",
  "APPLICATION_USER_NOT_FOUND",
  "PLATFORM_ADMIN_ALREADY_ACTIVE",
  "PLATFORM_ADMIN_ALREADY_REVOKED",
  "PLATFORM_ADMIN_LAST_ACTIVE",
  "INSTITUTION_NOT_FOUND",
  "INSTITUTION_SLUG_CONFLICT",
  "INVALID_INSTITUTION_TRANSITION",
  "RATE_LIMITED",
  "VALIDATION_ERROR",
  "CONFLICT",
] as const;

export type PlatformAdminErrorCode = (typeof PLATFORM_ADMIN_ERROR_CODES)[number];

export function isPlatformAdminErrorCode(
  code: string | undefined,
): code is PlatformAdminErrorCode {
  return (
    typeof code === "string" &&
    (PLATFORM_ADMIN_ERROR_CODES as readonly string[]).includes(code)
  );
}

/** Translation key for an API error code — `errors.<CODE>` or generic. */
export function platformAdminErrorKey(code: string | undefined): string {
  return isPlatformAdminErrorCode(code) ? `errors.${code}` : "errors.generic";
}

/** Extract the machine error code from an API failure, if there is one. */
export function platformAdminErrorCodeOf(error: unknown): string | undefined {
  return error instanceof ApiClientError ? error.code : undefined;
}

/** Localized, safe user-facing message for any platform Admin failure. */
export function platformAdminErrorMessage(
  t: PlatformAdminT,
  error: unknown,
): string {
  const message = t(platformAdminErrorKey(platformAdminErrorCodeOf(error)), {
    defaultValue: "",
  });
  return message || t("errors.generic", { defaultValue: "" }) ||
    "Something went wrong. Please try again.";
}
