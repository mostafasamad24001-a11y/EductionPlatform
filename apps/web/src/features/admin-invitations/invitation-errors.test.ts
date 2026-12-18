import { describe, it, expect } from "vitest";
import { getInvitationErrorInfo } from "./invitation-errors";

describe("getInvitationErrorInfo", () => {
  const expectedTitles: Record<string, string> = {
    PERMISSION_DENIED: "invitations.errors.permission.title",
    MEMBERSHIP_ALREADY_EXISTS: "invitations.errors.memberExists.title",
    SELF_PROVISIONING_DENIED: "invitations.errors.selfProvision.title",
    SYSTEM_ROLE_ASSIGNMENT_FORBIDDEN: "invitations.errors.roleDenied.title",
    INVITATION_INVALID: "invitations.errors.invalid.title",
    INVITATION_ALREADY_CONSUMED: "invitations.errors.used.title",
    INVITATION_REVOKED: "invitations.errors.revoked.title",
    INVITATION_EXPIRED: "invitations.errors.expired.title",
    VALIDATION_ERROR: "invitations.errors.validation.title",
  };

  it.each(Object.entries(expectedTitles))(
    "maps %s to a localized copy key",
    (code, expected) => {
      expect(getInvitationErrorInfo(code).titleKey).toBe(expected);
    },
  );

  it.each([undefined, "UNKNOWN_CODE"])(
    "uses a localized fallback key for unknown code %s",
    (code) => {
      expect(getInvitationErrorInfo(code).titleKey).toBe(
        "invitations.errors.default.title",
      );
    },
  );
});
