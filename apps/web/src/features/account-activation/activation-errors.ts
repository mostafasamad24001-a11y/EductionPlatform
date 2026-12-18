/**
 * Activation error mapping.
 *
 * Maps backend stable error codes to user-facing messages.
 * No raw backend payloads are exposed to the UI.
 */
import type authResources from "../localization/resources/en/auth.json";

export type ActivationErrorCode =
  | "INVITATION_INVALID"
  | "INVITATION_EXPIRED"
  | "INVITATION_ALREADY_CONSUMED"
  | "INVITATION_REVOKED"
  | "INVITATION_EMAIL_MISMATCH"
  | "ACCOUNT_ALREADY_LINKED"
  | "ACCOUNT_LINK_CONFLICT"
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_DEACTIVATED"
  | "MEMBERSHIP_NOT_INVITED";

interface ActivationErrorInfo {
  readonly titleKey: keyof typeof authResources;
  readonly messageKey: keyof typeof authResources;
}

const ERROR_MAP: Record<ActivationErrorCode, ActivationErrorInfo> = {
  INVITATION_INVALID: {
    titleKey: "activation.errors.invitationInvalid.title",
    messageKey: "activation.errors.invitationInvalid.message",
  },
  INVITATION_EXPIRED: {
    titleKey: "activation.errors.invitationExpired.title",
    messageKey: "activation.errors.invitationExpired.message",
  },
  INVITATION_ALREADY_CONSUMED: {
    titleKey: "activation.errors.invitationUsed.title",
    messageKey: "activation.errors.invitationUsed.message",
  },
  INVITATION_REVOKED: {
    titleKey: "activation.errors.invitationRevoked.title",
    messageKey: "activation.errors.invitationRevoked.message",
  },
  INVITATION_EMAIL_MISMATCH: {
    titleKey: "activation.errors.emailMismatch.title",
    messageKey: "activation.errors.emailMismatch.message",
  },
  ACCOUNT_ALREADY_LINKED: {
    titleKey: "activation.errors.accountLinked.title",
    messageKey: "activation.errors.accountLinked.message",
  },
  ACCOUNT_LINK_CONFLICT: {
    titleKey: "activation.errors.accountConflict.title",
    messageKey: "activation.errors.accountConflict.message",
  },
  ACCOUNT_SUSPENDED: {
    titleKey: "activation.errors.accountSuspended.title",
    messageKey: "activation.errors.accountSuspended.message",
  },
  ACCOUNT_DEACTIVATED: {
    titleKey: "activation.errors.accountDeactivated.title",
    messageKey: "activation.errors.accountDeactivated.message",
  },
  MEMBERSHIP_NOT_INVITED: {
    titleKey: "activation.errors.invitationInvalidMembership.title",
    messageKey: "activation.errors.invitationInvalidMembership.message",
  },
};

const DEFAULT_ERROR: ActivationErrorInfo = {
  titleKey: "activation.errors.default.title",
  messageKey: "activation.errors.default.message",
};

/**
 * Map a backend error code to user-facing activation error info.
 * Returns a safe, default message for unknown codes.
 */
export function getActivationErrorInfo(
  code: string | undefined,
): ActivationErrorInfo {
  if (!code) return DEFAULT_ERROR;
  return ERROR_MAP[code as ActivationErrorCode] ?? DEFAULT_ERROR;
}
