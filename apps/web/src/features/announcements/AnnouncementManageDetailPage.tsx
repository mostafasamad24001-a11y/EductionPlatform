import { useNavigate, useParams, Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useAnnouncementDetail } from "./use-announcements";
import {
  usePublishAnnouncement,
  useArchiveAnnouncement,
  useDeleteAnnouncement,
} from "./use-announcement-management";
import { AnnouncementStatusBadge } from "./AnnouncementStatusBadge";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";

export function AnnouncementManageDetailPage() {
  const { t } = useTranslation("announcements");
  const { formatDate } = useInstitutionDateFormatters();
  const navigate = useNavigate();
  const { announcementId } = useParams<{ announcementId: string }>();
  const { data, isLoading, isError } = useAnnouncementDetail(announcementId ?? null);
  const publishAnnouncement = usePublishAnnouncement();
  const archiveAnnouncement = useArchiveAnnouncement();
  const deleteAnnouncement = useDeleteAnnouncement();

  if (isLoading) {
    return <p>{t("list.loadMore")}...</p>;
  }

  if (isError || !data) {
    return <p role="alert">{t("detail.notFound")}</p>;
  }

  const handlePublish = () => {
    if (window.confirm(t("publish.confirm"))) {
      publishAnnouncement.mutate(data.id);
    }
  };

  const handleArchive = () => {
    if (window.confirm(t("archive.confirm"))) {
      archiveAnnouncement.mutate(data.id);
    }
  };

  const handleDelete = () => {
    if (window.confirm(t("delete.confirm"))) {
      deleteAnnouncement.mutate(data.id, {
        onSuccess: () => navigate("/academic/announcements/manage"),
      });
    }
  };

  return (
    <div>
      <Link to="/academic/announcements/manage" className="text-sm text-blue-600 hover:underline">
        <span aria-hidden="true" className="directional-arrow">&larr;</span>{" "}{t("manage.title")}
      </Link>
      <div className="mt-4 flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 dir="auto" className="text-2xl font-bold text-gray-900">{data.title}</h1>
          <div className="mt-2 flex items-center gap-3">
            <AnnouncementStatusBadge status={data.status} />
            <span className="text-sm text-gray-500">
              <bdi dir="auto">{data.author.firstName} {data.author.lastName}</bdi>
            </span>
            <time className="text-sm text-gray-400">
              {formatDate(data.createdAt)}
            </time>
          </div>
        </div>
        <div className="flex gap-2">
          {data.status === "draft" && (
            <>
              <Link
                to={`/academic/announcements/manage/${data.id}/edit`}
                className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                {t("edit.title")}
              </Link>
              <button
                onClick={handlePublish}
                disabled={publishAnnouncement.isPending}
                className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
              >
                {publishAnnouncement.isPending ? "..." : t("publish.confirm")}
              </button>
              <button
                onClick={handleDelete}
                disabled={deleteAnnouncement.isPending}
                className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleteAnnouncement.isPending ? "..." : t("delete.confirm")}
              </button>
            </>
          )}
          {data.status === "published" && (
            <button
              onClick={handleArchive}
              disabled={archiveAnnouncement.isPending}
              className="rounded-md bg-yellow-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-yellow-700 disabled:opacity-50"
            >
              {archiveAnnouncement.isPending ? "..." : t("archive.confirm")}
            </button>
          )}
        </div>
      </div>
      <div dir="auto" className="mt-6 whitespace-pre-wrap text-gray-700">{data.body}</div>
    </div>
  );
}
