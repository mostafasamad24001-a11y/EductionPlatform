import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useCreateAnnouncement } from "./use-announcement-management";
import { AnnouncementEditorForm } from "./AnnouncementEditorForm";
import { resolveSubmitError } from "@/lib/forms";

export function AnnouncementCreatePage() {
  const { t } = useTranslation("announcements");
  const navigate = useNavigate();
  const createAnnouncement = useCreateAnnouncement();

  const resolution = createAnnouncement.error
    ? resolveSubmitError(createAnnouncement.error, ["title", "body", "visibility"])
    : null;

  const handleSubmit = (
    title: string,
    body: string,
    visibility: "all" | "students" | "teachers" | "parents",
  ) => {
    createAnnouncement.mutate(
      { title, body, visibility },
      {
        onSuccess: (data) => {
          navigate(`/academic/announcements/manage/${data.id}`);
        },
      },
    );
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">{t("create.title")}</h1>
      <div className="mt-4">
        <AnnouncementEditorForm
          onSubmit={handleSubmit}
          onCancel={() => navigate("/academic/announcements/manage")}
          isPending={createAnnouncement.isPending}
          submitLabel={t("create.submit")}
          serverError={resolution?.kind === "form" ? resolution.message : null}
          serverFieldErrors={resolution?.kind === "fields" ? resolution.fieldErrors : undefined}
        />
      </div>
    </div>
  );
}
