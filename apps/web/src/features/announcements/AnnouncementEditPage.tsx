import { useNavigate, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useAnnouncementDetail } from "./use-announcements";
import { useUpdateAnnouncement } from "./use-announcement-management";
import { AnnouncementEditorForm } from "./AnnouncementEditorForm";
import { resolveSubmitError } from "@/lib/forms";

export function AnnouncementEditPage() {
  const { t } = useTranslation("announcements");
  const navigate = useNavigate();
  const { announcementId } = useParams<{ announcementId: string }>();
  const { data, isLoading, isError } = useAnnouncementDetail(announcementId ?? null);
  const updateAnnouncement = useUpdateAnnouncement();

  const resolution = updateAnnouncement.error
    ? resolveSubmitError(updateAnnouncement.error, ["title", "body", "visibility"])
    : null;

  if (isLoading) {
    return <p>{t("list.loadMore")}...</p>;
  }

  if (isError || !data) {
    return <p role="alert">{t("detail.notFound")}</p>;
  }

  const handleSubmit = (title: string, body: string, visibility: "all" | "students" | "teachers" | "parents") => {
    updateAnnouncement.mutate(
      { id: data.id, body: { title, body, visibility } },
      {
        onSuccess: () => {
          navigate(`/academic/announcements/manage/${data.id}`);
        },
      },
    );
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">{t("edit.title")}</h1>
      <div className="mt-4">
        <AnnouncementEditorForm
          initialTitle={data.title}
          initialBody={data.body}
          initialVisibility={data.visibility}
          onSubmit={handleSubmit}
          onCancel={() => navigate(`/academic/announcements/manage/${data.id}`)}
          isPending={updateAnnouncement.isPending}
          submitLabel={t("edit.save")}
          serverError={resolution?.kind === "form" ? resolution.message : null}
          serverFieldErrors={resolution?.kind === "fields" ? resolution.fieldErrors : undefined}
        />
      </div>
    </div>
  );
}
