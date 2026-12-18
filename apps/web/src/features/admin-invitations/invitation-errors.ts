/**
 * Invitation admin error mapping.
 *
 * Maps backend stable error codes to user-facing messages.
 * No raw backend payloads are exposed to the UI.
 */
import type authResources from "../localization/resources/en/auth.json";

export type InvitationErrorCode =
  | "PERMISSION_DENIED"
  | "MEMBERSHIP_ALREADY_EXISTS"
  | "SELF_PROVISIONING_DENIED"
  | "SYSTEM_ROLE_ASSIGNMENT_FORBIDDEN"
  | "INVITATION_INVALID"
  | "INVITATION_ALREADY_CONSUMED"
  | "INVITATION_REVOKED"
  | "INVITATION_EXPIRED"
  | "VALIDATION_ERROR";

interface InvitationErrorInfo {
  readonly titleKey: keyof typeof authResources;
  readonly messageKey: keyof typeof authResources;
}

const ERROR_MAP: Record<InvitationErrorCode, InvitationErrorInfo> = {
  PERMISSION_DENIED: {
    titleKey: "invitations.errors.permission.title",
    messageKey: "invitations.errors.permission.message",
  },
  MEMBERSHIP_ALREADY_EXISTS: {
    titleKey: "invitations.errors.memberExists.title",
    messageKey: "invitations.errors.memberExists.message",
  },
  SELF_PROVISIONING_DENIED: {
    titleKey: "invitations.errors.selfProvision.title",
    messageKey: "invitations.errors.selfProvision.message",
  },
  SYSTEM_ROLE_ASSIGNMENT_FORBIDDEN: {
    titleKey: "invitations.errors.roleDenied.title",
    messageKey: "invitations.errors.roleDenied.message",
  },
  INVITATION_INVALID: {
    titleKey: "invitations.errors.invalid.title",
    messageKey: "invitations.errors.invalid.message",
  },
  INVITATION_ALREADY_CONSUMED: {
    titleKey: "invitations.errors.used.title",
    messageKey: "invitations.errors.used.message",
  },
  INVITATION_REVOKED: {
    titleKey: "invitations.errors.revoked.title",
    messageKey: "invitations.errors.revoked.message",
  },
  INVITATION_EXPIRED: {
    titleKey: "invitations.errors.expired.title",
    messageKey: "invitations.errors.expired.message",
  },
  VALIDATION_ERROR: {
    titleKey: "invitations.errors.validation.title",
    messageKey: "invitations.errors.validation.message",
  },
};

const DEFAULT_ERROR: InvitationErrorInfo = {
  titleKey: "invitations.errors.default.title",
  messageKey: "invitations.errors.default.message",
};

/**
 * Map a backend error code to user-facing invitation error info.
 * Returns a safe, default message for unknown codes.
 */
export function getInvitationErrorInfo(
  code: string | undefined,
): InvitationErrorInfo {
  if (!code) return DEFAULT_ERROR;
  return ERROR_MAP[code as InvitationErrorCode] ?? DEFAULT_ERROR;
}
