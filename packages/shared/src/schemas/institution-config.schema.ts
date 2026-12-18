import { z } from "zod";

/**
 * Institution configuration — shared wire contract.
 *
 * The API validates request bodies by parsing these schemas directly, and the
 * web form schema ends in `.pipe(updateInstitutionConfigRequestSchema)`, so
 * client and server validation cannot drift.
 *
 * Domain rules encoded here (the only place they are allowed to live):
 * - timezone is an IANA identifier ("Area/City", plus "UTC") — "GMT+3",
 *   "EST" and similar non-canonical names are rejected;
 * - default locale and every supported locale come from the platform locale
 *   set (en, ar); `defaultLocale` must be one of `supportedLocales` (checked
 *   across the two tables in the domain service);
 * - direction is DERIVED from the default locale and is never stored;
 * - week start is 0–6 where 0 = Sunday … 6 = Saturday (matches Date#getDay);
 * - colours are #RRGGBB tokens only — no CSS, no HTML, no JS;
 * - feature flags are a closed enum — never free text.
 */

export const institutionLocaleSchema = z.enum(["en", "ar"]);
export const institutionDirectionSchema = z.enum(["ltr", "rtl"]);
export const institutionFeatureFlagSchema = z.enum([
  "announcements",
  "reports",
  "content",
]);

/** Week start day: 0 = Sunday … 6 = Saturday. */
export const weekStartDaySchema = z
  .number({ error: "Week start day must be a number" })
  .int("Week start day must be a whole number")
  .min(0, "Week start day must be between 0 and 6")
  .max(6, "Week start day must be between 0 and 6");

/** #RRGGBB colour token. */
export const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-f]{6}$/, "Colour must be a #RRGGBB value");

/** Raster logo MIME types — SVG is deliberately never accepted. */
export const institutionLogoContentTypeSchema = z.enum([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
export type InstitutionLogoContentType = z.infer<
  typeof institutionLogoContentTypeSchema
>;

export const INSTITUTION_LOGO_MAX_BYTES = 2 * 1024 * 1024; // 2 MiB, enforced server-side

/** Current logo descriptor in the configuration aggregate. */
export const institutionLogoAssetSchema = z.object({
  contentType: institutionLogoContentTypeSchema,
  byteSize: z.number().int().min(1),
  /** Short-lived, ephemeral signed read capability. Never persisted. */
  signedUrl: z.string(),
  expiresAt: z.string().datetime(),
});
export type InstitutionLogoAsset = z.infer<typeof institutionLogoAssetSchema>;

// --- Institution logo mutations --------------------------------------------

export const reserveInstitutionLogoUploadRequestSchema = z
  .object({
    expectedVersion: z
      .number({ error: "expectedVersion is required" })
      .int("expectedVersion must be a whole number")
      .min(1, "expectedVersion must be at least 1"),
    contentType: institutionLogoContentTypeSchema,
    byteSize: z
      .number({ error: "byteSize is required" })
      .int()
      .min(1, "Logo must not be empty")
      .max(
        INSTITUTION_LOGO_MAX_BYTES,
        `Logo must be at most ${INSTITUTION_LOGO_MAX_BYTES} bytes`,
      ),
  })
  .strict();

export const reserveInstitutionLogoUploadResponseSchema = z.object({
  /**
   * Provider-neutral durable reference — persisted on confirm, never part of
   * the reservation contract. Clients only get an upload capability here.
   */
  objectKey: z.string(),
  uploadUrl: z.string(),
  uploadExpiresAt: z.string().datetime(),
  requiredHeaders: z.record(z.string(), z.string()),
});

export const confirmInstitutionLogoUploadRequestSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    objectKey: z.string().min(1),
  })
  .strict();

export const removeInstitutionLogoRequestSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
  })
  .strict();

/** True for raster image MIME accepted by the branding service. */
export function isInstitutionLogoContentType(
  value: string,
): value is InstitutionLogoContentType {
  return institutionLogoContentTypeSchema.safeParse(value).success;
}

export type ReserveInstitutionLogoUploadRequest = z.infer<
  typeof reserveInstitutionLogoUploadRequestSchema
>;
export type ReserveInstitutionLogoUploadResponse = z.infer<
  typeof reserveInstitutionLogoUploadResponseSchema
>;
export type ConfirmInstitutionLogoUploadRequest = z.infer<
  typeof confirmInstitutionLogoUploadRequestSchema
>;
export type RemoveInstitutionLogoRequest = z.infer<
  typeof removeInstitutionLogoRequestSchema
>;

let cachedTimeZones: readonly string[] | null | undefined;

/**
 * Canonical IANA zone ids reported by the runtime, or `null` when the runtime
 * has no `Intl.supportedValuesOf`. Cached: the list is static per process.
 */
