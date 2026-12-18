import { useTranslation } from "react-i18next";

interface ContentStatusBadgeProps {
  value: string;
}

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-yellow-100 text-yellow-800",
  published: "bg-green-100 text-green-800",
  archived: "bg-gray-100 text-gray-800",
};

export function ContentStatusBadge({ value }: ContentStatusBadgeProps) {
  const { t } = useTranslation("content");
  const style = STATUS_STYLES[value] ?? "bg-gray-100 text-gray-800";
  const label =
    value === "draft"
      ? t("status.draft")
      : value === "published"
        ? t("status.published")
        : value === "archived"
          ? t("status.archived")
        : value.charAt(0).toUpperCase() + value.slice(1);
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${style}`}>
      {label}
    </span>
  );
}
