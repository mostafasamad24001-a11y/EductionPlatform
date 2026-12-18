import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { AcademicSubjectResponse } from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { useSubjects } from "./use-subjects";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { AcademicEmptyState } from "./AcademicEmptyState";
import { AcademicQueryState } from "./AcademicQueryState";
import { AcademicListToolbar } from "./AcademicListToolbar";

const DASH = "—";

function SubjectCard({
  subject,
}: {
  subject: AcademicSubjectResponse;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <Link
      to={`/academic/subjects/${subject.id}`}
      className="academic-admin-record focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <span className="academic-admin-record-mark" aria-hidden="true">▦</span>
      <span className="academic-admin-record-copy">
        <span className="academic-admin-record-title">{subject.name}</span>
        <span className="academic-admin-record-meta">{t("fields.codeValue", { value: subject.code ?? DASH })}</span>
        <span className="academic-admin-record-type">{t("subjects.reusableDefinition")}</span>
      </span>
      <AcademicStatusBadge status={subject.status} />
    </Link>
  );
}

/**
 * AcademicSubjectsPage — read-only list (backend order: name ASC).
 * Cold architecture: exactly 1 request.
 */
export function AcademicSubjectsPage(): React.JSX.Element {
  const { t } = useTranslation("academics");
  const subjectsQuery = useSubjects();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "archived">("all");
  const subjects = subjectsQuery.data?.subjects;
  const filteredSubjects = useMemo(() => (subjects ?? []).filter((subject) => {
    const matchesStatus = statusFilter === "all" || subject.status === statusFilter;
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch = !query || `${subject.name} ${subject.code ?? ""} ${subject.description ?? ""}`.toLocaleLowerCase().includes(query);
    return matchesStatus && matchesSearch;
  }), [subjects, search, statusFilter]);

  return (
    <div className="academic-admin-page">
      <AcademicPageHeader
        title={t("subjects.title")}
        description={t("subjects.description")}
        breadcrumbs={[{ label: t("navigation.academic"), to: "/academic" }, { label: t("subjects.title") }]}
      >
        <PermissionGuard permission="academics.manage">
          <Link to="/academic/subjects/new" className="academic-admin-primary-button">{t("subjects.create")}</Link>
        </PermissionGuard>
      </AcademicPageHeader>

      <AcademicListToolbar
        label={t("subjects.search")}
        placeholder={t("subjects.searchPlaceholder")}
        value={search}
        onChange={setSearch}
      >
        <label className="academic-admin-filter">
          <span>{t("subjects.statusFilter")}</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
            <option value="all">{t("subjects.statusAll")}</option>
            <option value="active">{t("subjects.statusActive")}</option>
            <option value="archived">{t("subjects.statusArchived")}</option>
          </select>
        </label>
      </AcademicListToolbar>

      <AcademicQueryState
        query={subjectsQuery}
        loadingLabel={t("subjects.loading")}
      >
        {subjects && subjects.length === 0 ? (
          <AcademicEmptyState
            title={t("subjects.emptyTitle")}
            description={t("subjects.emptyDescription")}
          />
        ) : filteredSubjects.length === 0 ? (
          <AcademicEmptyState title={t("subjects.noSearchResults")} />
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
                  {filteredSubjects.map((subject) => (
                    <tr key={subject.id}>
                      <td className="px-4 py-3 text-sm text-gray-700"><bdi dir="ltr">{subject.code ?? DASH}</bdi></td>
                      <td className="px-4 py-3 text-sm font-medium text-blue-700">
                        <Link
                          to={`/academic/subjects/${subject.id}`}
                          className="hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                        >
                          {subject.name}
                        </Link>
                          <span className="academic-admin-record-type">{t("subjects.reusableDefinition")}</span>
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700">{subject.description ?? DASH}</td>
                      <td className="px-4 py-3"><AcademicStatusBadge status={subject.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile: cards */}
            <div className="space-y-3 md:hidden">
              {filteredSubjects.map((subject) => (
                <SubjectCard key={subject.id} subject={subject} />
              ))}
            </div>
          </>
        )}
      </AcademicQueryState>
    </div>
  );
}
