import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { formatNumber } from "@/features/localization/formatters";
import { PermissionGuard } from "@/features/authorization";

import { AcademicPageHeader } from "../academics/AcademicPageHeader";
import { AcademicLoadingState } from "../academics/AcademicErrorState";
import { useAcademicEnrollments } from "./use-academic-enrollments";
import { useOfferingEnrollments } from "./use-offering-enrollments";
import { useTeachingAssignments } from "./use-teaching-assignments";

function StatCard({
  title,
  count,
  href,
  description,
}: {
  title: string;
  count: number;
  href: string;
  description: string;
}): React.JSX.Element {
  return (
    <Link
      to={href}
      className="block rounded-lg border border-gray-200 bg-white p-5 shadow-sm hover:border-blue-300 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 transition-colors"
    >
      <p className="text-sm font-semibold text-gray-900">{title}</p>
      <p className="mt-1 text-3xl font-bold text-blue-600">{formatNumber(count)}</p>
      <p className="mt-1 text-xs text-gray-500">{description}</p>
    </Link>
  );
}

/**
 * ParticipationOverviewPage — entry point for participation admin.
 * Shows three stat cards with live counts.
 *
 * Security:
 * - academics.read-only: sees ONLY Teaching Assignments card
 * - academics.manage: sees all three cards
 */
export function ParticipationOverviewPage(): React.JSX.Element {
  const { t } = useTranslation("participation");
  const aeQuery = useAcademicEnrollments();
  const oeQuery = useOfferingEnrollments();
  const taQuery = useTeachingAssignments();

  const isPending = aeQuery.isPending || oeQuery.isPending || taQuery.isPending;

  const aeCount = aeQuery.data?.academicEnrollments?.length ?? 0;
  const oeCount = oeQuery.data?.offeringEnrollments?.length ?? 0;
  const taCount = taQuery.data?.teachingAssignments?.length ?? 0;

  return (
    <div>
      <AcademicPageHeader
        title={t("navigation.title")}
        description={t("navigation.overviewDescription")}
        breadcrumbs={[{ label: t("navigation.title") }]}
      />

      {isPending ? (
        <AcademicLoadingState label={t("navigation.loadingCounts")} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <PermissionGuard permission="academics.manage">
            <StatCard
              title={t("navigation.academicEnrollments")}
              count={aeCount}
              href="/academic/participation/enrollments"
              description={t("navigation.academicCountDescription")}
            />
          </PermissionGuard>

          <PermissionGuard permission="academics.manage">
            <StatCard
              title={t("navigation.offeringEnrollments")}
              count={oeCount}
              href="/academic/participation/offerings"
              description={t("navigation.offeringCountDescription")}
            />
          </PermissionGuard>

          <PermissionGuard permission="academics.read">
            <StatCard
              title={t("navigation.teachingAssignments")}
              count={taCount}
              href="/academic/participation/assignments"
              description={t("navigation.teachingCountDescription")}
            />
          </PermissionGuard>
        </div>
      )}
    </div>
  );
}
