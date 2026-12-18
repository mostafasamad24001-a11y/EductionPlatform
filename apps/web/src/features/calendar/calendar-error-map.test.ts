import { beforeEach, describe, expect, it } from "vitest";
import i18n from "@/features/localization/i18n";
import { ApiClientError } from "@/lib/api-client";
import {
  CalendarWriteUnavailableError,
  mapCalendarError,
} from "./calendar-error-map";

describe("mapCalendarError", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("maps known calendar codes to localized copy without exposing API messages", async () => {
    await i18n.changeLanguage("ar");
    const error = new ApiClientError(404, {
      code: "CALENDAR_EVENT_CROSS_TENANT",
      message: "private tenant detail",
    });

    expect(mapCalendarError(error)).toBe(
      i18n.t("common:calendarErrors.crossTenantNotFound"),
    );
    expect(mapCalendarError(error)).not.toContain("private tenant detail");
  });

  it("maps rate limits and local write gates through safe common messages", () => {
    const limited = new ApiClientError(429, {
      code: "RATE_LIMITED",
      message: "internal limiter detail",
    });
    expect(mapCalendarError(limited)).toBe(
      i18n.t("common:formErrors.rateLimit"),
    );
    expect(mapCalendarError(new CalendarWriteUnavailableError())).toBe(
      i18n.t("common:calendarErrors.writeUnavailable"),
    );
  });
});
