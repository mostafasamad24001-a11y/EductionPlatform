import { useTranslation } from "react-i18next";
import type { SupportCaseStatus } from "@education-template/shared";

const STATUS_STYLES: Record<SupportCaseStatus, string> = {
  open: "bg-amber-100 text-amber-800",
  in_progress: "bg-blue-100 text-blue-800",
  resolved: "bg-green-100 text-green-800",
  closed: "bg-gray-200 text-gray-600",
};

export function SupportStatusBadge({ status }: { status: SupportCaseStatus }) {
  const { t } = useTranslation("support");
  return (
    <span
      className={`inline-block shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}
    >
      {t(`status.${status}`)}
    </span>
  );
}
