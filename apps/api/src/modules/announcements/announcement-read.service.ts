import { getDb } from "../../lib/db/database.js";
import { announcementRepository } from "./announcement.repository.js";
import { AnnouncementNotFoundError } from "./announcement-errors.js";
import type { AnnouncementDetail } from "@education-template/shared";
import type { AnnouncementAudience } from "./announcement-audience.js";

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

export const announcementReadService = {
  async list(
    institutionId: string,
    limit: number,
    offset: number,
    visibleAudiences: readonly AnnouncementAudience[] = ["all"],
  ) {
    const db = getDb();
    const result = await announcementRepository.listPublished(
      db,
      institutionId,
      visibleAudiences,
      limit,
      offset,
    );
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
    visibleAudiences: readonly AnnouncementAudience[] = ["all"],
  ) {
    const db = getDb();
    const row = await announcementRepository.findById(
      db,
      institutionId,
      announcementId,
      visibleAudiences,
    );
    if (!row || row.status !== "published") throw new AnnouncementNotFoundError();
    return toDetailResponse(row);
  },
};
