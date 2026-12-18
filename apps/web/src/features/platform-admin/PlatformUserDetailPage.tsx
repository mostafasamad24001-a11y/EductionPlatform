import { Link, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { usePlatformUser } from "./use-platform-user";
import { platformAdminErrorMessage } from "./platform-admin-errors";
import { PlatformPageHeader } from "./PlatformPageHeader";

function formatInstant(iso: string, locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale || undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/**
 * Platform user detail — read-only (Phase 3 — Prompt 5), separate frozen
 * route `/platform/users/:applicationUserId`. Shows identity basics plus a
 * cross-institution membership overview (roles as keys only). Deliberately no
 * mutation, impersonation, login-as, password reset, export, audit timeline or
 * academic data — 404 and other failures render a localized alert.
 */
export function PlatformUserDetailPage(): React.JSX.Element {
  const { t, i18n } = useTranslation("platform-admin");
  const params = useParams<{ applicationUserId: string }>();
  const targetApplicationUserId = params.applicationUserId ?? "";
  const query = usePlatformUser(targetApplicationUserId);
  const user = query.data?.user;

  return (
    <div
      className="space-y-4"
      data-testid="platform-user-detail-page"
    >
      <PlatformPageHeader
        title={user ? user.displayName || user.email : t("users.detail.fields.email")}
        breadcrumbs={[
          { label: t("overview.breadcrumbs.platform"), to: "/platform" },
          { label: t("users.title"), to: "/platform/users" },
          { label: user?.displayName ?? user?.email ?? t("users.detail.fields.email") },
        ]}
        children={
          <Link
            to="/platform/users"
            className="text-sm font-medium text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {t("users.detail.back")}
          </Link>
        }
      />

      {query.isLoading && (
        <p role="status" className="text-sm text-gray-500">
          {t("users.detail.loading")}
        </p>
      )}

      {query.isError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{platformAdminErrorMessage(t, query.error)}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="mt-2 rounded-md border border-red-300 bg-white px-3 py-1.5 font-medium text-red-800 hover:bg-red-100"
          >
            {t("users.detail.retry")}
          </button>
        </div>
      )}

      {user && (
        <dl className="space-y-3 rounded-md border border-gray-200 bg-white p-4 text-sm">
          <div>
            <dt className="font-semibold text-gray-600">
              {t("users.detail.fields.email")}
            </dt>
            <dd className="break-all text-gray-900" data-testid="platform-user-email">
              <bdi dir="ltr">{user.email}</bdi>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("users.detail.fields.displayName")}
            </dt>
            <dd className="text-gray-900" data-testid="platform-user-display-name">
              {user.displayName ?? t("users.name.none")}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("users.detail.fields.status")}
            </dt>
            <dd>
              <span
                data-testid="platform-user-detail-status"
                className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-900"
              >
                {t(`users.status.${user.status}`)}
              </span>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("users.detail.fields.language")}
            </dt>
            <dd className="text-gray-900" data-testid="platform-user-language">
              {t(`language.${user.preferredLanguage}`)}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("users.detail.fields.memberships")}
            </dt>
            <dd className="text-gray-900" data-testid="platform-user-membership-count">
              {t("users.memberships.summary", {
                total: user.membershipCount,
                active: user.activeMembershipCount,
              })}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("users.detail.fields.createdAt")}
            </dt>
            <dd className="text-gray-900">
              <time dateTime={user.createdAt}>
                {formatInstant(user.createdAt, i18n.language)}
              </time>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("users.detail.fields.updatedAt")}
            </dt>
            <dd className="text-gray-900">
              <time dateTime={user.updatedAt}>
                {formatInstant(user.updatedAt, i18n.language)}
              </time>
            </dd>
          </div>
        </dl>
      )}

      {user && user.memberships.length === 0 && (
        <p className="text-sm text-gray-500">{t("users.detail.noMemberships")}</p>
      )}

      {user && user.memberships.length > 0 && (
        <section aria-labelledby="platform-user-memberships-heading" className="space-y-2">
          <h2
            id="platform-user-memberships-heading"
            className="text-lg font-semibold text-gray-900"
          >
            {t("users.detail.memberships.title")}
          </h2>
          <div dir="ltr" className="max-w-full overflow-x-auto rounded-md border border-gray-200">
            <table dir="auto" tabIndex={0} className="w-max min-w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                    {t("users.detail.memberships.columns.institution")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                    {t("users.detail.memberships.columns.institutionStatus")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                    {t("users.detail.memberships.columns.membershipStatus")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                    {t("users.detail.memberships.columns.joinedAt")}
                  </th>
                  <th scope="col" className="px-4 py-2 text-start font-medium text-gray-700">
                    {t("users.detail.memberships.columns.roles")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {user.memberships.map((membership) => (
                  <tr
                    key={membership.membershipId}
                    data-testid="platform-user-membership-row"
                  >
                    <td className="px-4 py-2 text-gray-900" data-testid="membership-institution">
                      <Link
                        to={`/platform/institutions/${membership.institution.id}`}
                        className="text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                      >
                        {membership.institution.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2">
                      <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-900">
                        {t(`status.${membership.institution.status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <span
                        data-testid="membership-status"
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                          membership.status === "active"
                            ? "bg-green-100 text-green-800"
                            : "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {t(`users.membershipStatus.${membership.status}`)}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-gray-900">
                      <time dateTime={membership.joinedAt}>
                        {formatInstant(membership.joinedAt, i18n.language)}
                      </time>
                    </td>
                    <td className="px-4 py-2 text-gray-900">
                      {membership.roles.length > 0 ? (
                        <ul
                          className="flex flex-wrap gap-1"
                          data-testid="membership-roles"
                        >
                          {membership.roles.map((role) => (
                            <li
                              key={role}
                              className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-800"
                            >
                              {role}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-gray-500">
                          {t("users.detail.memberships.noRoles")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
