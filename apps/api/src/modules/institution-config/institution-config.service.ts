import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import {
  DEFAULT_INSTITUTION_LOCALE,
  DEFAULT_INSTITUTION_SUPPORTED_LOCALES,
  DEFAULT_INSTITUTION_TIMEZONE,
  DEFAULT_INSTITUTION_WEEK_START_DAY,
  directionForLocale,
  INSTITUTION_LOGO_MAX_BYTES,
  institutionConfigConsistencySchema,
  institutionLocaleSchema,
  isInstitutionLogoContentType,
  timezoneSchema,
  type ConfirmInstitutionLogoUploadRequest,
  type InstitutionConfigResponse,
  type InstitutionEffectiveSettings,
  type InstitutionLocale,
  type InstitutionLogoContentType,
  type RemoveInstitutionLogoRequest,
  type ReserveInstitutionLogoUploadRequest,
  type ReserveInstitutionLogoUploadResponse,
  type UpdateInstitutionConfigRequest,
} from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import {
  AcademicYearNotFoundError,
  BadRequestError,
  ConfigVersionConflictError,
  InstitutionConfigNotFoundError,
  InvalidLogoImageError,
  LogoUploadNotFoundError,
  LogoUploadTooLargeError,
  UnsupportedLogoTypeError,
} from "../../lib/errors/app-errors.js";
import {
  createObjectKey,
  STORAGE_SIGNED_READ_TTL_SECONDS,
  STORAGE_SIGNED_WRITE_TTL_SECONDS,
} from "@education-template/database";
import { getStorageProvider } from "../content/storage-provider-factory.js";
import {
  institutionConfigRepository,
  type InstitutionConfigAggregate,
} from "./institution-config.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import { institutionConfigMetadata } from "../audit-logs/audit-log.metadata.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

/**
 * Institution configuration domain service.
 *
 * No Fastify types, no reply objects — the service owns the aggregate rules
 * and is the ONLY place that decides what a legal configuration looks like:
 *
 * - the row must exist (404 INSTITUTION_CONFIG_NOT_FOUND);
 * - `expectedVersion` must equal the stored version (409
 *   CONFIG_VERSION_CONFLICT) — the single concurrency mechanism, enforced both
 *   by a row lock and by a compare-and-set WHERE clause;
 * - `defaultLocale` must be a member of `supportedLocales` after the patch is
 *   merged with what is stored (400 VALIDATION_ERROR);
 * - a referenced academic year must belong to the same tenant (404
 *   ACADEMIC_YEAR_NOT_FOUND) before the composite foreign key is exercised;
 * - exactly one audit event is appended, and only on success.
 */

type Patch = UpdateInstitutionConfigRequest;

/** Maps request keys to the section names recorded in the audit trail. */
const SECTION_BY_KEY: Readonly<Record<string, string>> = {
  summary: "general",
  defaultAcademicYearId: "academic",
  timezone: "localization",
  defaultLocale: "localization",
  supportedLocales: "localization",
  weekStartDay: "localization",
  primaryColor: "branding",
  secondaryColor: "branding",
  enabledFeatures: "features",
  supportEmail: "communication",
  supportUrl: "communication",
};

function changedSections(patch: Patch): string[] {
  const sections = new Set<string>();
  for (const key of Object.keys(patch)) {
    const section = SECTION_BY_KEY[key];
    if (section) sections.add(section);
  }
  return [...sections].sort();
}

export function institutionConfigToResponse(
  aggregate: InstitutionConfigAggregate,
): InstitutionConfigResponse {
  return {
    institutionId: aggregate.institutionId,
    version: aggregate.version,
    general: {
      summary: aggregate.summary,
    },
    academic: {
      defaultAcademicYearId: aggregate.defaultAcademicYearId,
    },
    localization: {
      timezone: aggregate.timezone,
      defaultLocale: aggregate.defaultLocale,
      supportedLocales: aggregate.supportedLocales,
      direction: directionForLocale(aggregate.defaultLocale),
      weekStartDay: aggregate.weekStartDay,
    },
    branding: {
      primaryColor: aggregate.primaryColor,
      secondaryColor: aggregate.secondaryColor,
      // Effective (signed) asset capability is attached by
      // attachBrandLogoAccess; the non-asset part of the DTO never invents it.
      logo: null,
    },
    features: {
      enabled: aggregate.enabledFeatures,
    },
    communication: {
      supportEmail: aggregate.supportEmail,
      supportUrl: aggregate.supportUrl,
    },
    createdAt: aggregate.createdAt.toISOString(),
    updatedAt: aggregate.updatedAt.toISOString(),
  };
}

