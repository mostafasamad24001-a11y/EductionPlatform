import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import type { PlatformUserSortBy, PlatformUserSortDirection } from "@education-template/shared";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { usePlatformUsers } from "./use-platform-users";
import { PlatformPageHeader } from "./PlatformPageHeader";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

type UserStatusFilter = "" | "invited" | "active" | "suspended" | "deactivated";

const STATUS_VALUES: readonly string[] = [
  "invited",
  "active",
  "suspended",
  "deactivated",
];
const SORT_BY_VALUES: readonly string[] = [
  "email",
  "displayName",
  "status",
  "createdAt",
  "updatedAt",
];
const SORT_DIRECTION_VALUES: readonly string[] = ["asc", "desc"];

function normalizeStatus(value: string | null): UserStatusFilter {
  return value && STATUS_VALUES.includes(value)
    ? (value as UserStatusFilter)
    : "";
}

function normalizeSortBy(value: string | null): PlatformUserSortBy {
  return value && SORT_BY_VALUES.includes(value)
    ? (value as PlatformUserSortBy)
    : "createdAt";
}

function normalizeSortDirection(value: string | null): PlatformUserSortDirection {
  return value && SORT_DIRECTION_VALUES.includes(value)
    ? (value as PlatformUserSortDirection)
    : "desc";
}

function normalizeOffset(value: string | null): number {
  const parsed = Number(value ?? "0");
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.floor(parsed);
}

/**
 * Global user directory (Phase 3 — Prompt 5).
 *
 * URL-backed filter state: `status`, `search`, `sortBy`, `sortDirection` and
 * `offset` live in the query string (`replace: true` — no history spam), so a
 * filtered view is shareable and survives reload/back. Invalid values are
 * normalized to the defaults instead of producing a 400. The search input is
 * debounced before it reaches the URL; any filter change resets `offset`.
 * Row navigation goes to `/platform/users/:applicationUserId`.
 *
 * Read-only by construction: this surface renders no mutation control — no
 * suspend, no reset, no impersonation, no export.
 */
export function PlatformUsersPage(): React.JSX.Element {
  const { t } = useTranslation("platform-admin");
  const [searchParams, setSearchParams] = useSearchParams();

  const status = normalizeStatus(searchParams.get("status"));
  const search = searchParams.get("search") ?? "";
  const sortBy = normalizeSortBy(searchParams.get("sortBy"));
  const sortDirection = normalizeSortDirection(searchParams.get("sortDirection"));
  const offset = normalizeOffset(searchParams.get("offset"));

  const [searchDraft, setSearchDraft] = useState(search);
  const debouncedSearch = useDebouncedValue(searchDraft, SEARCH_DEBOUNCE_MS);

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
  const query = usePlatformUsers(filters);
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  function changeStatus(next: UserStatusFilter): void {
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

  return (
    <div className="campus-page batch3-page batch3-platform-users space-y-4" data-testid="platform-users-page">
      <PlatformPageHeader
        title={t("users.title")}
        description={t("users.subtitle")}
        breadcrumbs={[
          { label: t("overview.breadcrumbs.platform"), to: "/platform" },
          { label: t("users.title") },
        ]}
        children={
          <button
            type="button"
            onClick={() => void query.refetch()}
            aria-label={t("users.refresh")}
            className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {t("users.refresh")}
          </button>
        }
      />

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="platform-user-search"
            className="text-sm font-medium text-gray-700"
          >
            {t("users.filter.search")}
          </label>
          <input
            id="platform-user-search"
            type="search"
            dir="auto"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder={t("users.filter.searchPlaceholder")}
            data-testid="platform-users-search"
            className="w-full min-w-0 max-w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          />
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="platform-user-status-filter"
            className="text-sm font-medium text-gray-700"
          >
            {t("users.filter.status")}
          </label>
          <select
            id="platform-user-status-filter"
            aria-label={t("users.filter.status")}
            value={status}
            onChange={(event) =>
              changeStatus(event.target.value as UserStatusFilter)
            }
            data-testid="platform-users-status"
            className="w-full min-w-0 max-w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <option value="">{t("status.all")}</option>
            <option value="invited">{t("users.status.invited")}</option>
            <option value="active">{t("users.status.active")}</option>
            <option value="suspended">{t("users.status.suspended")}</option>
            <option value="deactivated">{t("users.status.deactivated")}</option>
          </select>
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="platform-user-sort-by"
            className="text-sm font-medium text-gray-700"
          >
            {t("users.filter.sortBy")}
          </label>
          <select
            id="platform-user-sort-by"
            aria-label={t("users.filter.sortBy")}
            value={sortBy}
            onChange={(event) => changeSortBy(event.target.value)}
            data-testid="platform-users-sort-by"
            className="w-full min-w-0 max-w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <option value="email">{t("users.sort.email")}</option>
            <option value="displayName">{t("users.sort.displayName")}</option>
            <option value="status">{t("users.sort.status")}</option>
            <option value="createdAt">{t("users.sort.createdAt")}</option>
            <option value="updatedAt">{t("users.sort.updatedAt")}</option>
          </select>
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor="platform-user-sort-direction"
            className="text-sm font-medium text-gray-700"
          >
            {t("users.filter.sortDirection")}
          </label>
          <select
            id="platform-user-sort-direction"
            aria-label={t("users.filter.sortDirection")}
            value={sortDirection}
            onChange={(event) => changeSortDirection(event.target.value)}
            data-testid="platform-users-sort-direction"
            className="w-full min-w-0 max-w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            <option value="asc">{t("users.sort.asc")}</option>
            <option value="desc">{t("users.sort.desc")}</option>
          </select>
        </div>
      </div>

      {query.isLoading && (
        <p role="status" className="text-sm text-gray-500">
          {t("users.loading")}
        </p>
      )}

      {query.isError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{t("users.error")}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-2 rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium text-red-800 hover:bg-red-100"
          >
            {t("users.retry")}
          </button>
        </div>
      )}

      {!query.isLoading && !query.isError && items.length === 0 && (
        <p className="text-sm text-gray-500">{t("users.empty")}</p>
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
                  {t("users.columns.email")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("users.columns.name")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("users.columns.status")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("users.columns.institutions")}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-start font-medium text-gray-700"
                >
                  {t("users.columns.actions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((user) => (
                <tr key={user.id} data-testid="platform-user-row">
                  <td className="px-4 py-2 text-gray-900"><bdi dir="ltr">{user.email}</bdi></td>
                  <td className="px-4 py-2 text-gray-900">
                    {user.displayName ?? t("users.name.none")}
                  </td>
                  <td className="px-4 py-2">
                    <span
                      data-testid="platform-user-status"
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                        user.status === "active"
                          ? "bg-green-100 text-green-800"
                          : user.status === "suspended"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {t(`users.status.${user.status}`)}
                    </span>
                  </td>
                  <td
                    className="px-4 py-2 text-gray-900"
                    data-testid="platform-user-memberships"
                  >
                    {t("users.memberships.summary", {
                      total: user.membershipCount,
                      active: user.activeMembershipCount,
                    })}
                  </td>
                  <td className="px-4 py-2">
                    <Link
                      to={`/platform/users/${user.id}`}
                      className="rounded-md border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      {t("users.view")}
                    </Link>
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
              data-testid="platform-users-next"
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
            >
              {t("pagination.next")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
