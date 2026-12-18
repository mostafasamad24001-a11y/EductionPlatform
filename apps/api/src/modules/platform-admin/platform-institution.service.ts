import type {
  CreateInstitutionRequest,
  ListPlatformInstitutionsQuery,
  ListPlatformInstitutionsResponse,
  PlatformInstitutionDetailResponse,
  PlatformInstitutionItem,
} from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import {
  AppError,
  InstitutionNotFoundError,
  InvalidInstitutionTransitionError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import { institutionLifecycleMetadata } from "../audit-logs/audit-log.metadata.js";
import {
  revokeInstitutionStreams,
  revokeInstitutionSubscriptions,
} from "../../realtime/index.js";
import {
  platformInstitutionRepository,
  type PlatformInstitutionRow,
} from "./platform-institution.repository.js";

/** Row → shared wire DTO (plan §15.3). Dates are serialized as ISO instants. */
function toItem(
  row: PlatformInstitutionRow,
  configReady: boolean,
): PlatformInstitutionItem {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    defaultLanguage: row.defaultLanguage,
    timezone: row.timezone,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    configReady,
  };
}

/** Caller identity for platform-actor audit rows. */
export interface LifecycleCaller {
  readonly platformAdministratorId: string;
  readonly displayName: string | null;
}

/**
 * Lifecycle state machine — CREATE yields `active`; `archived` is terminal;
 * `active ⇄ suspended` both ways; `active|suspended → archived`.
 */
const VALID_TRANSITIONS: Readonly<
  Record<PlatformInstitutionRow["status"], readonly PlatformInstitutionRow["status"][]>
> = {
  active: ["suspended", "archived"],
  suspended: ["active", "archived"],
  archived: [],
};

function lifecycleActionFor(
  to: PlatformInstitutionRow["status"],
):
  | "institution.create"
  | "institution.suspended"
  | "institution.reactivated"
  | "institution.archived" {
  switch (to) {
    case "suspended":
      return "institution.suspended";
    case "active":
      return "institution.reactivated";
    case "archived":
      return "institution.archived";
  }
}

/**
 * Global institution service — read plus lifecycle mutations (Phase 3 —
 * Prompt 3). Reads remain plan §20 global/unscoped; mutations run inside a
 * single transaction (status update + audit append) so a failed audit write
 * rolls back the transition. Realtime revocation happens strictly post-commit.
 */
export const platformInstitutionService = {
  /**
   * Bounded global list with `hasMore` computed from the total (plan §19).
   * `search`/`sortBy`/`sortDirection` flow to the repository, which applies
   * the same predicate to `list` and `count` (Phase 3 — Prompt 4). An empty
   * search resolves to no filter.
   */
  async list(
    query: ListPlatformInstitutionsQuery,
  ): Promise<ListPlatformInstitutionsResponse> {
    const filter = {
      limit: query.limit,
      offset: query.offset,
      status: query.status,
      search: query.search?.trim() || undefined,
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    };
    const [rows, total] = await Promise.all([
      platformInstitutionRepository.list(filter),
      platformInstitutionRepository.count(filter),
    ]);
    const items = rows.map((row) => toItem(row, row.configReady));
    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + items.length < total,
    };
  },

  /** Single institution detail — unknown uuid is `404 INSTITUTION_NOT_FOUND`. */
  async getById(institutionId: string): Promise<PlatformInstitutionDetailResponse> {
    const row = await platformInstitutionRepository.findById(institutionId);
    if (!row) throw new InstitutionNotFoundError();
    return { institution: toItem(row, row.configReady) };
  },

  /**
   * Create a new institution (201 at the route layer). The slug unique
   * violation is mapped by `mapPgError` to `INSTITUTION_SLUG_CONFLICT` (409).
   * The institution starts `active`; the config row is bootstrapped lazily
   * by the tenant config aggregate, never eagerly here.
   */
  async create(
    input: CreateInstitutionRequest,
    caller: LifecycleCaller,
  ): Promise<PlatformInstitutionDetailResponse> {
    try {
      const db = getDb();
      const created = await db.transaction(async (tx) => {
        const row = await platformInstitutionRepository.create(tx, input);
        const configReady = await platformInstitutionRepository.hasConfig(
          tx,
          row.id,
        );
        await appendAuditEvent(
          tx,
          {
            institutionId: row.id,
            platformAdministratorId: caller.platformAdministratorId,
            actorDisplayName: caller.displayName,
            actorRoles: ["platform_administrator"],
          },
          {
            action: "institution.create",
            targetEntity: "institution",
            targetEntityId: row.id,
            targetLabel: row.name,
            metadata: { newStatus: "active" },
          },
        );
        return { row, configReady };
      });
      return { institution: toItem(created.row, created.configReady) };
    } catch (error) {
      if (error instanceof AppError) throw error;
      return mapPgError(error);
    }
  },

  /**
   * Suspend / reactivate / archive (200 at the route layer).
   *
   * Transaction: FOR UPDATE read → state-machine check → conditional
   * transition → audit append. Post-commit: realtime subscription and SSE
   * stream revocation for the institution (suspend/archive only — a
   * reactivation revokes nothing because there is nothing to revoke after a
   * suspension already cleared live streams).
   */
  async transition(
    institutionId: string,
    to: PlatformInstitutionRow["status"],
    reason: string,
    caller: LifecycleCaller,
  ): Promise<PlatformInstitutionDetailResponse> {
    try {
      const db = getDb();
      const updated = await db.transaction(async (tx) => {
        const existing = await platformInstitutionRepository.findByIdForUpdate(
          tx,
          institutionId,
        );
        if (!existing) throw new InstitutionNotFoundError();
        const from = existing.status;
        if (!VALID_TRANSITIONS[from].includes(to)) {
          throw new InvalidInstitutionTransitionError();
        }
        const row = await platformInstitutionRepository.transitionStatus(
          tx,
          institutionId,
          from,
          to,
        );
        // Concurrent status change between the FOR UPDATE read and the
        // conditional UPDATE — treat as an invalid transition, not a retry.
        if (!row) throw new InvalidInstitutionTransitionError();
        const configReady = await platformInstitutionRepository.hasConfig(
          tx,
          institutionId,
        );
        await appendAuditEvent(
          tx,
          {
            institutionId,
            platformAdministratorId: caller.platformAdministratorId,
            actorDisplayName: caller.displayName,
            actorRoles: ["platform_administrator"],
          },
          {
            action: lifecycleActionFor(to),
            targetEntity: "institution",
            targetEntityId: institutionId,
            targetLabel: row.name,
            metadata: institutionLifecycleMetadata(reason, from, to),
          },
        );
        return { row, configReady };
      });
      if (to !== "active") {
        revokeInstitutionSubscriptions(institutionId);
        revokeInstitutionStreams(institutionId);
      }
      return { institution: toItem(updated.row, updated.configReady) };
    } catch (error) {
      if (error instanceof AppError) throw error;
      return mapPgError(error);
    }
  },
};
