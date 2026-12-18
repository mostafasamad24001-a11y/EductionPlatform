import { useTranslation } from "react-i18next";

/**
 * ScheduledSessionStatusBadge �?" renders "scheduled" | "cancelled".
 * Text + color �?" color is never the sole indicator (accessibility).
 */
export function ScheduledSessionStatusBadge({
  status,
}: {
  status: "scheduled" | "cancelled";
}): React.JSX.Element {
  const { t } = useTranslation("timetable");

  const styles = {
    scheduled: "bg-green-100 text-green-800 border-green-200",
    cancelled: "bg-gray-100 text-gray-700 border-gray-300",
  } as const;

  const label = t(`status.${status}`);

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {label}
    </span>
  );
}
