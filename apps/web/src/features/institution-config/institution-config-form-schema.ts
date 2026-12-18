import { z } from "zod";
import i18n from "@/features/localization/i18n";
import {
  institutionConfigPatchFieldsSchema,
  type InstitutionConfigResponse,
} from "@education-template/shared";

/**
 * Raw (controlled-component) form shape. Every numeric/enum is kept as the
 * HTML element's native value type (string from <select>, boolean from
 * checkbox); the transform normalizes it to the wire shape, and the result is
 * parsed by the SAME fields schema the API route parses with — the layering
 * the shared contract requires.
 */
export interface InstitutionConfigFormValues {
  summary: string;
  defaultAcademicYearId: string;
  timezone: string;
  defaultLocale: "en" | "ar";
  localeEn: boolean;
  localeAr: boolean;
  weekStartDay: "0" | "1" | "2" | "3" | "4" | "5" | "6";
  primaryColor: string;
  secondaryColor: string;
  featureAnnouncements: boolean;
  featureReports: boolean;
  featureContent: boolean;
  supportEmail: string;
  supportUrl: string;
}

/** Seed form values from the currently loaded aggregate. */
export function institutionConfigFormValues(
  config: InstitutionConfigResponse,
): InstitutionConfigFormValues {
  return {
    summary: config.general.summary ?? "",
    defaultAcademicYearId: config.academic.defaultAcademicYearId ?? "",
    timezone: config.localization.timezone,
    defaultLocale: config.localization.defaultLocale,
    localeEn: config.localization.supportedLocales.includes("en"),
    localeAr: config.localization.supportedLocales.includes("ar"),
    weekStartDay: String(
      config.localization.weekStartDay,
    ) as InstitutionConfigFormValues["weekStartDay"],
    primaryColor: config.branding.primaryColor ?? "",
    secondaryColor: config.branding.secondaryColor ?? "",
    featureAnnouncements: config.features.enabled.includes("announcements"),
    featureReports: config.features.enabled.includes("reports"),
    featureContent: config.features.enabled.includes("content"),
    supportEmail: config.communication.supportEmail ?? "",
    supportUrl: config.communication.supportUrl ?? "",
  };
}

const institutionConfigFormPayloadSchema = z
  .object({
    summary: z.string(),
    defaultAcademicYearId: z.string(),
    timezone: z.string().trim().min(1, "Timezone is required."),
    defaultLocale: z.enum(["en", "ar"]),
    localeEn: z.boolean(),
    localeAr: z.boolean(),
    weekStartDay: z.enum(["0", "1", "2", "3", "4", "5", "6"]),
    primaryColor: z.string(),
    secondaryColor: z.string(),
    featureAnnouncements: z.boolean(),
    featureReports: z.boolean(),
    featureContent: z.boolean(),
    supportEmail: z.string(),
    supportUrl: z.string(),
  })
  .superRefine((value, ctx) => {
    const locales: string[] = [];
    if (value.localeEn) locales.push("en");
    if (value.localeAr) locales.push("ar");

    if (locales.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: i18n.t("settings:validation.enabledLocaleRequired"),
        path: ["localeEn"],
      });
    } else if (!locales.includes(value.defaultLocale)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: i18n.t("settings:validation.defaultLocaleMustBeEnabled"),
        path: ["defaultLocale"],
      });
    }

    if (
      !value.featureAnnouncements &&
      !value.featureReports &&
      !value.featureContent
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: i18n.t("settings:validation.featureRequired"),
        path: ["featureContent"],
      });
    }
  })
  .transform((value) => {
    const supportedLocales: ("en" | "ar")[] = [];
    if (value.localeEn) supportedLocales.push("en");
    if (value.localeAr) supportedLocales.push("ar");

    const enabledFeatures: ("announcements" | "reports" | "content")[] = [];
    if (value.featureAnnouncements) enabledFeatures.push("announcements");
    if (value.featureReports) enabledFeatures.push("reports");
    if (value.featureContent) enabledFeatures.push("content");

    return {
      summary: value.summary.trim() === "" ? null : value.summary.trim(),
      defaultAcademicYearId:
        value.defaultAcademicYearId === "" ? null : value.defaultAcademicYearId,
      timezone: value.timezone.trim(),
      defaultLocale: value.defaultLocale,
      supportedLocales,
      weekStartDay: Number(value.weekStartDay),
      primaryColor: value.primaryColor.trim() === "" ? null : value.primaryColor.trim(),
      secondaryColor: value.secondaryColor.trim() === "" ? null : value.secondaryColor.trim(),
      enabledFeatures,
      supportEmail: value.supportEmail.trim() === "" ? null : value.supportEmail.trim(),
      supportUrl: value.supportUrl.trim() === "" ? null : value.supportUrl.trim(),
    };
  });

export const institutionConfigFormSchema =
  institutionConfigFormPayloadSchema.pipe(
    institutionConfigPatchFieldsSchema as unknown as z.ZodType<
      z.output<typeof institutionConfigPatchFieldsSchema>,
      z.output<typeof institutionConfigFormPayloadSchema>
    >,
  );

export type InstitutionConfigFormOutput = z.output<
  typeof institutionConfigFormSchema
>;
