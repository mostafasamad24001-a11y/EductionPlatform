import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import type { InstitutionSortBy, InstitutionSortDirection, PlatformInstitutionItem } from "@education-template/shared";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { usePlatformInstitutions } from "./use-platform-institutions";
import { CreateInstitutionDialog } from "./CreateInstitutionDialog";
import {
  LifecycleInstitutionDialog,
  type LifecycleDialogAction,
} from "./LifecycleInstitutionDialog";
import { PlatformPageHeader } from "./PlatformPageHeader";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

type InstitutionStatusFilter = "" | "active" | "suspended" | "archived";

const STATUS_VALUES: readonly string[] = ["active", "suspended", "archived"];
const SORT_BY_VALUES: readonly string[] = [
  "name",
  "slug",
  "status",
  "createdAt",
  "updatedAt",
];
const SORT_DIRECTION_VALUES: readonly string[] = ["asc", "desc"];

function normalizeStatus(value: string | null): InstitutionStatusFilter {
  return value && STATUS_VALUES.includes(value)
    ? (value as InstitutionStatusFilter)
    : "";
}

function normalizeSortBy(value: string | null): InstitutionSortBy {
  return value && SORT_BY_VALUES.includes(value)
    ? (value as InstitutionSortBy)
    : "createdAt";
}

function normalizeSortDirection(value: string | null): InstitutionSortDirection {
  return value && SORT_DIRECTION_VALUES.includes(value)
    ? (value as InstitutionSortDirection)
    : "desc";
}

