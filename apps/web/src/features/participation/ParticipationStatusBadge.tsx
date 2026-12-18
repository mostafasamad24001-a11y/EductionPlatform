import { useTranslation } from "react-i18next";

/**
 * ParticipationStatusBadge — renders "active" | "completed" | "withdrawn".
 * Text + color styling — color is never the sole signal (accessibility).
 */
export function ParticipationStatusBadge({
  status,
}: {
  status: "active" | "completed" | "withdrawn";
}): React.JSX.Element {
  const { t } = useTranslation("participation");
  const styles = {
    active: "bg-green-100 text-green-800 border-green-200",
    completed: "bg-blue-100 text-blue-800 border-blue-200",
    withdrawn: "bg-gray-100 text-gray-700 border-gray-300",
  } as const;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {t(`status.${status}`)}
    </span>
  );
}
