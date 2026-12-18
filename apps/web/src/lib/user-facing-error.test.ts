import { beforeEach, describe, expect, it } from "vitest";
import i18n from "@/features/localization/i18n";
import { ApiClientError } from "@/lib/api-client";
import { userFacingErrorMessage } from "./user-facing-error";

describe("userFacingErrorMessage", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("maps supported HTTP statuses to safe localized copy", () => {
    const cases = [
      { status: 401, expected: i18n.t("common:formErrors.sessionExpired") },
      { status: 403, expected: i18n.t("common:formErrors.forbidden") },
      { status: 404, expected: i18n.t("common:formErrors.notFound") },
      { status: 409, expected: i18n.t("common:formErrors.conflict") },
      { status: 422, expected: i18n.t("common:formErrors.invalid") },
      { status: 429, expected: i18n.t("common:formErrors.rateLimit") },
      { status: 503, expected: i18n.t("common:formErrors.server") },
    ];
    const raw = "database password and stack trace";

    for (const { status, expected } of cases) {
      const error = new ApiClientError(status, {
        code: "INTERNAL_ERROR",
        message: raw,
      });
      expect(userFacingErrorMessage(error)).toBe(expected);
      expect(userFacingErrorMessage(error)).not.toContain(raw);
    }
  });

  it("localizes network failures and unexpected errors", async () => {
    const network = new TypeError("Failed to fetch");
    expect(userFacingErrorMessage(network)).toBe(
      i18n.t("common:formErrors.network"),
    );
    expect(userFacingErrorMessage(new Error("internal stack detail"))).toBe(
      i18n.t("common:formErrors.unexpected"),
    );

    await i18n.changeLanguage("ar");
    const forbidden = new ApiClientError(403, {
      code: "FORBIDDEN",
      message: "raw service detail",
    });
    expect(userFacingErrorMessage(forbidden)).toBe(
      i18n.t("common:formErrors.forbidden"),
    );
    expect(userFacingErrorMessage(forbidden)).not.toContain(
      "raw service detail",
    );
  });

  it("uses only the server-provided bounded retry delay for rate-limit guidance", () => {
    const rateLimited = new ApiClientError(
      429,
      { code: "AUTH_RATE_LIMITED", message: "private provider message" },
      12,
    );
    const message = userFacingErrorMessage(rateLimited);

    expect(message).toBe(
      i18n.t("common:formErrors.rateLimitForSeconds", { seconds: 12 }),
    );
    expect(message).not.toContain("private provider message");
  });
});