function normalizeOffset(value: string | null): number {
  const parsed = Number(value ?? "0");
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

interface LifecycleTarget {
  institution: PlatformInstitutionItem;
  action: LifecycleDialogAction;
}

/** Lifecycle actions reachable from a given status (server mirrors this). */
function lifecycleActionsFor(
  status: PlatformInstitutionItem["status"],
): LifecycleDialogAction[] {
  if (status === "active") return ["suspend", "archive"];
  if (status === "suspended") return ["reactivate", "archive"];
  return [];
}

/**
 * Platform institution inventory (plan §23, Phase 3 — Prompts 3 + 4).
 *
 * URL-backed filter state: `status`, `search`, `sortBy`, `sortDirection` and
 * `offset` live in the query string (`replace: true` — no history spam), so a
 * filtered view is shareable and survives reload/back. Invalid values are
 * normalized to the defaults instead of producing a 400. The search input is
 * debounced before it reaches the URL; any filter change resets `offset`.
 * Row click goes to the frozen detail route `/platform/institutions/:id`.
 */
export function PlatformInstitutionsPage(): React.JSX.Element {
  const { t } = useTranslation("platform-admin");
  const [searchParams, setSearchParams] = useSearchParams();

  const status = normalizeStatus(searchParams.get("status"));
  const search = searchParams.get("search") ?? "";
  const sortBy = normalizeSortBy(searchParams.get("sortBy"));
  const sortDirection = normalizeSortDirection(searchParams.get("sortDirection"));
  const offset = normalizeOffset(searchParams.get("offset"));

  const [searchDraft, setSearchDraft] = useState(search);
  const debouncedSearch = useDebouncedValue(searchDraft, SEARCH_DEBOUNCE_MS);

  const [createOpen, setCreateOpen] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] =
    useState<LifecycleTarget | null>(null);

  function updateParams(
    updates: Record<string, string | null>,
    options?: { resetOffset?: boolean },
  ): void {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    if (options?.resetOffset) next.delete("offset");
    setSearchParams(next, { replace: true });
  }

  // Debounced search → URL (once the input settles).
  useEffect(() => {
    if (debouncedSearch !== search) {
      updateParams({ search: debouncedSearch }, { resetOffset: true });
    }
  }, [debouncedSearch, search]);

  const filters = useMemo(
    () => ({
      ...(status ? { status } : {}),
      ...(search ? { search } : {}),
      sortBy,
      sortDirection,
      limit: PAGE_SIZE,
      offset,
    }),
    [status, search, sortBy, sortDirection, offset],
  );
  const query = usePlatformInstitutions(filters);
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  function changeStatus(next: InstitutionStatusFilter): void {
    updateParams({ status: next }, { resetOffset: true });
  }

  function changeSortBy(next: string): void {
    updateParams({ sortBy: next }, { resetOffset: true });
  }

  function changeSortDirection(next: string): void {
    updateParams({ sortDirection: next }, { resetOffset: true });
  }

  function changeOffset(next: number): void {
    updateParams({ offset: next > 0 ? String(next) : null });
  }

  function openLifecycle(
    institution: PlatformInstitutionItem,
    action: LifecycleDialogAction,
  ): void {
    setLifecycleTarget({ institution, action });
  }

  return (
    <div className="space-y-4" data-testid="platform-institutions-page">
      <PlatformPageHeader
        title={t("institutions.title")}
        description={t("institutions.subtitle")}
        breadcrumbs={[
          { label: t("overview.breadcrumbs.platform"), to: "/platform" },
          { label: t("institutions.title") },
        ]}
        children={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              data-testid="platform-institutions-create"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {t("create.title")}
            </button>
            <button
              type="button"
              onClick={() => void query.refetch()}
              aria-label={t("institutions.refresh")}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {t("institutions.refresh")}
            </button>
          </div>
        }
      />

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="platform-institution-search"
            className="text-sm font-medium text-gray-700"
          >
            {t("institutions.filter.search")}
          </label>
          <input
            id="platform-institution-search"
            type="search"
            dir="auto"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder={t("institutions.filter.searchPlaceholder")}
            data-testid="platform-institutions-search"
            className="w-full min-w-0 max-w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="platform-institution-status-filter"
            className="text-sm font-medium text-gray-700"
          >
            {t("institutions.filter.status")}
          </label>
          <select
            id="platform-institution-status-filter"
            aria-label={t("institutions.filter.status")}
            value={status}
            onChange={(event) =>
              changeStatus(event.target.value as InstitutionStatusFilter)
            }
            className="w-full min-w-0 max-w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <option value="">{t("status.all")}</option>
            <option value="active">{t("status.active")}</option>
            <option value="suspended">{t("status.suspended")}</option>
            <option value="archived">{t("status.archived")}</option>
          </select>
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="platform-institution-sort-by"
            className="text-sm font-medium text-gray-700"
          >
            {t("institutions.filter.sortBy")}
          </label>
          <select
            id="platform-institution-sort-by"
            aria-label={t("institutions.filter.sortBy")}
            value={sortBy}
            onChange={(event) => changeSortBy(event.target.value)}
            data-testid="platform-institutions-sort-by"
            className="w-full min-w-0 max-w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <option value="name">{t("institutions.sort.name")}</option>
            <option value="slug">{t("institutions.sort.slug")}</option>
            <option value="status">{t("institutions.sort.status")}</option>
            <option value="createdAt">{t("institutions.sort.createdAt")}</option>
            <option value="updatedAt">{t("institutions.sort.updatedAt")}</option>
          </select>
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="platform-institution-sort-direction"
            className="text-sm font-medium text-gray-700"
          >
            {t("institutions.filter.sortDirection")}
          </label>
          <select
            id="platform-institution-sort-direction"
            aria-label={t("institutions.filter.sortDirection")}
            value={sortDirection}
            onChange={(event) => changeSortDirection(event.target.value)}
            data-testid="platform-institutions-sort-direction"
            className="w-full min-w-0 max-w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <option value="asc">{t("institutions.sort.asc")}</option>
            <option value="desc">{t("institutions.sort.desc")}</option>
          </select>
        </div>
      </div>

      {query.isLoading && (
        <p role="status" className="text-sm text-gray-500">
          {t("institutions.loading")}
        </p>
      )}

      {query.isError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{t("institutions.error")}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-2 rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium text-red-800 hover:bg-red-100"
          >
            {t("institutions.retry")}
          </button>
        </div>
      )}

      {!query.isLoading && !query.isError && items.length === 0 && (
        <p className="text-sm text-gray-500">{t("institutions.empty")}</p>
      )}

      {items.length > 0 && (
        <div dir="ltr" className="max-w-full overflow-x-auto rounded-md border border-gray-200">
          <table dir="auto" tabIndex={0} className="w-max min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("institutions.columns.name")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("institutions.columns.slug")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("institutions.columns.status")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("institutions.columns.language")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("institutions.columns.timezone")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("institutions.columns.actions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((institution) => (
                <tr key={institution.id} data-testid="platform-institution-row">
                  <td className="px-4 py-2 text-gray-900">{institution.name}</td>
                  <td className="px-4 py-2 text-gray-900">
                    {institution.slug}
                  </td>
                  <td className="px-4 py-2">
                    <span
                      data-testid="platform-institution-status"
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                        institution.status === "active"
                          ? "bg-green-100 text-green-800"
                          : institution.status === "suspended"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {t(`status.${institution.status}`)}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-gray-900">
                    {t(`language.${institution.defaultLanguage}`)}
                  </td>
                  <td className="px-4 py-2 text-gray-900">
                    <bdi dir="ltr">{institution.timezone}</bdi>
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap gap-2">
                      <Link
                        to={`/platform/institutions/${institution.id}`}
                        className="rounded-md border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        {t("institutions.view")}
                      </Link>
                      {lifecycleActionsFor(institution.status).map((action) => (
                        <button
                          key={action}
                          type="button"
                          onClick={() => openLifecycle(institution, action)}
                          data-testid={`platform-institution-${action}`}
                          className={`rounded-md border px-3 py-1 text-xs font-medium focus-visible:outline focus-visible:outline-2 ${
                            action === "archive"
                              ? "border-red-300 text-red-700 hover:bg-red-50 focus-visible:outline-red-600"
                              : "border-blue-300 text-blue-700 hover:bg-blue-50 focus-visible:outline-blue-600"
                          }`}
                        >
                          {t(`lifecycle.${action}.confirm`)}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {query.data && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-600">
            {t("pagination.summary", {
              from: total === 0 ? 0 : offset + 1,
              to: offset + items.length,
              total,
            })}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => changeOffset(Math.max(0, offset - PAGE_SIZE))}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
            >
              {t("pagination.previous")}
            </button>
            <button
              type="button"
              disabled={!query.data.hasMore}
              onClick={() => changeOffset(offset + PAGE_SIZE)}
              data-testid="platform-institutions-next"
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
            >
              {t("pagination.next")}
            </button>
          </div>
        </div>
      )}

      {createOpen && (
        <CreateInstitutionDialog
          onClose={() => setCreateOpen(false)}
          onCreated={() => void query.refetch()}
        />
      )}

      {lifecycleTarget && (
        <LifecycleInstitutionDialog
          institution={lifecycleTarget.institution}
          action={lifecycleTarget.action}
          onClose={() => setLifecycleTarget(null)}
          onCompleted={() => void query.refetch()}
        />
      )}
    </div>
  );
}
