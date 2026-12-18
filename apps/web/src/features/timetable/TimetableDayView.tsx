import type { ScheduledSessionResponse } from "@education-template/shared";
import { useTranslation } from "react-i18next";
import { ScheduledSessionCard } from "./ScheduledSessionCard";

/**
 * Day view �?" accumulated sessions for a single civil date, rendered in API
 * order (date ASC, startTime ASC, id ASC). No independent re-sorting.
 * Supports 0 / scheduled / cancelled / >200 (via Load more).
 */
export function TimetableDayView({
  sessions,
  hasMore,
  isFetchingMore,
  onLoadMore,
  onSelect,
}: {
  sessions: ScheduledSessionResponse[];
  hasMore: boolean;
  isFetchingMore: boolean;
  onLoadMore: () => void;
  onSelect: (sessionId: string) => void;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  if (sessions.length === 0) {
    return <p className="text-sm text-gray-600">{t("empty.day")}</p>;
  }

  return (
    <div>
      <ul className="space-y-3">
        {sessions.map((session) => (
          <li key={session.id}>
            <ScheduledSessionCard session={session} onSelect={onSelect} />
          </li>
        ))}
      </ul>
      {hasMore ? (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={isFetchingMore}
          className="mt-4 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60"
        >
          {isFetchingMore ? t("empty.loadingMore") : t("empty.loadMore")}
        </button>
      ) : null}
    </div>
  );
}