/** How long the ephemeral signed read capability in the aggregate response lives. */

/**
 * Attach the current logo's short-lived read capability to the config DTO.
 * A transient capability error degrades the asset surface to `null` (platform
 * fallback branding) instead of crashing the settings/settings shell.
 */
async function attachBrandLogoAccess(
  response: InstitutionConfigResponse,
  aggregate: InstitutionConfigAggregate,
): Promise<InstitutionConfigResponse> {
  if (!aggregate.logoObjectKey || !aggregate.logoContentType || !aggregate.logoByteSize) {
    return response;
  }
  try {
    const capability = await getStorageProvider().createSignedReadUrl(
      createObjectKey(aggregate.logoObjectKey),
      STORAGE_SIGNED_READ_TTL_SECONDS,
    );
    return {
      ...response,
      branding: {
        ...response.branding,
        logo: {
          contentType: aggregate.logoContentType as InstitutionLogoContentType,
          byteSize: aggregate.logoByteSize,
          signedUrl: capability.url,
          expiresAt: capability.expiresAt.toISOString(),
        },
      },
    };
  } catch (error) {
    console.warn("[institution-config] failed to issue brand logo capability", {
      institutionId: aggregate.institutionId,
      reason: error instanceof Error ? error.name : typeof error,
    });
    return { ...response, branding: { ...response.branding, logo: null } };
  }
}

/** Domain-wide aggregate read: DTO with live logo capability attached. */
async function institutionConfigResponseWithAssets(
  aggregate: InstitutionConfigAggregate,
): Promise<InstitutionConfigResponse> {
  return attachBrandLogoAccess(institutionConfigToResponse(aggregate), aggregate);
}

/**
 * Effective-settings normalizers. They never invent a value: an unparsable
 * or unknown stored value degrades to the canonical shared default, because
 * this read must succeed for every active member even when the tenant has
 * never opened the settings screen.
 */
function normalizeLocales(values: string[] | null): InstitutionLocale[] {
  const valid = (values ?? []).filter(
    (value): value is InstitutionLocale =>
      institutionLocaleSchema.safeParse(value).success,
  );
  return valid.length > 0
    ? [...new Set(valid)]
    : [...DEFAULT_INSTITUTION_SUPPORTED_LOCALES];
}

function normalizeLocale(
  value: string | null,
  supported: InstitutionLocale[],
): InstitutionLocale {
  if (institutionLocaleSchema.safeParse(value).success) {
    const locale = value as InstitutionLocale;
    if (supported.includes(locale)) return locale;
  }
  return supported[0] ?? DEFAULT_INSTITUTION_LOCALE;
}

function normalizeTimeZone(value: string | null): string {
  return value && timezoneSchema.safeParse(value).success
    ? value
    : DEFAULT_INSTITUTION_TIMEZONE;
}

