import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import type { PlatformAdministratorItem } from "@education-template/shared";
import { useAuth } from "@/lib/auth-adapter";
import { useMeBootstrap } from "@/features/auth/useMeBootstrap";
import { usePlatformAdministrators } from "./use-platform-administrators";
import { GrantAdministratorDialog } from "./GrantAdministratorDialog";
import { RevokeAdministratorDialog } from "./RevokeAdministratorDialog";
import { PlatformPageHeader } from "./PlatformPageHeader";

const PAGE_SIZE = 20;

type AdministratorStatusFilter = "" | "active" | "revoked";

function formatInstant(iso: string, locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale || undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/**
 * Platform administrators list — grant + revoke actions (plan §23).
 * Global plane: raw `apiClient`, identity-scoped cache, no tenant context.
 * URL-backed filter state: `status`, `offset` live in the query string
 * (`replace: true` — no history spam), so a filtered view is shareable
 * and survives reload/back. Invalid values are normalized to defaults.
 */
export function PlatformAdministratorsPage(): React.JSX.Element {
  const { t, i18n } = useTranslation("platform-admin");
  const [searchParams, setSearchParams] = useSearchParams();
  const [grantOpen, setGrantOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] =
    useState<PlatformAdministratorItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const { isAuthenticated } = useAuth();
  const { applicationUser } = useMeBootstrap(isAuthenticated);
  const callerApplicationUserId = applicationUser?.id ?? "";

  const STATUS_VALUES: readonly string[] = ["active", "revoked"];
  function normalizeStatus(value: string | null): AdministratorStatusFilter {
    return value && STATUS_VALUES.includes(value)
      ? (value as AdministratorStatusFilter)
      : "";
  }

  function normalizeOffset(value: string | null): number {
    const parsed = Number(value ?? "0");
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.floor(parsed);
  }

  const status = normalizeStatus(searchParams.get("status"));
  const offset = normalizeOffset(searchParams.get("offset"));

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

  function changeStatus(next: AdministratorStatusFilter): void {
    updateParams({ status: next }, { resetOffset: true });
    setNotice(null);
  }

  function changeOffset(next: number): void {
    updateParams({ offset: next > 0 ? String(next) : null });
  }

  const filters = useMemo(
    () => ({
      ...(status ? { status } : {}),
      limit: PAGE_SIZE,
      offset,
    }),
    [status, offset],
  );
  const query = usePlatformAdministrators(filters);
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  return (
    <div className="space-y-4" data-testid="platform-administrators-page">
      <PlatformPageHeader
        title={t("administrators.title")}
        description={t("administrators.subtitle")}
        breadcrumbs={[
          { label: t("overview.breadcrumbs.platform"), to: "/platform" },
          { label: t("administrators.title") },
        ]}
        children={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void query.refetch()}
              aria-label={t("administrators.refresh")}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {t("administrators.refresh")}
            </button>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setGrantOpen(true);
              }}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {t("administrators.grant")}
            </button>
          </div>
        }
      />

      {notice && (
        <p role="status" className="text-sm text-green-700">
          {notice}
        </p>
      )}

      <div className="flex items-center gap-2">
        <label
          htmlFor="platform-administrator-status-filter"
          className="text-sm font-medium text-gray-700"
        >
          {t("administrators.filter.status")}
        </label>
        <select
          id="platform-administrator-status-filter"
          aria-label={t("administrators.filter.status")}
          value={status}
          onChange={(event) =>
            changeStatus(event.target.value as AdministratorStatusFilter)
          }
          className="rounded-md border border-gray-300 px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <option value="">{t("status.all")}</option>
          <option value="active">{t("status.active")}</option>
          <option value="revoked">{t("status.revoked")}</option>
        </select>
      </div>

      {query.isLoading && (
        <p role="status" className="text-sm text-gray-500">
          {t("administrators.loading")}
        </p>
      )}

      {query.isError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{t("administrators.error")}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-2 rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium text-red-800 hover:bg-red-100"
          >
            {t("administrators.retry")}
          </button>
        </div>
      )}

      {!query.isLoading && !query.isError && items.length === 0 && (
        <p className="text-sm text-gray-500">{t("administrators.empty")}</p>
      )}

      {items.length > 0 && (
        <div dir="ltr" className="max-w-full overflow-x-auto rounded-md border border-gray-200">
          <table dir="auto" tabIndex={0} className="w-max min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                  {t("administrators.columns.email")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                  {t("administrators.columns.name")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                  {t("administrators.columns.status")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                  {t("administrators.columns.grantedAt")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                  {t("administrators.columns.revokedAt")}
                </th>
                <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                  {t("administrators.columns.actions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((administrator) => {
                const isSelf =
                  administrator.applicationUserId ===
                  callerApplicationUserId;
                return (
                  <tr
                    key={administrator.id}
                    data-testid="platform-administrator-row"
                  >
                    <td className="px-4 py-2 text-gray-900">
                      <bdi dir="ltr">{administrator.user.email}</bdi>
                    </td>
                    <td className="px-4 py-2 text-gray-900">
                      {administrator.user.displayName ?? "—"}
                    </td>
                    <td className="px-4 py-2">
                      <span
                        data-testid="platform-administrator-status"
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                          administrator.status === "active"
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {t(`status.${administrator.status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-gray-900">
                      <time dateTime={administrator.grantedAt}>
                        {formatInstant(administrator.grantedAt, i18n.language)}
                      </time>
                    </td>
                    <td className="px-4 py-2 text-gray-900">
                      {administrator.revokedAt ? (
                        <time dateTime={administrator.revokedAt}>
                          {formatInstant(
                            administrator.revokedAt,
                            i18n.language,
                          )}
                        </time>
                      ) : (
                        t("administrators.revokedAt.none")
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <button
                        type="button"
                        disabled={isSelf}
                        title={
                          isSelf ? t("revoke.selfWarning") : undefined
                        }
                        onClick={() => setRevokeTarget(administrator)}
                        className="rounded-md border border-gray-300 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {t("administrators.revoke")}
                      </button>
                    </td>
                  </tr>
                );
              })}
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
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50"
            >
              {t("pagination.next")}
            </button>
          </div>
        </div>
      )}

      {grantOpen && (
        <GrantAdministratorDialog
          onClose={() => setGrantOpen(false)}
          onGranted={(created) =>
            setNotice(
              created ? t("grant.success") : t("grant.successRegrant"),
            )
          }
        />
      )}

      {revokeTarget && (
        <RevokeAdministratorDialog
          administrator={revokeTarget}
          onClose={() => setRevokeTarget(null)}
          onRevoked={() => setNotice(t("revoke.success"))}
        />
      )}
    </div>
  );
}
