/**
 * Password recovery error mapping.
 *
 * Maps Supabase Auth recovery errors to user-facing messages.
 * No raw provider payloads are exposed to the UI.
 *
 * All error categories are frontend-local. No backend AppError additions.
 */
import type authResources from "../localization/resources/en/auth.json";

export type RecoveryErrorCode =
  | "RECOVERY_EMAIL_INVALID"
  | "RECOVERY_REQUEST_FAILED"
  | "RECOVERY_LINK_INVALID"
  | "RECOVERY_CONTEXT_MISSING"
  | "RECOVERY_SESSION_STALE"
  | "PASSWORD_REQUIRED"
  | "PASSWORD_CONFIRMATION_MISMATCH"
  | "PASSWORD_TOO_WEAK"
  | "PASSWORD_UPDATE_FAILED"
  | "RECOVERY_SIGNOUT_INCOMPLETE";

interface RecoveryErrorInfo {
  readonly titleKey: keyof typeof authResources;
  readonly messageKey: keyof typeof authResources;
}

const ERROR_MAP: Record<RecoveryErrorCode, RecoveryErrorInfo> = {
  RECOVERY_EMAIL_INVALID: {
    titleKey: "recovery.errors.emailInvalid.title",
    messageKey: "recovery.errors.emailInvalid.message",
  },
  RECOVERY_REQUEST_FAILED: {
    titleKey: "recovery.errors.requestFailed.title",
    messageKey: "recovery.errors.requestFailed.message",
  },
  RECOVERY_LINK_INVALID: {
    titleKey: "recovery.errors.linkInvalid.title",
    messageKey: "recovery.errors.linkInvalid.message",
  },
  RECOVERY_CONTEXT_MISSING: {
    titleKey: "recovery.errors.contextMissing.title",
    messageKey: "recovery.errors.contextMissing.message",
  },
  RECOVERY_SESSION_STALE: {
    titleKey: "recovery.errors.sessionStale.title",
    messageKey: "recovery.errors.sessionStale.message",
  },
  PASSWORD_REQUIRED: {
    titleKey: "recovery.errors.passwordRequired.title",
    messageKey: "recovery.errors.passwordRequired.message",
  },
  PASSWORD_CONFIRMATION_MISMATCH: {
    titleKey: "recovery.errors.passwordMismatch.title",
    messageKey: "recovery.errors.passwordMismatch.message",
  },
  PASSWORD_TOO_WEAK: {
    titleKey: "recovery.errors.passwordWeak.title",
    messageKey: "recovery.errors.passwordWeak.message",
  },
  PASSWORD_UPDATE_FAILED: {
    titleKey: "recovery.errors.updateFailed.title",
    messageKey: "recovery.errors.updateFailed.message",
  },
  RECOVERY_SIGNOUT_INCOMPLETE: {
    titleKey: "recovery.errors.signoutIncomplete.title",
    messageKey: "recovery.errors.signoutIncomplete.message",
  },
};

const DEFAULT_ERROR: RecoveryErrorInfo = {
  titleKey: "recovery.errors.default.title",
  messageKey: "recovery.errors.default.message",
};

/**
 * Map a recovery error code to user-facing error info.
 * Returns a safe, default message for unknown codes.
 */
export function getRecoveryErrorInfo(
  code: string | undefined,
): RecoveryErrorInfo {
  if (!code) return DEFAULT_ERROR;
  return ERROR_MAP[code as RecoveryErrorCode] ?? DEFAULT_ERROR;
}
