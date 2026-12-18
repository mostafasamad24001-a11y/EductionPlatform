import { useTranslation } from "react-i18next";
import { PlatformPageHeader } from "./PlatformPageHeader";

/**
 * Platform Admin V1 overview — entry cards only (plan §23).
 * Reachable at `/platform`; rendered behind `PlatformAdminGuard`.
 */
export function PlatformAdminOverviewPage(): React.JSX.Element {
  const { t } = useTranslation("platform-admin");

  const breadcrumbs = [
    { label: t("overview.breadcrumbs.platform") },
  ];

  return (
    <div className="space-y-4" data-testid="platform-admin-overview-page">
      <PlatformPageHeader
        title={t("overview.title")}
        description={t("overview.subtitle")}
        breadcrumbs={breadcrumbs}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-md border border-gray-200 bg-white p-4">
          <h2 className="text-lg font-semibold text-gray-900">
            {t("overview.administrators.title")}
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {t("overview.administrators.description")}
          </p>
          <a
            href="/platform/administrators"
            className="mt-3 inline-block rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {t("overview.administrators.link")}
          </a>
        </section>

        <section className="rounded-md border border-gray-200 bg-white p-4">
          <h2 className="text-lg font-semibold text-gray-900">
            {t("overview.institutions.title")}
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            {t("overview.institutions.description")}
          </p>
          <a
            href="/platform/institutions"
            className="mt-3 inline-block rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            {t("overview.institutions.link")}
          </a>
        </section>
      </div>
    </div>
  );
}
