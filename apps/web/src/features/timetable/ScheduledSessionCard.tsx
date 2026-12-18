import type { ScheduledSessionResponse } from "@education-template/shared";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { formatCivilTime, formatNumber } from "@/features/localization/formatters";
import { ScheduledSessionStatusBadge } from "./ScheduledSessionStatusBadge";

/**
 * Compact, ID-safe teacher summary:
 * - 0 teachers => "Unassigned"
 * - 1 teacher  => displayName if present, else "Teacher"
 * - many       => "Name1, Name2, +N" (compact)
 * Never shows a membership UUID.
 */
export function summariseTeachers(
  session: ScheduledSessionResponse,
  labels: {
    teacher: string;
    unassigned: string;
    additional: (count: number) => string;
  } = {
    teacher: "Teacher",
    unassigned: "Unassigned",
    additional: (count) => `+${count}`,
  },
): string {
  const names = session.teachers
    .map((t) => t.displayName || labels.teacher)
    .filter(Boolean);
  if (names.length === 0) return labels.unassigned;
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return names.join(", ");
  return `${names[0]!}, ${names[1]!}, ${labels.additional(names.length - 2)}`;
}

/**
 * Read-only session card. Opens the detail drawer via onSelect.
 * Never renders session UUIDs, subjectOfferingId, or membership UUIDs.
 */
export function ScheduledSessionCard({
  session,
  onSelect,
  className = "",
  style,
}: {
  session: ScheduledSessionResponse;
  onSelect: (sessionId: string) => void;
  className?: string;
  style?: CSSProperties;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const teacherSummary = summariseTeachers(session, {
    teacher: t("card.teacher"),
    unassigned: t("card.unassigned"),
    additional: (count) => t("card.additionalTeachers", { count: formatNumber(count) }),
  });
  const cancelled = session.status === "cancelled";
  const statusLabel = cancelled ? t("status.cancelled") : t("status.scheduled");
  const formattedTime = `${formatCivilTime(session.startTime)} – ${formatCivilTime(session.endTime)}`;

  return (
    <button
      type="button"
      style={style}
      onClick={() => onSelect(session.id)}
      aria-label={t("card.ariaLabel", {
        subject: session.subject.name,
        time: formattedTime,
        status: statusLabel,
        location: session.room?.name ?? session.location
          ? t("card.ariaLocation", { location: session.room?.name ?? session.location })
          : "",
      })}
      className={`scheduled-session-card block w-full rounded-lg border border-gray-200 bg-white p-4 text-start shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 hover:border-blue-300 ${className} ${
        cancelled ? "opacity-80" : ""
      }`}
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-gray-900">
          <span dir="auto">{session.subject.name}</span>
          {session.subject.code ? (
            <span className="ms-2 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-600">
              <bdi dir="ltr">{session.subject.code}</bdi>
            </span>
          ) : null}
        </p>
        <ScheduledSessionStatusBadge status={session.status} />
      </div>
       <p dir="auto" className="mt-1 text-xs text-gray-500">
        {formattedTime}
      </p>
       <p dir="auto" className="mt-1 text-xs text-gray-600">{session.cohort.name}</p>
      <p className="mt-1 text-xs text-gray-500">
        <span className="font-medium text-gray-700">{t("card.teachers")}:</span>{" "}
         <bdi dir="auto">{teacherSummary}</bdi>
      </p>
      {session.location ? (
        <p className="mt-1 text-xs text-gray-500">
          <span className="font-medium text-gray-700">{t("card.location")}:</span>{" "}
           <bdi dir="auto">{session.location}</bdi>
        </p>
      ) : null}
       {session.room ? <p className="mt-1 text-xs text-gray-500"><span className="font-medium text-gray-700">{t("card.room")}:</span> <bdi dir="auto">{session.room.name}</bdi></p> : null}
       {session.sessionType ? <p className="mt-1 text-xs text-gray-500"><span className="font-medium text-gray-700">{t("card.type")}:</span> <bdi dir="auto">{session.sessionType.name}{session.sessionType.status === "archived" ? ` ${t("card.archived")}` : ""}</bdi></p> : null}
    </button>
  );
}