export const institutionConfigService = {
  /**
   * Member-safe effective settings for one tenant.
   *
   * This is NOT the configuration aggregate: it carries only the operational
   * values every member renders with (civil today, week window, language
   * constraint, support contact, academic default) and is therefore readable
   * by any active member. Values a tenant has never configured fall back to
   * the canonical shared defaults, so the read cannot fail just because the
   * configuration row does not exist yet.
   */
  async getEffectiveSettings(
    institutionId: string,
  ): Promise<InstitutionEffectiveSettings> {
    const db = getDb();
    const row = await institutionConfigRepository.findEffectiveSettings(
      db,
      institutionId,
    );
    if (!row) {
      // The tenant guard already proved the institution exists, so this means
      // the row disappeared underneath us — fail closed rather than inventing
      // settings for a tenant we cannot see.
      throw new InstitutionConfigNotFoundError();
    }

    const supported = normalizeLocales(row.supported_locales);
    const defaultLocale = normalizeLocale(row.default_language, supported);

    return {
      institutionId: row.institution_id,
      timezone: normalizeTimeZone(row.timezone),
      defaultLocale,
      supportedLocales: supported,
      weekStartDay:
        typeof row.week_start_day === "number" &&
        Number.isInteger(row.week_start_day) &&
        row.week_start_day >= 0 &&
        row.week_start_day <= 6
          ? row.week_start_day
          : DEFAULT_INSTITUTION_WEEK_START_DAY,
      defaultAcademicYearId: row.default_academic_year_id,
      supportEmail: row.support_email,
      supportUrl: row.support_url,
    };
  },

  /** Read the tenant's configuration as one coherent aggregate. */
  async getConfig(institutionId: string): Promise<InstitutionConfigResponse> {
    const db = getDb();
    let aggregate = await institutionConfigRepository.findAggregate(
      db,
      institutionId,
    );
    if (!aggregate) {
      // A tenant that did not exist when migration 0026 ran is provisioned lazily
      // with the same deterministic defaults the backfill used.
      await institutionConfigRepository.ensureAggregateRow(db, institutionId);
      aggregate = await institutionConfigRepository.findAggregate(
        db,
        institutionId,
      );
    }
    if (!aggregate) {
      throw new InstitutionConfigNotFoundError();
    }
    return institutionConfigResponseWithAssets(aggregate);
  },

  /**
   * Apply a partial update inside a single transaction: lock, verify version,
   * validate the merged aggregate, write both tables, append one audit event,
   * return the fresh row.
   */
  async updateConfig(
    institutionId: string,
    patch: Patch,
    actor: ActorContext,
  ): Promise<InstitutionConfigResponse> {
    const db = getDb();

    return db.transaction(async (tx) => {
      let current = await institutionConfigRepository.lockAggregate(
        tx,
        institutionId,
      );
      if (!current) {
        await institutionConfigRepository.ensureAggregateRow(tx, institutionId);
        current = await institutionConfigRepository.lockAggregate(
          tx,
          institutionId,
        );
      }
      if (!current) {
        throw new InstitutionConfigNotFoundError();
      }
      if (current.version !== patch.expectedVersion) {
        throw new ConfigVersionConflictError();
      }

      const nextDefaultLocale = patch.defaultLocale ?? current.defaultLocale;
      const nextSupportedLocales =
        patch.supportedLocales ?? current.supportedLocales;
      institutionConfigConsistencySchema.parse({
        defaultLocale: nextDefaultLocale,
        supportedLocales: nextSupportedLocales,
      });

      if (
        patch.defaultAcademicYearId !== undefined &&
        patch.defaultAcademicYearId !== null
      ) {
        const exists = await institutionConfigRepository.academicYearExists(
          tx,
          institutionId,
          patch.defaultAcademicYearId,
        );
        if (!exists) {
          throw new AcademicYearNotFoundError();
        }
      }

      // The two `institutions` columns are only touched when supplied, so a
      // branding-only edit never rewrites the identity table.
      await institutionConfigRepository.updateInstitutionLocalization(
        tx,
        institutionId,
        {
          ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
          ...(patch.defaultLocale !== undefined
            ? { defaultLanguage: patch.defaultLocale }
            : {}),
        },
      );

      const applied = await institutionConfigRepository.updateConfig(
        tx,
        institutionId,
        patch.expectedVersion,
        {
          ...(patch.summary !== undefined ? { summary: patch.summary } : {}),
          ...(patch.defaultAcademicYearId !== undefined
            ? { defaultAcademicYearId: patch.defaultAcademicYearId }
            : {}),
          ...(patch.supportedLocales !== undefined
            ? { supportedLocales: patch.supportedLocales }
            : {}),
          ...(patch.weekStartDay !== undefined
            ? { weekStartDay: patch.weekStartDay }
            : {}),
          ...(patch.primaryColor !== undefined
            ? { primaryColor: patch.primaryColor }
            : {}),
          ...(patch.secondaryColor !== undefined
            ? { secondaryColor: patch.secondaryColor }
            : {}),
          ...(patch.enabledFeatures !== undefined
            ? { enabledFeatures: patch.enabledFeatures }
            : {}),
          ...(patch.supportEmail !== undefined
            ? { supportEmail: patch.supportEmail }
            : {}),
          ...(patch.supportUrl !== undefined
            ? { supportUrl: patch.supportUrl }
            : {}),
        },
      );
      if (!applied) {
        // The lock should make this unreachable; if a writer slipped past it,
        // fail closed rather than silently overwriting.
        throw new ConfigVersionConflictError();
      }

      const sections = changedSections(patch);
      await appendAuditEvent(tx, actor, {
        action: "institution_config.update",
        targetEntity: "institution_config",
        targetEntityId: institutionId,
        targetLabel: current.institutionName,
        metadata: institutionConfigMetadata(sections),
      });

      const updated = await institutionConfigRepository.findAggregate(
        tx,
        institutionId,
      );
      if (!updated) {
        throw new InstitutionConfigNotFoundError();
      }
      return institutionConfigResponseWithAssets(updated);
    });
  },

  /**
   * Pre-flight for logo placement: validates the tenant's version — a stale
   * caller gets a 409 BEFORE any bytes are accepted, so we don't stage orphan
   * objects for a write that could no longer commit.
   */
  async reserveLogoUpload(
    institutionId: string,
    body: ReserveInstitutionLogoUploadRequest,
  ): Promise<ReserveInstitutionLogoUploadResponse> {
    const db = getDb();
    const aggregate = await institutionConfigRepository.findAggregate(db, institutionId);
    if (!aggregate) {
      throw new InstitutionConfigNotFoundError();
    }
    if (aggregate.version !== body.expectedVersion) {
      throw new ConfigVersionConflictError();
    }
    if (!isInstitutionLogoContentType(body.contentType)) {
      throw new UnsupportedLogoTypeError();
    }
    if (body.byteSize > INSTITUTION_LOGO_MAX_BYTES) {
      throw new LogoUploadTooLargeError(INSTITUTION_LOGO_MAX_BYTES);
    }

    const objectKey = `institutions/${institutionId}/branding/logo/${randomUUID()}`;
    const capability = await getStorageProvider().createSignedWriteUrl(
      createObjectKey(objectKey),
      STORAGE_SIGNED_WRITE_TTL_SECONDS,
      { contentType: body.contentType, expectedSize: body.byteSize },
    );

    return {
      objectKey,
      uploadUrl: capability.uploadUrl,
      uploadExpiresAt: capability.expiresAt.toISOString(),
      requiredHeaders: capability.requiredHeaders,
    };
  },

  /**
   * Confirm a staged upload: detect the real raster type from the bytes,
   * normalise it, then CAS-bump the aggregate version. Any step that fails
   * before the commit must clean up the objects it staged; the failure path
   * never leaves a "current" logo dangling.
   */
  async confirmLogoUpload(
    institutionId: string,
    body: ConfirmInstitutionLogoUploadRequest,
    actor: ActorContext,
  ): Promise<InstitutionConfigResponse> {
    const db = getDb();
    const prefix = `institutions/${institutionId}/branding/logo/`;
    if (!body.objectKey.startsWith(prefix)) {
      throw new BadRequestError(
        "Uploaded logo is not stored under this institution's branding path",
        "LOGO_KEY_INVALID",
      );
    }

    let canonicalValue: string | null = null;
    let oldLogoKey: string | null = null;

    try {
      const stagedKey = createObjectKey(body.objectKey);
      const metadata = await getStorageProvider().getMetadata(stagedKey);
      if (!metadata) {
        throw new LogoUploadNotFoundError();
      }
      const storedByteSize = metadata.byteSize;
      if (storedByteSize === undefined || storedByteSize === 0) {
        throw new InvalidLogoImageError();
      }
      if (storedByteSize > INSTITUTION_LOGO_MAX_BYTES) {
        await getStorageProvider().deleteObject(stagedKey).catch(() => undefined);
        throw new LogoUploadTooLargeError(INSTITUTION_LOGO_MAX_BYTES);
      }

      const staged = await getStorageProvider().getObject(stagedKey);
      if (!staged) {
        throw new LogoUploadNotFoundError();
      }
      const stored = await streamToBuffer(staged.stream);
      if (stored.byteLength > INSTITUTION_LOGO_MAX_BYTES) {
        await getStorageProvider().deleteObject(stagedKey).catch(() => undefined);
        throw new LogoUploadTooLargeError(INSTITUTION_LOGO_MAX_BYTES);
      }

      // Magic bytes, NEVER the browser-declared type, decide what the file is.
      const detected = sniffImageContentType(new Uint8Array(stored));
      if (detected === null) {
        await getStorageProvider().deleteObject(stagedKey).catch(() => undefined);
        throw new UnsupportedLogoTypeError();
      }

      const ext = detected === "image/png" ? "png" : detected === "image/jpeg" ? "jpg" : "webp";
      canonicalValue = `${body.objectKey}.${ext}`;
      const canonicalKey = createObjectKey(canonicalValue);

      // Canonical bytes under their detected type, overwriting nothing but a
      // byte-identical re-upload of the same attempt.
      await getStorageProvider().putObject(
        canonicalKey,
        Readable.from([stored]) as unknown as NodeJS.ReadableStream,
        { contentType: detected, expectedSize: storedByteSize, overwrite: true },
      );
      await getStorageProvider().deleteObject(stagedKey).catch(() => undefined);

      const fresh = await db.transaction(async (tx) => {
        let current = await institutionConfigRepository.lockAggregate(tx, institutionId);
        if (!current) {
          await institutionConfigRepository.ensureAggregateRow(tx, institutionId);
          current = await institutionConfigRepository.lockAggregate(tx, institutionId);
        }
        if (!current) {
          throw new InstitutionConfigNotFoundError();
        }
        if (current.version !== body.expectedVersion) {
          throw new ConfigVersionConflictError();
        }

        const applied = await institutionConfigRepository.updateConfigLogo(
          tx,
          institutionId,
          body.expectedVersion,
          { objectKey: canonicalValue as string, contentType: detected, byteSize: storedByteSize },
        );
        if (!applied) {
          throw new ConfigVersionConflictError();
        }

        await appendAuditEvent(tx, actor, {
          action: "institution_config.update",
          targetEntity: "institution_config",
          targetEntityId: institutionId,
          targetLabel: current.institutionName,
          metadata: institutionConfigMetadata(["branding"]),
        });

        const updated = await institutionConfigRepository.findAggregate(tx, institutionId);
        if (!updated) {
          throw new InstitutionConfigNotFoundError();
        }
        oldLogoKey = current.logoObjectKey;
        return updated;
      });

      // The config NOW points at canonicalValue; ownership transferred. Do not
      // clean it up just because this handler is about to return a response.
      canonicalValue = null;

      // Replace-time housekeeping: delete the old current object after the
      // commit succeeds, so a crash never strands the tenant without a logo.
      if (oldLogoKey) {
        getStorageProvider().deleteObject(createObjectKey(oldLogoKey)).catch(() => undefined);
      }

      return institutionConfigResponseWithAssets(fresh);
    } catch (error) {
      if (canonicalValue !== null) {
        await getStorageProvider().deleteObject(createObjectKey(canonicalValue)).catch(() => undefined);
      }
      throw error;
    }
  },

  /**
   * Remove the current logo. Safe idempotent no-op when nothing was set (no
   * fake version bump, no audit churn). The DB reference is cleared under the
   * same concurrency check; the old object is only deleted after the commit.
   */
  async removeLogoUpload(
    institutionId: string,
    body: RemoveInstitutionLogoRequest,
    actor: ActorContext,
  ): Promise<InstitutionConfigResponse> {
    const db = getDb();
    let oldLogoKey: string | null = null;

    const noOp = await db.transaction(async (tx) => {
      let current = await institutionConfigRepository.lockAggregate(tx, institutionId);
      if (!current) {
        await institutionConfigRepository.ensureAggregateRow(tx, institutionId);
        current = await institutionConfigRepository.lockAggregate(tx, institutionId);
      }
      if (!current) {
        throw new InstitutionConfigNotFoundError();
      }
      if (current.version !== body.expectedVersion) {
        throw new ConfigVersionConflictError();
      }

      oldLogoKey = current.logoObjectKey;
      if (oldLogoKey === null) {
        return true;
      }

      const applied = await institutionConfigRepository.updateConfigLogo(
        tx,
        institutionId,
        body.expectedVersion,
        null,
      );
      if (!applied) {
        throw new ConfigVersionConflictError();
      }

      await appendAuditEvent(tx, actor, {
        action: "institution_config.update",
        targetEntity: "institution_config",
        targetEntityId: institutionId,
        targetLabel: current.institutionName,
        metadata: institutionConfigMetadata(["branding"]),
      });

      return false;
    });

    if (noOp) {
      const current = await institutionConfigRepository.findAggregate(db, institutionId);
      if (!current) {
        throw new InstitutionConfigNotFoundError();
      }
      return institutionConfigResponseWithAssets(current);
    }

    const fresh = await institutionConfigRepository.findAggregate(db, institutionId);
    if (!fresh) {
      throw new InstitutionConfigNotFoundError();
    }

    if (oldLogoKey) {
      getStorageProvider().deleteObject(createObjectKey(oldLogoKey)).catch(() => undefined);
    }

    return institutionConfigResponseWithAssets(fresh);
  },
};

/**
 * Raster logo detection from the first bytes only. Never trusts the upload's
 * declared extension or browser MIME type.
 */
function sniffImageContentType(bytes: Uint8Array): InstitutionLogoContentType | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/** Consume a stream into a single Buffer (bounded by the 2 MiB cap above). */
async function streamToBuffer(
  stream: ReadableStream<Uint8Array> | NodeJS.ReadableStream,
): Promise<Buffer> {
  const iterable =
    typeof (stream as NodeJS.ReadableStream).pipe === "function"
      ? (stream as unknown as NodeJS.ReadableStream)
      : Readable.fromWeb(stream as unknown as ReadableStream<Uint8Array>);
  const chunks: Buffer[] = [];
  for await (const chunk of iterable as unknown as AsyncIterable<Uint8Array>) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

