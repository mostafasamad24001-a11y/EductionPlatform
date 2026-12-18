import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatNumber } from "@/features/localization/formatters";
import { useTeacherBrowse } from "./use-timetable-discovery";
import { flattenTeacherPages } from "./use-timetable-discovery";
import { mapTimetableMutationError } from "./timetable-mutation-error-map";
import type { TeacherDiscoveryItem } from "@education-template/shared";

const MAX_TEACHERS = 10;

/**
 * Multi-select of eligible teachers (browse = display-name search, max 10).
 *
 * The selection is a SET of membership IDs. Historical teachers (IDs from the
 * original session that are no longer browseable/eligible) are shown separately
 * and retained in the selection until explicitly removed — they are never
 * silently dropped just because they no longer appear in browse.
 *
 * The underlying browse query resets (new key) every time `subjectOfferingId`
 * changes, so no stale-teacher cross-offering bleed is possible.
 */
export function TeacherMultiSelect({
  subjectOfferingId,
  value,
  onChange,
  disabled,
  historicalIds = [],
  knownTeachers = [],
  error,
}: {
  subjectOfferingId: string;
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  historicalIds?: string[];
  knownTeachers?: TeacherDiscoveryItem[];
  error?: string | null;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const [q, setQ] = useState("");
  const query = useTeacherBrowse(subjectOfferingId, q);
  const teachers = flattenTeacherPages(query.data?.pages);
  const hasMore = query.hasNextPage ?? false;

  const selected = new Set(value);
  const historical = new Set(historicalIds);
  const teacherById = new Map(
    [...knownTeachers, ...teachers].map((teacher) => [teacher.membershipId, teacher]),
  );

  const toggle = (id: string) => {
    const next = selected.has(id)
      ? value.filter((v) => v !== id)
      : value.length >= MAX_TEACHERS
        ? value
        : [...value, id];
    onChange(next);
  };

  return (
    <div>
      <label
        htmlFor="teacher-search"
        className="mb-1 block text-sm font-medium text-gray-700"
      >
        {t("teacherSelect.label")} <span className="font-normal text-gray-500">{t("teacherSelect.max", { count: formatNumber(MAX_TEACHERS) })}</span>
      </label>

      {value.length > 0 ? (
        <div className="mb-2">
          <p className="mb-1 text-xs font-medium text-gray-500">
            {t("teacherSelect.assigned")}
          </p>
          <div className="flex flex-wrap gap-1">
            {value.map((id) => {
              const teacher = teacherById.get(id);
              const label = teacher?.displayName || t("teacherSelect.teacherFallback");
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800"
                >
                  {label}
                  {historical.has(id) ? (
                    <span className="font-normal text-gray-500">{t("teacherSelect.historical")}</span>
                  ) : null}
                  <button
                    type="button"
                    aria-label={t("teacherSelect.remove", { name: label })}
                    disabled={disabled}
                    onClick={() => toggle(id)}
                    className="text-blue-600 hover:text-blue-900"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      ) : null}

      <input
        id="teacher-search"
        type="search"
        dir="auto"
        value={q}
        disabled={disabled}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("teacherSelect.search")}
        className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
      />
      <div
        className="mt-1 max-h-56 overflow-y-auto rounded-md border border-gray-200 bg-white shadow-sm"
        role="listbox"
        aria-label={t("teacherSelect.listLabel")}
        aria-multiselectable="true"
      >
        {query.isPending && !teachers.length ? (
          <div className="px-3 py-2 text-sm text-gray-500" aria-busy="true">
            {t("teacherSelect.loading")}
          </div>
        ) : query.isError ? (
          <div className="px-3 py-2 text-sm text-gray-600">
            {mapTimetableMutationError(query.error, "update")}
          </div>
        ) : teachers.length === 0 ? (
          <div className="px-3 py-2 text-sm text-gray-500">{t("teacherSelect.empty")}</div>
        ) : (
          <>
            {teachers.map((teacher) => (
              <label
                key={teacher.membershipId}
                className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-blue-50"
              >
                <input
                  type="checkbox"
                  checked={selected.has(teacher.membershipId)}
                  disabled={disabled}
                  onChange={() => toggle(teacher.membershipId)}
                  className="rounded border-gray-300 text-blue-600"
                />
                <span dir="auto" className="text-gray-900">
                  {teacher.displayName || t("teacherSelect.unnamed")}
                </span>
              </label>
            ))}
            {hasMore ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => void query.fetchNextPage()}
                className="block w-full px-3 py-2 text-start text-sm text-blue-600 hover:bg-blue-50"
              >
                {query.isFetchingNextPage ? t("teacherSelect.loadingMore") : t("teacherSelect.loadMore")}
              </button>
            ) : null}
          </>
        )}
      </div>
      {error ? (
        <p className="mt-1 text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
