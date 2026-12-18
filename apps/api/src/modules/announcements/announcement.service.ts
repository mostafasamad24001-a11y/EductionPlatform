import { getDb } from "../../lib/db/database.js";
import type { CreateAnnouncementRequest, UpdateAnnouncementRequest } from "@education-template/shared";
import type { AnnouncementAccessPolicy } from "./announcement-policy.js";
import { announcementRepository } from "./announcement.repository.js";
import { AnnouncementNotFoundError, AnnouncementStateInvalidError } from "./announcement-errors.js";
import type { AnnouncementDetail } from "@education-template/shared";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { announcementMetadata } from "../audit-logs/audit-log.metadata.js";

function toDetailResponse(row: Awaited<ReturnType<typeof announcementRepository.findById>>): AnnouncementDetail {
  if (!row) throw new AnnouncementNotFoundError();
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    status: row.status,
    visibility: row.visibility,
    pinned: row.pinned,
    author: {
      id: row.authorMembershipId,
      firstName: row.authorFirstName ?? "",
      lastName: row.authorLastName ?? "",
    },
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const announcementManagementService = {
  async create(
    institutionId: string,
    policy: AnnouncementAccessPolicy,
    input: CreateAnnouncementRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    const now = new Date();
    return db.transaction(async (tx) => {
      const id = await announcementRepository.create(tx, {
        institution_id: institutionId,
        author_id: policy.callerMembershipId,
        title: input.title,
        body: input.body,
        status: "draft",
        visibility: input.visibility ?? "all",
        pinned: false,
        created_at: now,
        updated_at: now,
      });
      const row = await announcementRepository.findById(tx, institutionId, id);
      const response = toDetailResponse(row);

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "announcement.create",
          targetEntity: "announcement",
          targetEntityId: response.id,
          targetLabel: response.title,
          metadata: announcementMetadata(response.title),
        });
      }

      return response;
    });
  },

  async patch(
    institutionId: string,
    announcementId: string,
    _policy: AnnouncementAccessPolicy,
    input: UpdateAnnouncementRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    const now = new Date();
    return db.transaction(async (tx) => {
      const existing = await announcementRepository.findByIdForUpdate(tx, institutionId, announcementId);
      if (!existing) throw new AnnouncementNotFoundError();
      if (existing.status !== "draft") throw new AnnouncementStateInvalidError("Only draft announcements can be edited");

      const title = input.title ?? existing.title;
      const body = input.body ?? existing.body;
      const visibility = input.visibility ?? existing.visibility;
      const unchanged =
        title === existing.title &&
        body === existing.body &&
        visibility === existing.visibility;

      if (!unchanged) {
        await announcementRepository.update(tx, institutionId, announcementId, {
          title,
          body,
          visibility,
          updated_at: now,
        });
      }

      const row = await announcementRepository.findById(tx, institutionId, announcementId);
      const response = toDetailResponse(row);

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "announcement.update",
          targetEntity: "announcement",
          targetEntityId: response.id,
          targetLabel: response.title,
          metadata: announcementMetadata(response.title),
        });
      }

      return response;
    });
  },

  async publish(
    institutionId: string,
    announcementId: string,
    _policy: AnnouncementAccessPolicy,
    actor: ActorContext,
  ) {
    const db = getDb();
    const now = new Date();
    return db.transaction(async (tx) => {
      const existing = await announcementRepository.findByIdForUpdate(tx, institutionId, announcementId);
      if (!existing) throw new AnnouncementNotFoundError();
      if (existing.status !== "draft") throw new AnnouncementStateInvalidError("Only draft announcements can be published");

      await announcementRepository.publish(tx, institutionId, announcementId, {
        published_at: now,
        updated_at: now,
      });

      const row = await announcementRepository.findById(tx, institutionId, announcementId);
      const response = toDetailResponse(row);

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "announcement.publish",
          targetEntity: "announcement",
          targetEntityId: response.id,
          targetLabel: response.title,
          metadata: announcementMetadata(response.title),
        });
      }

      return response;
    });
  },

  async archive(
    institutionId: string,
    announcementId: string,
    _policy: AnnouncementAccessPolicy,
    actor: ActorContext,
  ) {
    const db = getDb();
    const now = new Date();
    return db.transaction(async (tx) => {
      const existing = await announcementRepository.findByIdForUpdate(tx, institutionId, announcementId);
      if (!existing) throw new AnnouncementNotFoundError();
      if (existing.status !== "published") throw new AnnouncementStateInvalidError("Only published announcements can be archived");

      await announcementRepository.archive(tx, institutionId, announcementId, {
        updated_at: now,
      });

      const row = await announcementRepository.findById(tx, institutionId, announcementId);
      const response = toDetailResponse(row);

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "announcement.archive",
          targetEntity: "announcement",
          targetEntityId: response.id,
          targetLabel: response.title,
          metadata: announcementMetadata(response.title),
        });
      }

      return response;
    });
  },

  async delete(
    institutionId: string,
    announcementId: string,
    actor: ActorContext,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const existing = await announcementRepository.findByIdForUpdate(tx, institutionId, announcementId);
      if (!existing) throw new AnnouncementNotFoundError();
      if (existing.status !== "draft") throw new AnnouncementStateInvalidError("Only draft announcements can be deleted");

      const { id: deletedId, title: deletedTitle } = existing;

      await announcementRepository.delete(tx, institutionId, announcementId);

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "announcement.delete",
          targetEntity: "announcement",
          targetEntityId: deletedId,
          targetLabel: deletedTitle,
          metadata: announcementMetadata(deletedTitle),
        });
      }
    });
  },

  async list(
    institutionId: string,
    limit: number,
    offset: number,
  ) {
    const db = getDb();
    const result = await announcementRepository.listManage(db, institutionId, limit, offset);
    return {
      items: result.items.map((row) => toDetailResponse(row)),
      limit,
      offset,
      hasMore: result.hasMore,
    };
  },

  async getById(
    institutionId: string,
    announcementId: string,
  ) {
    const db = getDb();
    const row = await announcementRepository.findById(db, institutionId, announcementId);
    return toDetailResponse(row);
  },
};
