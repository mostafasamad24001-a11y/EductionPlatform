import { describe, it, expect } from "vitest";
import { getRecoveryErrorInfo, type RecoveryErrorCode } from "./recovery-errors";

describe("getRecoveryErrorInfo", () => {
  const expectedKeys: Record<
    RecoveryErrorCode,
    { titleKey: string; messageKey: string }
  > = {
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

  it.each(Object.entries(expectedKeys))(
    "maps %s to localized copy keys",
    (code, expected) => {
      expect(getRecoveryErrorInfo(code)).toEqual(expected);
    },
  );

  it.each([undefined, "UNKNOWN_CODE"])(
    "uses localized fallback keys for unknown code %s",
    (code) => {
      expect(getRecoveryErrorInfo(code)).toEqual({
        titleKey: "recovery.errors.default.title",
        messageKey: "recovery.errors.default.message",
      });
    },
  );

  it("covers every recovery error code", () => {
    const codes = Object.keys(expectedKeys) as RecoveryErrorCode[];
    expect(codes).toHaveLength(10);
    for (const code of codes) {
      const result = getRecoveryErrorInfo(code);
      expect(result.titleKey).toBeTruthy();
      expect(result.messageKey).toBeTruthy();
    }
  });
});
