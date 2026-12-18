import { and, eq, sql } from "drizzle-orm";
import {
  academic_years,
  institutions,
  institution_configs,
} from "@education-template/database/schema";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type {
  InstitutionFeatureFlag,
  InstitutionLocale,
} from "@education-template/shared";

/**
 * Institution configuration repository.
 *
 * Persistence only — no HTTP types, no status codes, no Fastify imports.
 * The aggregate deliberately spans two tables:
 *
 * - `institution_configs` holds every operational setting this feature owns;
 * - `institutions` already owns the two localization fields that predate this
 *   feature (`timezone`, `default_language`) and that the rest of the system
 *   reads (assignment queries, format helpers). They are composed into the
 *   same DTO instead of being duplicated, so there is exactly one source of
 *   truth for each value.
 *
 * Concurrency: `lockAggregate` takes `FOR UPDATE` on the config row, and
 * `updateConfig` re-asserts the expected version in the WHERE clause, so a
 * stale writer can never overwrite a newer one even if it raced the lock.
 */

export interface InstitutionConfigAggregate {
  institutionId: string;
  institutionName: string;
  version: number;
  summary: string | null;
  defaultAcademicYearId: string | null;
  timezone: string;
  defaultLocale: InstitutionLocale;
  supportedLocales: InstitutionLocale[];
  weekStartDay: number;
  primaryColor: string | null;
  secondaryColor: string | null;
  enabledFeatures: InstitutionFeatureFlag[];
  supportEmail: string | null;
  supportUrl: string | null;
  /** Provider-neutral durable logo reference — never a signed URL. */
  logoObjectKey: string | null;
  logoContentType: string | null;
  logoByteSize: number | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Raw shape of the member-safe effective read. `supported_locales` and the
 * other configuration columns are nullable because the config row may not
 * exist yet — the service substitutes the canonical shared defaults.
 */
export type EffectiveSettingsRow = {
  institution_id: string;
  timezone: string;
  default_language: string;
  supported_locales: string[] | null;
  week_start_day: number | null;
  default_academic_year_id: string | null;
  support_email: string | null;
  support_url: string | null;
};

type AggregateRow = {
  institution_id: string;
  institution_name: string;
  version: number;
  summary: string | null;
  default_academic_year_id: string | null;
  timezone: string;
  default_language: string;
  supported_locales: string[];
  week_start_day: number;
  primary_color: string | null;
  secondary_color: string | null;
  enabled_features: string[];
  support_email: string | null;
  support_url: string | null;
  logo_object_key: string | null;
  logo_content_type: string | null;
  logo_byte_size: number | null;
  created_at: Date;
  updated_at: Date;
};

function mapRow(row: AggregateRow): InstitutionConfigAggregate {
  return {
    institutionId: row.institution_id,
    institutionName: row.institution_name,
    version: row.version,
    summary: row.summary,
    defaultAcademicYearId: row.default_academic_year_id,
    timezone: row.timezone,
    defaultLocale: row.default_language as InstitutionLocale,
    supportedLocales: row.supported_locales as InstitutionLocale[],
    weekStartDay: row.week_start_day,
    primaryColor: row.primary_color,
    secondaryColor: row.secondary_color,
    enabledFeatures: row.enabled_features as InstitutionFeatureFlag[],
    supportEmail: row.support_email,
    supportUrl: row.support_url,
    logoObjectKey: row.logo_object_key,
    logoContentType: row.logo_content_type,
    logoByteSize: row.logo_byte_size,
    // Raw `db.execute` rows surface timestamps unparsed from the driver —
    // normalize to Date so the DTO mapping can rely on .toISOString().
    createdAt: new Date(row.created_at as unknown as Date | string),
    updatedAt: new Date(row.updated_at as unknown as Date | string),
  };
}

const AGGREGATE_SQL = sql`
  SELECT
    c.institution_id,
    i.name AS institution_name,
    c.version,
    c.summary,
    c.default_academic_year_id,
    i.timezone,
    i.default_language,
    c.supported_locales,
    c.week_start_day,
    c.primary_color,
    c.secondary_color,
    c.enabled_features,
    c.support_email,
    c.support_url,
    c.logo_object_key,
    c.logo_content_type,
    c.logo_byte_size,
    c.created_at,
    c.updated_at
  FROM institution_configs c
  JOIN institutions i ON i.id = c.institution_id
`;

export const institutionConfigRepository = {
  /**
   * Member-safe effective projection for one tenant.
   *
   * Unlike `findAggregate` this is a DENY-BY-DEFAULT read: the SELECT names
   * exactly the columns every member is allowed to see and nothing else, so a
   * future column added to `institution_configs` cannot leak through by
   * omission. It is a LEFT JOIN because `institution_configs` may not exist
   * yet for a tenant provisioned after migration 0026 — the caller applies the
   * canonical shared defaults instead of failing the read.
   */
  async findEffectiveSettings(
    db: DbExecutor,
    institutionId: string,
  ): Promise<EffectiveSettingsRow | null> {
    const rows = await db.execute<EffectiveSettingsRow>(sql`
      SELECT
        i.id AS institution_id,
        i.timezone,
        i.default_language,
        c.supported_locales,
        c.week_start_day,
        c.default_academic_year_id,
        c.support_email,
        c.support_url
      FROM institutions i
      LEFT JOIN institution_configs c ON c.institution_id = i.id
      WHERE i.id = ${institutionId}
      LIMIT 1
    `);
    return rows[0] ?? null;
  },

  /**
   * Provision the deterministic default row when it does not exist yet.
   * Safe because the tenant guard has already established that the
   * institution exists (the FK enforces it otherwise) and because the insert
   * is idempotent (`ON CONFLICT DO NOTHING`). This is what keeps a tenant
   * created AFTER migration 0026 from ever seeing a missing aggregate.
   */
  async ensureAggregateRow(
    db: DbExecutor,
    institutionId: string,
  ): Promise<void> {
    await db.execute(sql`
      INSERT INTO institution_configs (institution_id)
      VALUES (${institutionId})
      ON CONFLICT (institution_id) DO NOTHING
    `);
  },

  /** Read the aggregate without taking a lock. */
  async findAggregate(
    db: DbExecutor,
    institutionId: string,
  ): Promise<InstitutionConfigAggregate | null> {
    const rows = await db.execute<AggregateRow>(sql`
      ${AGGREGATE_SQL}
      WHERE c.institution_id = ${institutionId}
      LIMIT 1
    `);
    return rows[0] ? mapRow(rows[0]) : null;
  },

  /**
   * Read the aggregate and hold a row lock on `institution_configs` until the
   * surrounding transaction ends. Returns `null` when the tenant has no
   * configuration row (404), and the caller inspects `version` for staleness.
   */
  async lockAggregate(
    db: DbExecutor,
    institutionId: string,
  ): Promise<InstitutionConfigAggregate | null> {
    const rows = await db.execute<AggregateRow>(sql`
      ${AGGREGATE_SQL}
      WHERE c.institution_id = ${institutionId}
      FOR UPDATE OF c
      LIMIT 1
    `);
    return rows[0] ? mapRow(rows[0]) : null;
  },

  /**
   * Update the two localization fields the platform keeps on `institutions`.
   * Called only when at least one of them was actually supplied, so an
   * unrelated settings edit never touches the identity table.
   */
  async updateInstitutionLocalization(
    db: DbExecutor,
    institutionId: string,
    data: { timezone?: string; defaultLanguage?: string },
  ): Promise<void> {
    const set: Record<string, string> = {};
    if (data.timezone !== undefined) set.timezone = data.timezone;
    if (data.defaultLanguage !== undefined) set.default_language = data.defaultLanguage;
    if (Object.keys(set).length === 0) return;

    await db
      .update(institutions)
      .set(set)
      .where(eq(institutions.id, institutionId));
  },

  /**
   * Compare-and-set write: applies only when the stored version still equals
   * `expectedVersion`, and bumps it by exactly one. Returns `false` when
   * another writer won the race (409), never a partial write.
   */
  async updateConfig(
    db: DbExecutor,
    institutionId: string,
    expectedVersion: number,
    data: {
      summary?: string | null;
      defaultAcademicYearId?: string | null;
      supportedLocales?: string[];
      weekStartDay?: number;
      primaryColor?: string | null;
      secondaryColor?: string | null;
      enabledFeatures?: string[];
      supportEmail?: string | null;
      supportUrl?: string | null;
    },
  ): Promise<boolean> {
    const set: Record<string, unknown> = {
      version: expectedVersion + 1,
      updated_at: new Date(),
    };
    if (data.summary !== undefined) set.summary = data.summary;
    if (data.defaultAcademicYearId !== undefined) {
      set.default_academic_year_id = data.defaultAcademicYearId;
    }
    if (data.supportedLocales !== undefined) {
      set.supported_locales = data.supportedLocales;
    }
    if (data.weekStartDay !== undefined) set.week_start_day = data.weekStartDay;
    if (data.primaryColor !== undefined) set.primary_color = data.primaryColor;
    if (data.secondaryColor !== undefined) set.secondary_color = data.secondaryColor;
    if (data.enabledFeatures !== undefined) set.enabled_features = data.enabledFeatures;
    if (data.supportEmail !== undefined) set.support_email = data.supportEmail;
    if (data.supportUrl !== undefined) set.support_url = data.supportUrl;

    const updated = await db
      .update(institution_configs)
      .set(set)
      .where(
        and(
          eq(institution_configs.institution_id, institutionId),
          eq(institution_configs.version, expectedVersion),
        ),
      )
      .returning({ institutionId: institution_configs.institution_id });

    return updated.length > 0;
  },

  /**
   * Compare-and-set write for the branding logo reference. Same optimistic
   * concurrency primitive as the rest of the aggregate: applies only when the
   * stored version still matches `expectedVersion`, then bumps it by one and
   * swaps the provider-neutral asset reference (or clears it, `null`).
   */
  async updateConfigLogo(
    db: DbExecutor,
    institutionId: string,
    expectedVersion: number,
    logo: { objectKey: string; contentType: string; byteSize: number } | null,
  ): Promise<boolean> {
    const updated = await db
      .update(institution_configs)
      .set({
        logo_object_key: logo?.objectKey ?? null,
        logo_content_type: logo?.contentType ?? null,
        logo_byte_size: logo?.byteSize ?? null,
        version: expectedVersion + 1,
        updated_at: new Date(),
      })
      .where(
        and(
          eq(institution_configs.institution_id, institutionId),
          eq(institution_configs.version, expectedVersion),
        ),
      )
      .returning({ institutionId: institution_configs.institution_id });

    return updated.length > 0;
  },

  /**
   * Cross-field existence check: the referenced academic year must belong to
   * the SAME tenant, otherwise the composite FK would reject the write with an
   * opaque database error.
   */
  async academicYearExists(
    db: DbExecutor,
    institutionId: string,
    academicYearId: string,
  ): Promise<boolean> {
    const rows = await db.execute<{ id: string }>(sql`
      SELECT id FROM ${academic_years}
      WHERE institution_id = ${institutionId}
        AND id = ${academicYearId}
      LIMIT 1
    `);
    return rows.length > 0;
  },
};
