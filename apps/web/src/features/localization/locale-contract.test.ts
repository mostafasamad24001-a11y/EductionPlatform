import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { render } from "@testing-library/react";
import i18n from "./i18n";
import { LocalizationProvider } from "./localization-provider";
import { formatCivilDate, formatCivilTime, formatDate, formatDateTime, formatFileSize, formatNumber, formatPercentage, formatRelativeTime } from "./formatters";
import { getLocaleDirection, isSupportedLocale, resolveSupportedLocale, SUPPORTED_LOCALES } from "./locale-domain";
import { getCurrentLocale, setLocale, syncDocumentLocale } from "./locale-runtime";

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  ).sort();
}

function flattenInterpolationVariables(
  value: unknown,
  prefix = "",
  result: Record<string, string[]> = {},
): Record<string, string[]> {
  if (typeof value === "string") {
    result[prefix] = [...value.matchAll(/{{\s*([^{}]+?)\s*}}/g)]
      .map((match) =>
        (match[1] ?? "")
          .replace(/^\s*-\s*/, "")
          .split(",")[0]
          ?.trim() ?? "",
      )
      .filter(Boolean)
      .sort();
    return result;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return result;
  }
  for (const [key, child] of Object.entries(value)) {
    flattenInterpolationVariables(
      child,
      prefix ? `${prefix}.${key}` : key,
      result,
    );
  }
  return result;
}

function interpolationMismatches(
  english: Record<string, string[]>,
  arabic: Record<string, string[]>,
): string[] {
  return [...new Set([...Object.keys(english), ...Object.keys(arabic)])]
    .sort()
    .filter(
      (key) =>
        JSON.stringify(english[key] ?? []) !==
        JSON.stringify(arabic[key] ?? []),
    );
}

beforeEach(async () => {
  await setLocale("en");
  syncDocumentLocale("en");
});

afterEach(async () => {
  await setLocale("en");
  syncDocumentLocale("en");
  vi.restoreAllMocks();
});

