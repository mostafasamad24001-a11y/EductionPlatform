import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useStaffSupportCases, useStaffSupportCounts } from "./use-support";
import type { SupportListQuery } from "./support-keys";
import { SupportStatusBadge } from "./SupportStatusBadge";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import type { SupportQueueCounts } from "@education-template/shared";

const STATUS_TABS = ["", "open", "in_progress", "resolved", "closed"] as const;
const DATE_FIELDS = ["created", "activity"] as const;
const SORT_OPTIONS = [
  "lastActivity:desc",
  "lastActivity:asc",
  "createdAt:desc",
  "createdAt:asc",
] as const;
const SORT_OPTION_LABEL_KEYS = {
  "lastActivity:desc": "manage.sortOptions.lastActivity.desc",
  "lastActivity:asc": "manage.sortOptions.lastActivity.asc",
  "createdAt:desc": "manage.sortOptions.createdAt.desc",
  "createdAt:asc": "manage.sortOptions.createdAt.asc",
} as const;

/**
 * A search term that IS a case number (optionally SC-prefixed, 1-12 digits)
 * is sent as `caseNumber` so the server can normalize and match exactly;
 * everything else goes through the subject `q` filter.
 */
const CASE_NUMBER_SHAPE = /^(?:sc[-\s]?)?\d{1,12}$/i;

const PAGE_SIZE = 20;

function isoStartOfDay(date: string): string {
  return `${date}T00:00:00.000Z`;
}

function isoEndOfDay(date: string): string {
  return `${date}T23:59:59.999Z`;
}

/** Staff plane — institution-wide queue (`/admin/support`). */
export function SupportManageListPage() {
  const { t } = useTranslation("support");
  const { formatDate } = useInstitutionDateFormatters();
  const [status, setStatus] = useState<string>("");
  const [sort, setSort] = useState<string>(SORT_OPTIONS[0]);
  const [dateField, setDateField] = useState<string>(DATE_FIELDS[0]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const counts = useStaffSupportCounts();

  const query = useMemo<SupportListQuery>(() => {
    const [sortBy, sortOrder] = sort.split(":");
    const next: SupportListQuery = {
      limit: PAGE_SIZE,
      offset,
      sortBy,
      sortOrder,
    };
    if (status) next.status = status;
    const trimmed = appliedSearch.trim();
    if (trimmed) {
      if (CASE_NUMBER_SHAPE.test(trimmed)) next.caseNumber = trimmed;
      else next.q = trimmed;
    }
    if (dateFrom) {
      const key = dateField === "created" ? "createdFrom" : "activityFrom";
      next[key] = isoStartOfDay(dateFrom);
    }
    if (dateTo) {
      const key = dateField === "created" ? "createdTo" : "activityTo";
      next[key] = isoEndOfDay(dateTo);
    }
    return next;
  }, [offset, status, appliedSearch, sort, dateField, dateFrom, dateTo]);

  const { data, isLoading, isError } = useStaffSupportCases(query);

  const resetPaging = (): void => setOffset(0);
  const tabCount = (key: string): number | undefined => {
    if (!counts.data) return undefined;
    if (key === "") return counts.data.total;
    return counts.data[key as keyof Omit<SupportQueueCounts, "total">];
  };

  const submitSearch = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setAppliedSearch(searchDraft);
    resetPaging();
  };

  const clearSearch = (): void => {
    setSearchDraft("");
    setAppliedSearch("");
    resetPaging();
  };

  if (isLoading && !data) {
    return <p>{t("list.loadMore")}...</p>;
  }

  if (isError && !data) {
    return <p role="alert">{t("errors.load")}</p>;
  }

  const items = data?.items ?? [];
  const hasMore = data?.hasMore ?? false;

  return (
    <div className="campus-page batch3-page batch3-support-queue">
      <header className="batch3-support-queue-heading">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t("manage.queueTitle")}</h1>
        </div>
        {counts.data && <p className="batch3-queue-total">{counts.data.total}</p>}
      </header>

      {/* Status tabs — counts computed server-side with queue authorization. */}
      <div
        className="batch3-segmented mt-3 flex flex-wrap gap-2"
        role="tablist"
        aria-label={t("manage.filterStatus")}
      >
        {STATUS_TABS.map((tab) => {
          const count = tabCount(tab);
          return (
            <button
              key={tab || "all"}
              type="button"
              role="tab"
              aria-selected={status === tab}
              className={`border px-3 py-1 text-sm ${
                status === tab
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
              onClick={() => {
                setStatus(tab);
                resetPaging();
              }}
            >
              {tab === "" ? t("manage.allStatuses") : t(`status.${tab}`)}
              {count !== undefined && (
                <span className="ms-1 rounded bg-black/10 px-1.5 text-xs">{count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Search — applied on submit (never per-keystroke). */}
      <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={submitSearch}>
        <input
          type="search"
          dir="auto"
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
          placeholder={t("manage.searchPlaceholder")}
          aria-label={t("manage.search")}
          className="w-64 rounded-md border border-gray-300 px-2 py-1.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          {t("manage.searchSubmit")}
        </button>
        {appliedSearch && (
          <button
            type="button"
            className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            onClick={clearSearch}
          >
            {t("manage.clear")}
          </button>
        )}

        <label className="ms-auto flex items-center gap-2 text-sm text-gray-700">
          {t("manage.sortBy")}
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              resetPaging();
            }}
            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {t(SORT_OPTION_LABEL_KEYS[option])}
              </option>
            ))}
          </select>
        </label>
      </form>

      {/* Date window — one chosen date column, inclusive bounds. */}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-700">
        <label className="flex items-center gap-2">
          {t("manage.dateField")}
          <select
            value={dateField}
            onChange={(e) => setDateField(e.target.value)}
            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
          >
            {DATE_FIELDS.map((field) => (
              <option key={field} value={field}>
                {t(`manage.dateFields.${field}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {t("manage.dateFrom")}
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              resetPaging();
            }}
            className="rounded-md border border-gray-300 px-2 py-1 text-sm"
          />
        </label>
        <label className="flex items-center gap-2">
          {t("manage.dateTo")}
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              resetPaging();
            }}
            className="rounded-md border border-gray-300 px-2 py-1 text-sm"
          />
        </label>
      </div>

      {items.length === 0 ? (
        <p className="mt-4 text-gray-500">{t("manage.empty")}</p>
      ) : (
        <div className="mt-4 space-y-3">
          {items.map((item) => (
            <Link
              key={item.id}
              to={`/admin/support/${item.id}`}
              className="campus-record batch3-support-record block rounded-md border border-gray-200 bg-white p-4 shadow-sm hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-gray-400">{item.caseNumber}</p>
                  <h2 className="mt-0.5 truncate text-base font-semibold text-gray-900">
                    {item.subject}
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    {t("manage.requester")}: {item.requester.displayName}
                  </p>
                </div>
                <SupportStatusBadge status={item.status} />
              </div>
              <div className="mt-2 flex items-center gap-4 text-xs text-gray-400">
                <span>
                  {t("list.updated")}: {formatDate(item.lastActivityAt)}
                </span>
              </div>
            </Link>
          ))}
          {hasMore && (
            <button
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
              className="w-full rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              {t("list.loadMore")}
            </button>
          )}
        </div>
      )}

      {isError && data && <p role="alert">{t("errors.load")}</p>}
    </div>
  );
}
