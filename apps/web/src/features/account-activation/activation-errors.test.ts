import { describe, it, expect } from "vitest";
import { getActivationErrorInfo, type ActivationErrorCode } from "./activation-errors";

describe("getActivationErrorInfo", () => {
  const expectedKeys: Record<
    ActivationErrorCode,
    { titleKey: string; messageKey: string }
  > = {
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

  it.each(Object.entries(expectedKeys))(
    "maps %s to localized copy keys",
    (code, expected) => {
      expect(getActivationErrorInfo(code)).toEqual(expected);
    },
  );

  it.each([undefined, "SOME_RANDOM_ERROR"])(
    "uses localized fallback keys for unknown code %s",
    (code) => {
      expect(getActivationErrorInfo(code)).toEqual({
        titleKey: "activation.errors.default.title",
        messageKey: "activation.errors.default.message",
      });
    },
  );

  it("covers every activation error code", () => {
    const codes = Object.keys(expectedKeys) as ActivationErrorCode[];
    expect(codes).toHaveLength(10);
    for (const code of codes) {
      const result = getActivationErrorInfo(code);
      expect(result.titleKey).toBeTruthy();
      expect(result.messageKey).toBeTruthy();
    }
  });
});
