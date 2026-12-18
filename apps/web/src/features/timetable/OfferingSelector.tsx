import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useOfferingDiscovery } from "./use-timetable-discovery";
import {
  mapTimetableMutationError,
} from "./timetable-mutation-error-map";
import type { OfferingDiscoveryItem } from "@education-template/shared";

/**
 * Read-only offering selector used by the create/edit schedule form.
 *
 * Offers infinite pagination (page size 100, offset as page state) driven by
 * the manage gate. The selected offering is surfaced to the parent via
 * `onChange`; the selector itself is immutable/read-only (no offering editing
 * here). Cleared (reset) whenever the form offering changes.
 */
export function OfferingSelector({
  value,
  onChange,
  disabled,
  error,
}: {
  value: OfferingDiscoveryItem | null;
  onChange: (item: OfferingDiscoveryItem) => void;
  disabled?: boolean;
  error?: string | null;
}): React.JSX.Element {
  const { t } = useTranslation("timetable");
  const [q, setQ] = useState("");
  const query = useOfferingDiscovery(q);

  const offerings: OfferingDiscoveryItem[] =
    query.data?.pages.flatMap((p) => p.offerings) ?? [];
  const hasMore = query.hasNextPage ?? false;

  return (
    <div>
      <label htmlFor="offering-search" className="mb-1 block text-sm font-medium text-gray-700">
        {t("offeringSelect.label")}
      </label>
      <div className="relative">
        <input
          id="offering-search"
          type="search"
          dir="auto"
          value={q}
          disabled={disabled}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("offeringSelect.search")}
          className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm disabled:bg-gray-100"
        />
        <div
          className="mt-1 max-h-60 overflow-y-auto rounded-md border border-gray-200 bg-white shadow-sm"
          role="listbox"
          aria-label={t("offeringSelect.available")}
        >
          {query.isPending && !offerings.length ? (
            <div className="px-3 py-2 text-sm text-gray-500" aria-busy="true">
              {t("offeringSelect.loading")}
            </div>
          ) : query.isError ? (
            <div className="px-3 py-2 text-sm text-gray-600">
              {mapTimetableMutationError(query.error, "create")}
            </div>
          ) : offerings.length === 0 ? (
            <div className="px-3 py-2 text-sm text-gray-500">{t("offeringSelect.empty")}</div>
          ) : (
            <>
              {offerings.map((offering) => (
                <button
                  key={offering.subjectOfferingId}
                  type="button"
                  role="option"
                  aria-selected={
                    value?.subjectOfferingId === offering.subjectOfferingId
                  }
                  disabled={disabled}
                  onClick={() => onChange(offering)}
                  className={`block w-full px-3 py-2 text-start text-sm hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 ${
                    value?.subjectOfferingId === offering.subjectOfferingId
                      ? "bg-blue-50 font-medium text-blue-900"
                      : "text-gray-900"
                  }`}
                >
                  <span dir="auto" className="block">{offering.subject.name}</span>
                  <span className="block text-xs text-gray-500">
                    {offering.subject.code ? <><bdi dir="ltr">{offering.subject.code}</bdi>{" · "}</> : ""}
                    <bdi dir="auto">{offering.cohort.name}</bdi> · <bdi dir="auto">{offering.term.name}</bdi> ·{" "}
                    <bdi dir="auto">{offering.academicYear.name}</bdi>
                  </span>
                </button>
              ))}
              {hasMore ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void query.fetchNextPage()}
                  className="block w-full px-3 py-2 text-start text-sm text-blue-600 hover:bg-blue-50"
                >
                  {query.isFetchingNextPage ? t("offeringSelect.loadingMore") : t("offeringSelect.loadMore")}
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
      {error ? (
        <p className="mt-1 text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : null}
      {value ? (
        <p className="mt-2 text-sm text-gray-600">
          {t("offeringSelect.selected", {
            offering: `${value.subject.name} · ${value.cohort.name} · ${value.term.name}`,
          })}
        </p>
      ) : null}
    </div>
  );
}