describe("localization architecture contract", () => {
  it("uses the shared closed locale set and direction mapping", () => {
    expect(SUPPORTED_LOCALES).toEqual(["en", "ar"]);
    expect(getLocaleDirection("en")).toBe("ltr");
    expect(getLocaleDirection("ar")).toBe("rtl");
    expect(isSupportedLocale("en")).toBe(true);
    expect(isSupportedLocale("ar")).toBe(true);
    expect(isSupportedLocale("fr")).toBe(false);
    expect(resolveSupportedLocale("fr")).toBe("en");
  });

  it("rejects malformed, path-like, and prototype-like locale inputs without changing runtime state", async () => {
    const hostileValues: unknown[] = [
      "",
      " ",
      "EN",
      "en-US",
      "fr",
      "../ar",
      "../../etc/passwd",
      "ar/../../",
      "%2e%2e",
      "<script>alert(1)</script>",
      "'\"",
      "\u0000",
      "__proto__",
      "constructor",
      null,
      undefined,
      [],
      ["ar"],
      {},
    ];

    for (const value of hostileValues) {
      expect(isSupportedLocale(value)).toBe(false);
      expect(resolveSupportedLocale(value)).toBe("en");
      await expect(setLocale(value as never)).rejects.toMatchObject({
        name: "RangeError",
        message: expect.stringMatching(/^Unsupported application locale:/),
      });
    }

    expect(getCurrentLocale()).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(Object.keys(i18n.options.resources ?? {}).sort()).toEqual([
      "ar",
      "en",
    ]);
  });

  it("ships matching resource files and keys for every loaded namespace", () => {
    expect(i18n.options.fallbackLng).toContain("en");
    expect(i18n.options.supportedLngs).toEqual(
      expect.arrayContaining(["en", "ar"]),
    );
    expect(i18n.options.supportedLngs).not.toContain("fr");
    const namespaces = i18n.options.ns as string[];
    expect(namespaces).toHaveLength(21);
    for (const namespace of namespaces) {
      const english = i18n.getResourceBundle("en", namespace);
      const arabic = i18n.getResourceBundle("ar", namespace);
      expect(english, `missing en/${namespace}`).toBeDefined();
      expect(arabic, `missing ar/${namespace}`).toBeDefined();
      expect(flattenKeys(arabic), `resource parity for ${namespace}`).toEqual(
        flattenKeys(english),
      );
    }
  });

  it("requires exact interpolation-variable parity and detects malformed fixtures", () => {
    const malformedEnglish = flattenInterpolationVariables({
      greeting: "Hello {{name}}",
      count: "{{formattedCount}} items",
    });
    const malformedArabic = flattenInterpolationVariables({
      greeting: "مرحبًا",
      count: "{{formattedCount}} عناصر {{unexpected}}",
    });
    expect(
      interpolationMismatches(malformedEnglish, malformedArabic),
    ).toEqual(["count", "greeting"]);

    const namespaces = i18n.options.ns as string[];
    for (const namespace of namespaces) {
      const english = flattenInterpolationVariables(
        i18n.getResourceBundle("en", namespace),
      );
      const arabic = flattenInterpolationVariables(
        i18n.getResourceBundle("ar", namespace),
      );
      expect(
        interpolationMismatches(english, arabic),
        `interpolation parity for ${namespace}`,
      ).toEqual([]);
    }
  });

  it("validates and applies locale changes through one serialized runtime path", async () => {
    await setLocale("en");
    await Promise.all([setLocale("ar"), setLocale("en")]);
    expect(getCurrentLocale()).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");

    await setLocale("ar");
    expect(getCurrentLocale()).toBe("ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");

    await expect(setLocale("fr" as never)).rejects.toMatchObject({
      name: "RangeError",
      message: "Unsupported application locale: fr",
    });
    expect(getCurrentLocale()).toBe("ar");
  });

  it("keeps the final choice after ten rapid locale requests", async () => {
    const requests = [
      "ar",
      "en",
      "ar",
      "en",
      "ar",
      "en",
      "ar",
      "en",
      "ar",
      "en",
    ] as const;

    await Promise.all(requests.map((locale) => setLocale(locale)));

    expect(getCurrentLocale()).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("delegates count plural rules to the shared i18next instance", async () => {
    const key = "__localeContractCount";
    const englishForms = {
      [`${key}_one`]: "{{count}} item",
      [`${key}_other`]: "{{count}} items",
    };
    const arabicForms = {
      [`${key}_zero`]: "{{count}} zero items",
      [`${key}_one`]: "{{count}} item",
      [`${key}_two`]: "{{count}} items",
      [`${key}_few`]: "{{count}} few items",
      [`${key}_many`]: "{{count}} many items",
      [`${key}_other`]: "{{count}} items",
    };
    i18n.addResourceBundle("en", "__locale-contract", englishForms, true, true);
    i18n.addResourceBundle("ar", "__locale-contract", arabicForms, true, true);

    try {
      await setLocale("en");
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 1 })).toBe(
        "1 item",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 2 })).toBe(
        "2 items",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 0 })).toBe(
        "0 items",
      );
      expect(
        i18n.t(key as never, { ns: "__locale-contract", count: 1_000_000 }),
      ).toBe("1000000 items");
      await setLocale("ar");
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 0 })).toBe(
        "0 zero items",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 1 })).toBe(
        "1 item",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 2 })).toBe(
        "2 items",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 3 })).toBe(
        "3 few items",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 10 })).toBe(
        "10 few items",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 11 })).toBe(
        "11 many items",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 99 })).toBe(
        "99 many items",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 100 })).toBe(
        "100 items",
      );
      expect(i18n.t(key as never, { ns: "__locale-contract", count: 101 })).toBe(
        "101 items",
      );
    } finally {
      i18n.removeResourceBundle("en", "__locale-contract");
      i18n.removeResourceBundle("ar", "__locale-contract");
      await setLocale("en");
    }
  });

  it("keeps localized singular and dual copy semantically exact", async () => {
    await setLocale("en");
    expect(
      i18n.t("management.attempts" as never, {
        ns: "assessments",
        count: 1,
        formattedCount: "1",
      }),
    ).toBe("One attempt");
    expect(
      i18n.t("submission.remaining" as never, {
        ns: "assignments",
        count: 2,
        formattedCount: "2",
      }),
    ).toBe("2 characters remaining");
    expect(
      i18n.t("roster.bulkEdit" as never, {
        ns: "grades",
        count: 1,
        formattedCount: "1",
      }),
    ).toBe("Bulk-edit one learner");

    await setLocale("ar");
    expect(
      i18n.t("management.attempts" as never, {
        ns: "assessments",
        count: 1,
        formattedCount: "١",
      }),
    ).toBe("محاولة واحدة");
    expect(
      i18n.t("submission.remaining" as never, {
        ns: "assignments",
        count: 2,
        formattedCount: "٢",
      }),
    ).toBe("متبقٍ حرفان");
    expect(
      i18n.t("roster.bulkEdit" as never, {
        ns: "grades",
        count: 2,
        formattedCount: "٢",
      }),
    ).toBe("تعديل درجات متعلمين اثنين");
  });

  it("reports missing resource keys in development and test while retaining English/key fallback", () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const key = "__localeContractMissingKey";
    expect(i18n.t(key as never, { ns: "common" })).toBe(key);
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining(`Missing translation "${key}"`),
    );
  });

  it("renders HTML-like interpolation values as text and safe accessible names", async () => {
    const namespace = "__locale-contract-injection";
    const malicious =
      '<script>alert(1)</script><img src=x onerror="alert(1)"><b>name</b> " &amp; __proto__ ' +
      "العربية English user@example.test https://example.test/id.pdf " +
      "123e4567-e89b-12d3-a456-426614174000 (draft) " +
      "\u202E\u202D\u202B\u202A\u202C\u2069\u2066\u2067\u2068";
    i18n.addResourceBundle(
      "en",
      namespace,
      { value: "User content: {{value}}" },
      true,
      true,
    );

    try {
      await setLocale("en");
      const translated = i18n.t("value" as never, {
        ns: namespace,
        value: malicious,
      });
      const { container } = render(
        createElement(
          LocalizationProvider,
          null,
          createElement("span", null,
            createElement("bdi", {
              "data-testid": "interpolated",
              "aria-label": translated,
              dir: "auto",
            }, translated),
            createElement("span", { "data-testid": "trailing" }, " | safe suffix"),
          ),
        ),
      );
      const node = container.querySelector(
        'bdi[data-testid="interpolated"]',
      ) as HTMLElement | null;
      const trailing = container.querySelector(
        '[data-testid="trailing"]',
      ) as HTMLElement | null;

      expect(node?.textContent).toBe(`User content: ${malicious}`);
      expect(node?.getAttribute("aria-label")).toBe(
        `User content: ${malicious}`,
      );
      expect(node).toHaveAttribute("dir", "auto");
      expect(trailing?.textContent).toBe(" | safe suffix");
      expect(node?.querySelector("script, img, b")).toBeNull();
    } finally {
      i18n.removeResourceBundle("en", namespace);
    }
  });

  it("sets document attributes from the canonical direction helper", () => {
    syncDocumentLocale("en");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    syncDocumentLocale("ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("formats values for the selected locale without changing percentage semantics", () => {
    expect(formatNumber(1234.5, "en", { maximumFractionDigits: 1 })).toBe(
      "1,234.5",
    );
    expect(
      formatNumber(1_234_567_890.125, "en", { maximumFractionDigits: 3 }),
    ).toBe("1,234,567,890.125");
    expect(formatPercentage(82.5, "en")).toBe("82.5%");
    expect(formatPercentage(-1.25, "en")).toBe("-1.25%");
    expect(formatPercentage(0, "en")).toBe("0%");
    expect(formatPercentage(82.5, "ar")).toBe(
      `${new Intl.NumberFormat("ar", { maximumFractionDigits: 2 }).format(82.5)}%`,
    );
    expect(formatPercentage(null, "ar")).toBe("—");
    expect(formatDate(new Date("2026-01-02T00:00:00.000Z"), "en", {
      timeZone: "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })).toBe("01/02/2026");
    expect(formatDateTime(0, "en", { timeZone: "UTC", hour: "numeric" })).toContain(
      "12",
    );
    expect(formatRelativeTime(-1, "day", "en")).toBe("yesterday");
    expect(formatCivilDate("2026-10-25", "en")).toBe("Oct 25, 2026");
    expect(formatCivilDate("2026-10-25", "ar")).not.toBe("2026-10-25");
    expect(formatCivilDate("2024-02-29", "en")).toBe("Feb 29, 2024");
    expect(formatCivilDate("2023-02-29", "en")).toBe("2023-02-29");
    expect(formatCivilDate("not-a-date", "ar")).toBe("not-a-date");
    expect(formatCivilTime("14:05", "en")).toMatch(/2:05/);
    expect(formatCivilTime("14:05", "ar")).not.toBe("14:05");
    expect(formatCivilTime("23:59:59", "en")).toMatch(/11:59/);
    expect(formatCivilTime("25:00", "ar")).toBe("25:00");
    expect(
      formatDateTime(
        new Date("2026-03-08T06:59:00.000Z"),
        "en",
        {
          timeZone: "America/New_York",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        },
      ),
    ).toContain("01:59");
    expect(
      formatDateTime(
        new Date("2026-03-08T07:01:00.000Z"),
        "en",
        {
          timeZone: "America/New_York",
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        },
      ),
    ).toContain("03:01");
    expect(formatFileSize(1_024, "en")).toBeTruthy();
    expect(formatFileSize(null, "en")).toBe("—");
  });
});