function supportedTimeZones(): readonly string[] | null {
  if (cachedTimeZones !== undefined) return cachedTimeZones;
  const supportedValuesOf = (
    Intl as unknown as {
      supportedValuesOf?: (key: string) => string[];
    }
  ).supportedValuesOf;
  cachedTimeZones =
    typeof supportedValuesOf === "function"
      ? Object.freeze(supportedValuesOf.call(Intl, "timeZone"))
      : null;
  return cachedTimeZones;
}

/** True when `value` is an IANA timezone identifier accepted by this platform. */
export function isIanaTimeZone(value: string): boolean {
  if (value === "UTC") return true;
  const supported = supportedTimeZones();
  if (supported) return supported.includes(value);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1, "Timezone is required")
  .max(64, "Timezone is too long")
  .refine(isIanaTimeZone, {
    message: "Timezone must be an IANA identifier such as Asia/Baghdad",
  });

/** https:// contact URL (http is deliberately not accepted). */
export const httpsUrlSchema = z
  .string()
  .trim()
  .max(300, "URL is too long")
  .regex(/^https:\/\/[^ ]+$/, "Website must be an https:// URL");

export const supportEmailSchema = z
  .string()
  .trim()
  .max(254, "Email is too long")
  .email("Enter a valid email address");

/** Direction is derived from the default locale — never persisted. */
export function directionForLocale(
  locale: z.infer<typeof institutionLocaleSchema>,
): z.infer<typeof institutionDirectionSchema> {
  return locale === "ar" ? "rtl" : "ltr";
}

// --- Response ---------------------------------------------------------------

