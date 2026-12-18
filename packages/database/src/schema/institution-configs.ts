import { check, foreignKey, pgTable, smallint, text, uuid, integer } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { timestamps } from "./schema.helpers.js";
import { institutions } from "./institutions.js";
import { academic_years } from "./academic-years.js";

/**
 * Institution configuration — the operational-settings half of the institution
 * aggregate.
 *
 * `institutions` stays the identity + lifecycle row (name, slug, status, and
 * the two operational localization columns that already have live consumers:
 * default_language and timezone). This table holds ONLY settings that did not
 * exist before, one row per institution, so there is exactly one home for
 * every configurable value and no second settings/"options"/"flags" table.
 *
 * Constraints:
 * - no secrets (no SMTP credentials, tokens, keys or private URLs),
 * - no giant JSONB settings dump: every setting is a typed column,
 * - no raw CSS/HTML/JS: branding is validated colour tokens only,
 * - `version` is the single optimistic-concurrency mechanism for the whole
 *   aggregate (one integer, starts at 1, +1 per successful update).
 *
 * Institution deletion cascades here: a configuration row cannot outlive the
 * tenant it configures. The reverse pointer (default academic year) uses the
 * repository's tenant-safe composite FK and RESTRICT, so an academic year
 * cannot vanish while it is still the configured default.
 */
export const institution_configs = pgTable(
  "institution_configs",
  {
    institution_id: uuid("institution_id")
      .primaryKey()
      .references(() => institutions.id, { onDelete: "cascade" }),

    // --- Optimistic concurrency -------------------------------------------
    version: integer("version").notNull().default(1),

    // --- GENERAL ------------------------------------------------------------
    summary: text("summary"),

    // --- ACADEMIC -----------------------------------------------------------
    default_academic_year_id: uuid("default_academic_year_id"),

    // --- LOCALIZATION -------------------------------------------------------
    supported_locales: text("supported_locales", { enum: ["en", "ar"] })
      .array()
      .notNull()
      .default(sql`'{en,ar}'`),
    week_start_day: smallint("week_start_day").notNull().default(1),

    // --- BRANDING -----------------------------------------------------------
    primary_color: text("primary_color"),
    secondary_color: text("secondary_color"),
    // One current logo per institution: a provider-neutral object reference.
    // Durable state is NEVER a signed URL, NEVER a local path, NEVER a public
    // URL. Refers to an object written/read/deleted through StorageProvider.
    logo_object_key: text("logo_object_key"),
    logo_content_type: text("logo_content_type"),
    logo_byte_size: integer("logo_byte_size"),

    // --- FEATURES -----------------------------------------------------------
    enabled_features: text("enabled_features", {
      enum: ["announcements", "reports", "content"],
    })
      .array()
      .notNull()
      .default(sql`'{announcements,reports,content}'`),

    // --- COMMUNICATION ------------------------------------------------------
    support_email: text("support_email"),
    support_url: text("support_url"),

    ...timestamps,
  },
  (table) => [
    check("institution_configs_version_ck", sql`${table.version} >= 1`),
    check(
      "institution_configs_summary_ck",
      sql`${table.summary} IS NULL OR char_length(${table.summary}) <= 500`,
    ),
    check(
      "institution_configs_supported_locales_ck",
      sql`cardinality(${table.supported_locales}) >= 1
          AND cardinality(${table.supported_locales}) = array_length(${table.supported_locales}, 1)
          AND ${table.supported_locales} <@ ARRAY['en','ar']::text[]`,
    ),
    check(
      "institution_configs_week_start_day_ck",
      sql`${table.week_start_day} BETWEEN 0 AND 6`,
    ),
    check(
      "institution_configs_primary_color_ck",
      sql`${table.primary_color} IS NULL OR ${table.primary_color} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
    check(
      "institution_configs_secondary_color_ck",
      sql`${table.secondary_color} IS NULL OR ${table.secondary_color} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
    check(
      "institution_configs_enabled_features_ck",
      sql`cardinality(${table.enabled_features}) >= 1
          AND cardinality(${table.enabled_features}) = array_length(${table.enabled_features}, 1)
          AND ${table.enabled_features} <@ ARRAY['announcements','reports','content']::text[]`,
    ),
    check(
      "institution_configs_support_email_ck",
      sql`${table.support_email} IS NULL OR ${table.support_email} ~ '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'`,
    ),
    check(
      "institution_configs_support_url_ck",
      sql`${table.support_url} IS NULL OR ${table.support_url} ~ '^https://[^[:space:]]+$'`,
    ),
    check(
      "institution_configs_logo_ck",
      sql`(${table.logo_object_key} IS NULL AND ${table.logo_content_type} IS NULL AND ${table.logo_byte_size} IS NULL)
          OR (${table.logo_object_key} IS NOT NULL
              AND ${table.logo_content_type} IN ('image/png','image/jpeg','image/webp')
              AND ${table.logo_byte_size} > 0
              AND ${table.logo_byte_size} <= 2097152)`,
    ),
    foreignKey({
      columns: [table.institution_id, table.default_academic_year_id],
      foreignColumns: [academic_years.institution_id, academic_years.id],
      name: "institution_configs_academic_year_fk",
    }).onDelete("restrict"),
  ],
);

export type InstitutionConfig = typeof institution_configs.$inferSelect;
export type NewInstitutionConfig = typeof institution_configs.$inferInsert;
