import type {
  GrantPlatformAdministratorRequest,
  GrantPlatformAdministratorResponse,
  ListPlatformAdministratorsQuery,
  ListPlatformAdministratorsResponse,
  PlatformAdministratorItem,
  RevokePlatformAdministratorResponse,
} from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import {
  AppError,
  ApplicationUserNotFoundError,
  PlatformAdminAlreadyActiveError,
  PlatformAdminAlreadyRevokedError,
  PlatformAdminLastActiveError,
  PlatformAdminNotFoundError,
  PlatformAdminSelfRevokeForbiddenError,
  PlatformAdminTargetInactiveError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import {
  platformAdminRepository,
  type PlatformAdministratorWithUser,
} from "./platform-admin.repository.js";

/** Row → shared wire DTO (plan §15.3). Dates are serialized as ISO instants. */
function toItem(row: PlatformAdministratorWithUser): PlatformAdministratorItem {
  return {
    id: row.id,
    applicationUserId: row.userId,
    status: row.status,
    grantedAt: row.grantedAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    user: {
      email: row.user.email,
      displayName: row.user.displayName,
      status: row.user.status,
    },
  };
}

/**
 * Platform administrator lifecycle service — list / grant / regrant / revoke.
 *
 * Global plane only (plan §12): no tenant context, no membership, no roles,
 * no permission keys, no audit writes (Decision A, plan §18).
 */
export const platformAdminService = {
  /** Bounded list with `hasMore` computed from the total (plan §19). */
  async list(
    query: ListPlatformAdministratorsQuery,
  ): Promise<ListPlatformAdministratorsResponse> {
    const db = getDb();
    const [rows, total] = await Promise.all([
      platformAdminRepository.list(db, {
        limit: query.limit,
        offset: query.offset,
        status: query.status,
      }),
      platformAdminRepository.count(db, query.status),
    ]);
    const items = rows.map(toItem);
    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + items.length < total,
    };
  },

  /**
   * Grant or regrant — one code path, two outcomes (plan §17.3, §9).
   *
   * `created: true` → 201 (row inserted), `created: false` → 200 (revoked row
   * reactivated with the same id). Everything runs inside one transaction so
   * the `FOR SHARE` target read and the guarded write cannot interleave with a
   * concurrent status change.
   */
  async grant(
    input: GrantPlatformAdministratorRequest,
  ): Promise<GrantPlatformAdministratorResponse> {
    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        const target = await platformAdminRepository.findApplicationUserForShare(
          tx,
          input.applicationUserId,
        );
        if (!target) throw new ApplicationUserNotFoundError();
        if (target.status !== "active") throw new PlatformAdminTargetInactiveError();

        const existing = await platformAdminRepository.findByUserId(
          tx,
          input.applicationUserId,
        );

        if (existing) {
          if (existing.status === "active") throw new PlatformAdminAlreadyActiveError();
          const reactivated = await platformAdminRepository.reactivateAdministrator(
            tx,
            existing.id,
          );
          if (!reactivated) throw new PlatformAdminAlreadyActiveError();
          const administrator = await platformAdminRepository.findById(tx, reactivated.id);
          if (!administrator) throw new PlatformAdminNotFoundError();
          return { administrator: toItem(administrator), created: false };
        }

        const inserted = await platformAdminRepository.insertAdministrator(
          tx,
          input.applicationUserId,
        );
        const administrator = await platformAdminRepository.findById(tx, inserted.id);
        if (!administrator) throw new PlatformAdminNotFoundError();
        return { administrator: toItem(administrator), created: true };
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      return mapPgError(error);
    }
  },

  /**
   * Revoke — serialized lifecycle transaction (plan §17.2).
   *
   * Lock every active row in deterministic id order first, then evaluate the
   * target, the self-revoke rule and the last-active invariant under those
   * locks. Any throw propagates out of the transaction callback → ROLLBACK, so
   * no successful transaction can ever leave zero active administrators.
   */
  async revoke(
    platformAdministratorId: string,
    callerUserId: string,
  ): Promise<RevokePlatformAdministratorResponse> {
    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        await platformAdminRepository.lockActiveAdministratorIds(tx);

        const target = await platformAdminRepository.findByIdForUpdate(
          tx,
          platformAdministratorId,
        );
        if (!target) throw new PlatformAdminNotFoundError();
        // Status is checked before the self-revoke rule so a revoked target
        // (including the caller's own row) is always 409, never 403 (§9).
        if (target.status !== "active") throw new PlatformAdminAlreadyRevokedError();
        if (target.userId === callerUserId) {
          throw new PlatformAdminSelfRevokeForbiddenError();
        }

        const activeCount = await platformAdminRepository.countActive(tx);
        if (activeCount <= 1) throw new PlatformAdminLastActiveError();

        const revoked = await platformAdminRepository.revokeAdministrator(
          tx,
          platformAdministratorId,
        );
        if (!revoked) throw new PlatformAdminAlreadyRevokedError();

        const administrator = await platformAdminRepository.findById(tx, revoked.id);
        if (!administrator) throw new PlatformAdminNotFoundError();
        return { administrator: toItem(administrator) };
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      return mapPgError(error);
    }
  },
};
