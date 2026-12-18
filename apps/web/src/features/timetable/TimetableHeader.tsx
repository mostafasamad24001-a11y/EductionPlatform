import { addDays } from "./dates";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { formatCivilDate, formatCivilDateWithWeekday } from "@/features/localization/formatters";

/**
 * Timetable header �?" view toggle, date/range label, Previous/Today/Next.
 * All controls are native buttons with explicit, view-appropriate aria-labels.
 */
export function TimetableHeader({
  view,
  date,
  rangeStart,
  rangeEnd,
  onViewChange,
  onPrevious,
  onNext,
  onToday,
  canManage,
  onNewSession,
}: {
  view: "day" | "agenda";
  date: string;
  /**
   * Institution week bounds for agenda view. Omitted, they fall back to the
   * legacy rolling window (`date` .. `date + 6`) so a caller that has not yet
   * been wired to `weekStartDay` keeps rendering exactly what it used to.
   */
  rangeStart?: string;
  rangeEnd?: string;
  onViewChange: (view: "day" | "agenda") => void;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  /** When true AND onNewSession provided, show the New Session action. */
  canManage?: boolean;
  onNewSession?: () => void;
}): React.JSX.Element {
  const { t, i18n } = useTranslation("timetable");
  const locale = i18n.resolvedLanguage === "ar" ? "ar" : "en";
  const showNew = Boolean(canManage && onNewSession);
  const agendaStart = rangeStart ?? date;
  const agendaEnd = rangeEnd ?? addDays(date, 6);
  const rangeLabel =
    view === "agenda"
      ? `${formatCivilDate(agendaStart, locale)} – ${formatCivilDate(agendaEnd, locale)}`
      : formatCivilDateWithWeekday(date, locale);
  const prevLabel = view === "agenda" ? t("header.previousDays") : t("header.previousDay");
  const nextLabel = view === "agenda" ? t("header.nextDays") : t("header.nextDay");

  return (
    <div className="timetable-toolbar mb-4 flex min-w-0 flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex w-fit max-w-full items-center gap-1 rounded-md border border-gray-200 bg-white p-0.5">
        <button
          type="button"
          aria-pressed={view === "day"}
          onClick={() => onViewChange("day")}
          className={`rounded px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${
            view === "day"
              ? "bg-blue-600 text-white"
              : "text-gray-700 hover:bg-gray-100"
          }`}
        >
          {t("header.day")}
        </button>
        <button
          type="button"
          aria-pressed={view === "agenda"}
          onClick={() => onViewChange("agenda")}
          className={`rounded px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${
            view === "agenda"
              ? "bg-blue-600 text-white"
              : "text-gray-700 hover:bg-gray-100"
          }`}
        >
          {t("header.agenda")}
        </button>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onToday}
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          {t("header.today")}
        </button>
        <button
          type="button"
          aria-label={prevLabel}
          onClick={onPrevious}
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <span aria-hidden="true" className="directional-arrow">←</span>
        </button>
        <span className="min-w-0 flex-1 text-center text-sm font-semibold text-gray-900">
          {rangeLabel}
        </span>
        <button
          type="button"
          aria-label={nextLabel}
          onClick={onNext}
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <span aria-hidden="true" className="directional-arrow">→</span>
        </button>
      </div>

      {showNew ? (
        <div className="flex min-w-0 flex-wrap gap-2"><Link to="/timetable/rooms" className="rounded-md border border-blue-600 px-3 py-1.5 text-sm text-blue-700">{t("rooms.title")}</Link><Link to="/timetable/session-types" className="rounded-md border border-blue-600 px-3 py-1.5 text-sm text-blue-700">{t("sessionTypes.title")}</Link><Link to="/timetable/recurrences" className="rounded-md border border-blue-600 px-3 py-1.5 text-sm text-blue-700">{t("navigation.recurrences")}</Link><button
          type="button"
          onClick={onNewSession}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          {t("header.newSession")}
        </button></div>
      ) : null}
    </div>
  );
}
