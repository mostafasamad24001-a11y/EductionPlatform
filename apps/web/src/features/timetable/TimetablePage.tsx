import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useTimetableReadGate } from "./timetable-gate";
import { useTimetableManageGate } from "./timetable-manage-gate";
import { useScheduledSessionsInfinite, flattenScheduledPages } from "./use-scheduled-sessions";
import { TimetableHeader } from "./TimetableHeader";
import { TimetableDayView } from "./TimetableDayView";
import { TimetableAgenda } from "./TimetableAgenda";
import { ScheduledSessionDetailDrawer } from "./ScheduledSessionDetailDrawer";
import { ScheduledSessionFormDrawer } from "./ScheduledSessionFormDrawer";
import { addDays, todayCivil, isValidCivilDate, startOfWeek, endOfWeek } from "./dates";
import { mapTimetableError } from "./timetable-error-map";
import { useInstitutionSettings } from "@/features/institution-settings/institution-settings";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";

type TimetableView = "day" | "agenda";

const VIEWS = new Set(["day", "agenda"]);

/** Canonicalize view + date from search params. Returns normal + whether the
 * URL needed canonicalization (so it can be replaced deterministically).
 *
 * `timezone` is the institution's IANA zone: an absent/invalid `date` defaults
 * to the TENANT's civil today, not the browser's. When the zone resolves after
 * first paint the recomputed today differs from what was written, `changed`
 * fires again and the URL self-corrects. */
function resolveViewState(
  rawView: string | null,
  rawDate: string | null,
  timezone: string,
): { view: TimetableView; date: string; changed: boolean } {
  const view: TimetableView = rawView && VIEWS.has(rawView)
    ? (rawView as TimetableView)
    : "day";
  const today = todayCivil(timezone);
  const date = rawDate && isValidCivilDate(rawDate) ? rawDate : today;
  const changed = view !== rawView || date !== rawDate;
  return { view, date, changed };
}

/**
 * Timetable content �?" scoped to the caller scope.
 * The parent keys this subtree by the caller scope so that local state
 * (the selected session id) resets synchronously on any scope change
 * (identity, membership, tenant, or manageScope). No stale detail frame.
 */
function TimetableContent({
  view,
  date,
  canManage,
  onViewChange,
  onNavigate,
}: {
  view: TimetableView;
  date: string;
  canManage: boolean;
  onViewChange: (view: TimetableView) => void;
  onNavigate: (view: TimetableView, date: string) => void;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  );
  const [creating, setCreating] = useState(false);
  const { settings } = useInstitutionSettings();

  // The agenda shows the institution's civil week (anchored on the selected
  // date), not a rolling seven days: `weekStartDay` is what makes a week a
  // week. The anchor itself stays in the URL untouched.
  const weekStart =
    view === "agenda" ? startOfWeek(date, settings.weekStartDay) : date;
  const weekEnd =
    view === "agenda" ? endOfWeek(date, settings.weekStartDay) : date;

  const baseFilters =
    view === "day"
      ? { date, limit: 200 as const }
      : { dateFrom: weekStart, dateTo: weekEnd, limit: 200 as const };

  const query = useScheduledSessionsInfinite(baseFilters);

  const sessions = flattenScheduledPages(query.data?.pages);
  const hasMore = query.hasNextPage ?? false;
  const isFetchingMore = query.isFetchingNextPage;

  return (
    <div className="timetable-stage">
      <TimetableHeader
        view={view}
        date={date}
        rangeStart={weekStart}
        rangeEnd={weekEnd}
        onViewChange={onViewChange}
        onPrevious={() =>
          onNavigate(
            view,
            view === "agenda" ? addDays(weekStart, -7) : addDays(date, -1),
          )
        }
        onNext={() =>
          onNavigate(
            view,
            view === "agenda" ? addDays(weekStart, 7) : addDays(date, 1),
          )
        }
        onToday={() => onNavigate(view, todayCivil(settings.timezone))}
        canManage={canManage}
        onNewSession={canManage ? () => setCreating(true) : undefined}
      />

      {query.isPending ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-lg border border-gray-200 bg-white"
            />
          ))}
        </div>
      ) : query.isError ? (
        <div className="rounded-lg border border-gray-200 bg-white p-6 text-center">
          <p className="text-sm text-gray-600">{mapTimetableError(query.error)}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-3 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
          >
            {t("page.retry")}
          </button>
        </div>
      ) : view === "day" ? (
        <TimetableDayView
          sessions={sessions}
          hasMore={hasMore}
          isFetchingMore={isFetchingMore}
          onLoadMore={() => void query.fetchNextPage()}
          onSelect={setSelectedSessionId}
        />
      ) : (
        <TimetableAgenda
          sessions={sessions}
          anchorDate={date}
          hasMore={hasMore}
          isFetchingMore={isFetchingMore}
          onLoadMore={() => void query.fetchNextPage()}
          onSelect={setSelectedSessionId}
          rangeStart={weekStart}
          rangeEnd={weekEnd}
        />
      )}

      {selectedSessionId ? (
        <ScheduledSessionDetailDrawer
          sessionId={selectedSessionId}
          onClose={() => setSelectedSessionId(null)}
        />
      ) : null}

      {creating ? (
        <ScheduledSessionFormDrawer
          anchorDate={date}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            setSelectedSessionId(null);
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * TimetablePage �?" owns canonical URL state, the current view/anchor date,
 * scope-safe child remount, the read gate, and loading/error/empty presentation.
 */
export function TimetablePage(): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const [searchParams, setSearchParams] = useSearchParams();
  const gate = useTimetableReadGate();
  const manageGate = useTimetableManageGate();
  const { settings, isPending } = useInstitutionSettings();

  const rawView = searchParams.get("view");
  const rawDate = searchParams.get("date");

  const { view, date, changed } = resolveViewState(
    rawView,
    rawDate,
    settings.timezone,
  );

  useEffect(() => {
    if (!changed) return;
    // Wait for the institution's timezone before pinning an absent date: the
    // UTC fallback would otherwise write the wrong civil day into the URL.
    if (isPending && !rawDate) return;
    const next = new URLSearchParams(searchParams);
    next.set("view", view);
    next.set("date", date);
    // Drop any obsolete timetable-owned params from a prior scheme.
    next.delete("rangeFrom");
    next.delete("rangeTo");
    setSearchParams(next, { replace: true });
  }, [changed, view, date, searchParams, setSearchParams, isPending, rawDate]);

  const handleViewChange = (nextView: TimetableView) => {
    const next = new URLSearchParams(searchParams);
    next.set("view", nextView);
    next.set("date", date);
    next.delete("rangeFrom");
    next.delete("rangeTo");
    setSearchParams(next);
  };

  const handleNavigate = (nextView: TimetableView, nextDate: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("view", nextView);
    next.set("date", nextDate);
    next.delete("rangeFrom");
    next.delete("rangeTo");
    setSearchParams(next);
  };

  const scopeKey = [
    gate.applicationUserId ?? "no-user",
    gate.institutionMembershipId ?? "no-membership",
    gate.institutionId ?? "no-institution",
    String(gate.manageScope),
  ].join(":");

  return (
    <div className="campus-page timetable-page">
      <AcademicPageHero icon="timetable" title={t("page.title")} description={t("page.description")} />
      <TimetableContent
        key={scopeKey}
        view={view}
        date={date}
        canManage={manageGate.canManage}
        onViewChange={handleViewChange}
        onNavigate={handleNavigate}
      />
    </div>
  );
}
