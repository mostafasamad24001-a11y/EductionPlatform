import { useState } from "react";
import { Link, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { usePlatformInstitution } from "./use-platform-institution";
import { platformAdminErrorMessage } from "./platform-admin-errors";
import {
  LifecycleInstitutionDialog,
  type LifecycleDialogAction,
} from "./LifecycleInstitutionDialog";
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
 * Institution detail — read-only (plan §23, frozen separate route
 * `/platform/institutions/:institutionId`). 404 and other failures render a
 * localized alert instead of crashing.
 */
export function PlatformInstitutionDetailPage(): React.JSX.Element {
  const { t, i18n } = useTranslation("platform-admin");
  const params = useParams<{ institutionId: string }>();
  const institutionId = params.institutionId ?? "";
  const query = usePlatformInstitution(institutionId);
  const institution = query.data?.institution;
  const [lifecycleAction, setLifecycleAction] =
    useState<LifecycleDialogAction | null>(null);

  const lifecycleActions: LifecycleDialogAction[] =
    institution?.status === "active"
      ? ["suspend", "archive"]
      : institution?.status === "suspended"
        ? ["reactivate", "archive"]
        : [];

  return (
    <div
      className="space-y-4"
      data-testid="platform-institution-detail-page"
    >
      <PlatformPageHeader
        title={institution ? institution.name : t("detail.fields.name")}
        breadcrumbs={[
          { label: t("overview.breadcrumbs.platform"), to: "/platform" },
          { label: t("institutions.title"), to: "/platform/institutions" },
          { label: institution?.name ?? t("detail.fields.name") },
        ]}
        children={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/platform/institutions"
              className="text-sm font-medium text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              {t("detail.back")}
            </Link>
            {institution && (
              <a
                href={`/platform/users?institutionId=${institution.id}`}
                className="text-sm font-medium text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                {t("detail.users")}
              </a>
            )}
            {institution && (
              <a
                href={`/platform/audit?institutionId=${institution.id}`}
                className="text-sm font-medium text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                {t("detail.audit")}
              </a>
            )}
          </div>
        }
      />

      {query.isLoading && (
        <p role="status" className="text-sm text-gray-500">
          {t("detail.loading")}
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
            {t("detail.retry")}
          </button>
        </div>
      )}

      {institution && (
        <dl className="space-y-3 rounded-md border border-gray-200 bg-white p-4 text-sm">
          <div>
            <dt className="font-semibold text-gray-600">
              {t("detail.fields.name")}
            </dt>
            <dd className="text-gray-900" data-testid="institution-name">
              {institution.name}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("detail.fields.slug")}
            </dt>
            <dd className="break-all text-gray-900">{institution.slug}</dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("detail.fields.status")}
            </dt>
            <dd>
              <span
                data-testid="platform-institution-status"
                className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-900"
              >
                {t(`status.${institution.status}`)}
              </span>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("detail.fields.configReady")}
            </dt>
            <dd>
              <span
                data-testid="institution-config-ready"
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                  institution.configReady
                    ? "bg-green-100 text-green-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {institution.configReady
                  ? t("detail.config.ready")
                  : t("detail.config.missing")}
              </span>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("detail.fields.language")}
            </dt>
            <dd className="text-gray-900" data-testid="institution-language">
              {t(`language.${institution.defaultLanguage}`)}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("detail.fields.timezone")}
            </dt>
            <dd className="text-gray-900" data-testid="institution-timezone">
              <bdi dir="ltr">{institution.timezone}</bdi>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("detail.fields.createdAt")}
            </dt>
            <dd className="text-gray-900">
              <time dateTime={institution.createdAt}>
                {formatInstant(institution.createdAt, i18n.language)}
              </time>
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-gray-600">
              {t("detail.fields.updatedAt")}
            </dt>
            <dd className="text-gray-900">
              <time dateTime={institution.updatedAt}>
                {formatInstant(institution.updatedAt, i18n.language)}
              </time>
            </dd>
          </div>
        </dl>
      )}

      {institution && lifecycleActions.length > 0 && (
        <div
          className="flex flex-wrap gap-2"
          data-testid="institution-lifecycle-actions"
        >
          {lifecycleActions.map((action) => (
            <button
              key={action}
              type="button"
              onClick={() => setLifecycleAction(action)}
              data-testid={`institution-${action}`}
              className={`rounded-md border px-4 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 ${
                action === "archive"
                  ? "border-red-300 text-red-700 hover:bg-red-50 focus-visible:outline-red-600"
                  : "border-blue-300 text-blue-700 hover:bg-blue-50 focus-visible:outline-blue-600"
              }`}
            >
              {t(`lifecycle.${action}.confirm`)}
            </button>
          ))}
        </div>
      )}

      {institution && lifecycleAction && (
        <LifecycleInstitutionDialog
          institution={institution}
          action={lifecycleAction}
          onClose={() => setLifecycleAction(null)}
          onCompleted={() => void query.refetch()}
        />
      )}
    </div>
  );
}
