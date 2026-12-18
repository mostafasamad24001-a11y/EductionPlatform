import { useTranslation } from "react-i18next";
import type { AcademicYearResponse } from "@education-template/shared";

/**
 * AcademicStatusBadge — status communicated by TEXT plus color styling.
 * Color is never the sole signal (accessibility requirement).
 *
 * Only statuses actually used by structural academic resources:
 * active | archived.
 */
export function AcademicStatusBadge({
  status,
}: {
  status: AcademicYearResponse["status"];
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  const styles =
    status === "active"
      ? "bg-green-100 text-green-800 border-green-200"
      : "bg-gray-100 text-gray-700 border-gray-300";

  const label = status === "active" ? t("status.active") : t("status.archived");

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${styles}`}
    >
      {label}
    </span>
  );
}
