import { useTranslation } from "react-i18next";

export function AssignmentStatusBadge({ value }: { value: string }) {
  const { t } = useTranslation("assignments");
  const label =
    value === "draft"
      ? t("status.draft")
      : value === "published"
        ? t("status.published")
        : value === "archived"
          ? t("status.archived")
          : value === "not_open"
            ? t("availability.not_open")
            : value === "open"
              ? t("availability.open")
              : value === "closed"
                ? t("availability.closed")
                : t("status.unknown");
  return <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">{label}</span>;
}
