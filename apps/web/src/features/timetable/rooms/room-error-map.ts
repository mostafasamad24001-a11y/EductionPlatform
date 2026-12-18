import { ApiClientError } from "@/lib/api-client";
import i18n from "@/features/localization/i18n";

export function mapRoomError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.code === "ROOM_NAME_DUPLICATE") return i18n.t("timetable:rooms.errors.duplicateName");
    if (error.code === "ROOM_CODE_DUPLICATE") return i18n.t("timetable:rooms.errors.duplicateCode");
    if (error.code === "ROOM_NOT_FOUND") return i18n.t("timetable:rooms.errors.notFound");
  }
  return i18n.t("timetable:rooms.errors.saveFailed");
}