export const institutionConfigResponseSchema = z.object({
  institutionId: z.string().guid(),
  version: z.number().int().min(1),

  general: z.object({
    summary: z.string().max(500).nullable(),
  }),

  academic: z.object({
    defaultAcademicYearId: z.string().guid().nullable(),
  }),

  localization: z.object({
    timezone: z.string(),
    defaultLocale: institutionLocaleSchema,
    supportedLocales: z.array(institutionLocaleSchema).min(1),
    direction: institutionDirectionSchema,
    weekStartDay: weekStartDaySchema,
  }),

  branding: z.object({
    primaryColor: hexColorSchema.nullable(),
    secondaryColor: hexColorSchema.nullable(),
    logo: institutionLogoAssetSchema.nullable(),
  }),

  features: z.object({
    enabled: z.array(institutionFeatureFlagSchema).min(1),
  }),

  communication: z.object({
    supportEmail: z.string().nullable(),
    supportUrl: z.string().nullable(),
  }),

  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

// --- Request ----------------------------------------------------------------

/** No duplicates: `["en","en"]` is not a supported-locale set. */
function hasDuplicates(values: string[]): boolean {
  return new Set(values).size !== values.length;
}

/**
 * Every settings field a client may patch. The form schema (web) and the
 * canonical request schema (API) both build on these exact fields so client
 * and server validation cannot drift.
 */
const institutionConfigPatchFields = {
  summary: z
    .string()
    .trim()
    .max(500, "Summary is too long")
    .nullable()
    .optional(),

  defaultAcademicYearId: z.string().guid().nullable().optional(),

  timezone: timezoneSchema.optional(),
  defaultLocale: institutionLocaleSchema.optional(),
  supportedLocales: z
    .array(institutionLocaleSchema)
    .min(1)
    .refine((values) => !hasDuplicates(values), {
      message: "Duplicate locale entries",
    })
    .optional(),
  weekStartDay: weekStartDaySchema.optional(),

  primaryColor: hexColorSchema.nullable().optional(),
  secondaryColor: hexColorSchema.nullable().optional(),

  enabledFeatures: z
    .array(institutionFeatureFlagSchema)
    .min(1)
    .refine((values) => !hasDuplicates(values), {
      message: "Duplicate feature entries",
    })
    .optional(),

  supportEmail: supportEmailSchema.nullable().optional(),
  supportUrl: httpsUrlSchema.nullable().optional(),
};

/**
 * Patch fields without the concurrency token — used by the web form schema,
 * which appends `expectedVersion` from the loaded aggregate at submit time.
 */
export const institutionConfigPatchFieldsSchema = z
  .object(institutionConfigPatchFields)
  .strict();

/**
 * Partial update: only the provided keys change. `expectedVersion` is the
 * single concurrency mechanism — a stale value yields 409
 * CONFIG_VERSION_CONFLICT and no write.
 */
export const updateInstitutionConfigRequestSchema = z
  .object({
    expectedVersion: z
      .number({ error: "expectedVersion is required" })
      .int("expectedVersion must be a whole number")
      .min(1, "expectedVersion must be at least 1"),
    ...institutionConfigPatchFields,
  })
  .strict()
  .refine(
    (value) =>
      Object.keys(value).some((key) => key !== "expectedVersion"),
    { message: "At least one setting must be provided" },
  );

/**
 * Cross-field rule that cannot be checked by the request schema alone: a patch
 * may send only `defaultLocale` or only `supportedLocales`. The domain service
 * parses the MERGED candidate through this schema, so a violation travels the
 * canonical Zod -> 400 VALIDATION_ERROR path instead of inventing a code.
 */
export const institutionConfigConsistencySchema = z
  .object({
    defaultLocale: institutionLocaleSchema,
    supportedLocales: z.array(institutionLocaleSchema).min(1),
  })
  .refine((value) => value.supportedLocales.includes(value.defaultLocale), {
    message: "Default locale must be one of the supported locales",
    path: ["defaultLocale"],
  });

// --- Effective settings ------------------------------------------------------
//
// The member-safe projection of the same aggregate. Every authenticated
// principal of a tenant needs these values (dates, language, week window and
// the support contact are rendered for students and teachers too), so this is
// the one institution-config read that does NOT demand `institutions.manage`.
// It is deliberately a closed, flat allow-list: no version, no summary, no
// branding, no feature flags, no timestamps — nothing a member must not see.

/** Canonical defaults — the single source for "not configured yet". */
export const DEFAULT_INSTITUTION_TIMEZONE = "UTC";
export const DEFAULT_INSTITUTION_LOCALE: InstitutionLocale = "en";
export const DEFAULT_INSTITUTION_SUPPORTED_LOCALES: readonly InstitutionLocale[] = [
  "en",
  "ar",
];
/** 1 = Monday, matching `weekStartDaySchema` and `Date#getDay`. */
export const DEFAULT_INSTITUTION_WEEK_START_DAY = 1;

/**
 * The values every client renders with until the tenant's effective settings
 * resolve (or when they cannot be read). Deliberately identical to the
 * database column defaults so a "not loaded" UI and a freshly provisioned
 * tenant agree.
 */
export const institutionEffectiveSettingsDefaults = Object.freeze({
  timezone: DEFAULT_INSTITUTION_TIMEZONE,
  defaultLocale: DEFAULT_INSTITUTION_LOCALE,
  supportedLocales: [...DEFAULT_INSTITUTION_SUPPORTED_LOCALES],
  weekStartDay: DEFAULT_INSTITUTION_WEEK_START_DAY,
});

export const institutionEffectiveSettingsResponseSchema = z.object({
  institutionId: z.string().guid(),

  /** IANA zone that defines the institution's civil "today". */
  timezone: z.string(),

  defaultLocale: institutionLocaleSchema,
  /** Non-empty, duplicate-free, subset of the platform locale set. */
  supportedLocales: z.array(institutionLocaleSchema).min(1),

  /** 0 = Sunday … 6 = Saturday. */
  weekStartDay: weekStartDaySchema,

  /** Tenant-wide default for new academic forms; null when unset. */
  defaultAcademicYearId: z.string().guid().nullable(),

  supportEmail: z.string().nullable(),
  supportUrl: z.string().nullable(),
});

export type InstitutionEffectiveSettings = z.infer<
  typeof institutionEffectiveSettingsResponseSchema
>;

/**
 * Runtime locale precedence for a member of ONE institution.
 *
 * 1. the member's own preference, but ONLY when this tenant supports it —
 *    the stored preference is never overwritten here, so switching tenants
 *    restores it untouched;
 * 2. otherwise the institution's `defaultLocale`;
 * 3. otherwise the platform fallback.
 *
 * `institutions.default_language` therefore never overrides a preference the
 * tenant actually supports, which keeps PLATFORM-LOCALIZATION-PLAN §7
 * (mirror -> `application_users.preferred_language` -> "en") intact while
 * still making the persisted tenant locale authoritative where it should be.
 */
export function resolveInstitutionLocale(
  preferred: string | null | undefined,
  supported: readonly InstitutionLocale[],
  defaultLocale: InstitutionLocale,
): InstitutionLocale {
  const isSupported = (value: string | null | undefined): value is InstitutionLocale =>
    supported.includes(value as InstitutionLocale);

  if (isSupported(preferred)) return preferred;
  if (isSupported(defaultLocale)) return defaultLocale;
  return supported[0] ?? DEFAULT_INSTITUTION_LOCALE;
}

export type InstitutionLocale = z.infer<typeof institutionLocaleSchema>;
export type InstitutionDirection = z.infer<typeof institutionDirectionSchema>;
export type InstitutionFeatureFlag = z.infer<typeof institutionFeatureFlagSchema>;
export type InstitutionConfigResponse = z.infer<
  typeof institutionConfigResponseSchema
>;
export type UpdateInstitutionConfigRequest = z.infer<
  typeof updateInstitutionConfigRequestSchema
>;
