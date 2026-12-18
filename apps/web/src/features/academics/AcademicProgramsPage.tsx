import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { AcademicProgramResponse } from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { useAcademicPrograms } from "./use-academic-programs";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { AcademicEmptyState } from "./AcademicEmptyState";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicListToolbar } from "./AcademicListToolbar";

const DASH = "—";

function ProgramCard({
  program,
}: {
  program: AcademicProgramResponse;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <Link
      to={`/academic/programs/${program.id}`}
      className="academic-admin-record focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <span className="academic-admin-record-mark" aria-hidden="true">▤</span>
      <span className="academic-admin-record-copy">
        <span className="academic-admin-record-title">{program.name}</span>
        <span className="academic-admin-record-meta">{t("fields.codeValue", { value: program.code ?? DASH })}</span>
      </span>
      <AcademicStatusBadge status={program.status} />
    </Link>
  );
}

/**
 * AcademicProgramsPage — read-only list (backend order: name ASC).
 * Cold architecture: exactly 1 request.
 */
export function AcademicProgramsPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const programsQuery = useAcademicPrograms();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "archived">("all");
  const programs = programsQuery.data?.academicPrograms;
  const filteredPrograms = useMemo(() => (programs ?? []).filter((program) => {
    const matchesStatus = statusFilter === "all" || program.status === statusFilter;
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch = !query || `${program.name} ${program.code ?? ""} ${program.description ?? ""}`.toLocaleLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  }), [programs, search, statusFilter]);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={t("programs.title")}
        description={t("programs.description")}
        breadcrumbs={[{ label: t("navigation.academic"), to: "/academic" }, { label: t("navigation.programs") }]}
      >
        <PermissionGuard permission="academics.manage">
          <Link to="/academic/programs/new" className="academic-admin-primary-button">{t("programs.create")}</Link>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicListToolbar
        label={t("programs.search")}
        placeholder={t("programs.searchPlaceholder")}
        value={search}
        onChange={setSearch}
      >
        <label className="academic-admin-filter">
          <span>{t("programs.statusFilter")}</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
            <option value="all">{t("programs.statusAll")}</option>
            <option value="active">{t("programs.statusActive")}</option>
            <option value="archived">{t("programs.statusArchived")}</option>
          </select>
        </label>
      </AcademicListToolbar>

      <AcademicQueryState
        query={programsQuery}
        loadingLabel={t("programs.loading")}
      >
        {programs && programs.length === 0 ? (
          <AcademicEmptyState
            title={t("programs.emptyTitle")}
            description={t("programs.emptyDescription")}
          />
        ) : filteredPrograms.length === 0 ? (
          <AcademicEmptyState title={t("programs.noSearchResults")} />
        ) : (
          <>
            {/* Desktop: semantic table */}
            <div className="academic-admin-table hidden overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm md:block">
              <table tabIndex={0} className="min-w-full divide-y divide-gray-200">
                <thead>
                  <tr>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.code")}</th>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.name")}</th>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.description")}</th>
                    <th scope="col" className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">{t("fields.status")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredPrograms.map((program) => (
                    <tr key={program.id}>
                      <td className="px-4 py-3 text-sm text-gray-700"><bdi dir="ltr">{program.code ?? DASH}</bdi></td>
                      <td className="px-4 py-3 text-sm font-medium text-blue-700">
                        <Link
                          to={`/academic/programs/${program.id}`}
                          className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                        >
                          {program.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">{program.description ?? DASH}</td>
                      <td className="px-4 py-3"><AcademicStatusBadge status={program.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile: cards */}
            <div className="space-y-3 md:hidden">
              {filteredPrograms.map((program) => (
                <ProgramCard key={program.id} program={program} />
              ))}
            </div>
          </>
        )}
      </AcademicQueryState>
    </div>
  );
}
