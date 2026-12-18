import { useTranslation } from "react-i18next";
import { todayCivil } from "@/features/timetable/dates";
import { useScheduledSessionsForDate } from "@/features/timetable/use-scheduled-sessions-for-date";

/**
 * TodaySessionsCard — shows up to 5 sessions for today.
 * Visible when timetable.read is granted.
 */
export function TodaySessionsCard(): React.JSX.Element {
  const { t } = useTranslation("dashboard");
  const date = todayCivil();
  const { data, isLoading, isError } = useScheduledSessionsForDate(date, 5);

  if (isLoading) {
    return (
      <div className="min-h-40 rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-gray-800">
          {t("sessions.title")}
        </h3>
        <div aria-hidden="true" className="mt-4 space-y-2">
          <div className="h-3 w-3/4 animate-pulse rounded-full bg-gray-200" />
          <div className="h-3 w-1/2 animate-pulse rounded-full bg-gray-200" />
        </div>
        <p className="mt-3 text-xs text-gray-500">{t("loading")}</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-40 rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm">
        <h3 className="text-base font-semibold text-gray-800">
          {t("sessions.title")}
        </h3>
        <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{t("error")}</p>
      </div>
    );
  }

  const sessions = data?.scheduledSessions ?? [];

  return (
    <div className="min-h-40 rounded-[1.5rem] border border-gray-200 bg-gray-50 p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-gray-800">{t("sessions.title")}</h3>
        <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-xl bg-gray-100 text-xs font-semibold text-[var(--institution-brand-primary)]">02</span>
      </div>
      {sessions.length === 0 ? (
        <p className="rounded-xl bg-gray-100 px-4 py-3 text-sm leading-6 text-gray-600">{t("sessions.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-xl bg-gray-100 px-3 py-3 text-sm">
              <span dir="ltr" className="shrink-0 rounded-lg bg-gray-200 px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-[var(--institution-brand-primary)]">{s.startTime.slice(11, 16)}</span>
              <span dir="auto" className="min-w-0 flex-1 truncate font-medium text-gray-800">{s.subject?.name ?? t("subject.unknown")}</span>
              {s.status === "cancelled" && (
                <span className="text-xs font-medium text-red-700">
                  {t("cancelled")}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
