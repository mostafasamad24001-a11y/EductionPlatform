import { describe, it, expect, vi, beforeEach } from "vitest";
import { InstitutionConfigNotFoundError } from "../../lib/errors/app-errors.js";
import { institutionConfigRepository } from "./institution-config.repository.js";
import { institutionConfigService } from "./institution-config.service.js";

/**
 * Effective settings (Phase 3, Prompt 8) — the member-safe read.
 *
 * Two properties matter and are asserted here rather than at the HTTP layer:
 * the projection is exactly the allow-list (nothing from the aggregate leaks)
 * and an unconfigured tenant degrades to the canonical shared defaults instead
 * of failing a read that every member performs.
 */

vi.mock("./institution-config.repository.js", () => ({
  institutionConfigRepository: {
    findEffectiveSettings: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: vi.fn(() => ({})),
}));

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const YEAR_ID = "11111111-2222-3333-4444-555555555555";

const configuredRow = {
  institution_id: INSTITUTION_ID,
  timezone: "Asia/Baghdad",
  default_language: "ar",
  supported_locales: ["en", "ar"],
  week_start_day: 5,
  default_academic_year_id: YEAR_ID,
  support_email: "help@school.test",
  support_url: "https://help.school.test",
};

const findEffectiveSettings = vi.mocked(
  institutionConfigRepository.findEffectiveSettings,
);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("institutionConfigService.getEffectiveSettings", () => {
  it("returns exactly the member-safe allow-list for a configured tenant", async () => {
    findEffectiveSettings.mockResolvedValue(configuredRow);

    const settings = await institutionConfigService.getEffectiveSettings(
      INSTITUTION_ID,
    );

    expect(settings).toEqual({
      institutionId: INSTITUTION_ID,
      timezone: "Asia/Baghdad",
      defaultLocale: "ar",
      supportedLocales: ["en", "ar"],
      weekStartDay: 5,
      defaultAcademicYearId: YEAR_ID,
      supportEmail: "help@school.test",
      supportUrl: "https://help.school.test",
    });
    expect(Object.keys(settings).sort()).toEqual(
      [
        "defaultAcademicYearId",
        "defaultLocale",
        "institutionId",
        "supportEmail",
        "supportUrl",
        "supportedLocales",
        "timezone",
        "weekStartDay",
      ].sort(),
    );
  });

  it("falls back to the canonical defaults when the config row is absent", async () => {
    findEffectiveSettings.mockResolvedValue({
      institution_id: INSTITUTION_ID,
      timezone: "Asia/Baghdad",
      default_language: "en",
      supported_locales: null,
      week_start_day: null,
      default_academic_year_id: null,
      support_email: null,
      support_url: null,
    });

    const settings = await institutionConfigService.getEffectiveSettings(
      INSTITUTION_ID,
    );

    expect(settings).toEqual({
      institutionId: INSTITUTION_ID,
      timezone: "Asia/Baghdad",
      defaultLocale: "en",
      supportedLocales: ["en", "ar"],
      weekStartDay: 1,
      defaultAcademicYearId: null,
      supportEmail: null,
      supportUrl: null,
    });
  });

  it("never publishes a locale outside the platform locale set", async () => {
    findEffectiveSettings.mockResolvedValue({
      ...configuredRow,
      default_language: "fr",
      supported_locales: ["fr", "en", "en", "xx"],
      week_start_day: 42,
      timezone: "GMT+3",
    });

    const settings = await institutionConfigService.getEffectiveSettings(
      INSTITUTION_ID,
    );

    expect(settings.supportedLocales).toEqual(["en"]);
    expect(settings.defaultLocale).toBe("en");
    expect(settings.weekStartDay).toBe(1);
    expect(settings.timezone).toBe("UTC");
  });

  it("realigns a default locale that its own tenant does not support", async () => {
    findEffectiveSettings.mockResolvedValue({
      ...configuredRow,
      default_language: "ar",
      supported_locales: ["en"],
    });

    const settings = await institutionConfigService.getEffectiveSettings(
      INSTITUTION_ID,
    );

    expect(settings.defaultLocale).toBe("en");
  });

  it("fails closed when the tenant itself cannot be read", async () => {
    findEffectiveSettings.mockResolvedValue(null);

    await expect(
      institutionConfigService.getEffectiveSettings(INSTITUTION_ID),
    ).rejects.toBeInstanceOf(InstitutionConfigNotFoundError);
    expect(findEffectiveSettings).toHaveBeenCalledTimes(1);
  });
});
