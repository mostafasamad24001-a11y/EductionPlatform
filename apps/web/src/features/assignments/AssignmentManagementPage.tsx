import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { AssignmentStatus } from "@education-template/shared";
import { useManagedAssignments } from "./use-assignment-management";
import { AssignmentStatusBadge } from "./AssignmentStatusBadge";
import { formatInstitutionDateTime } from "./assignment-time";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { SegmentedControl } from "@/features/academic-ui/SegmentedControl";

export function AssignmentManagementPage(): React.JSX.Element {
  const { t } = useTranslation("assignments");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<AssignmentStatus | undefined>();
  const [offset, setOffset] = useState(0);
  const query = useManagedAssignments({
    q: q.trim() || undefined,
    status,
    limit: 50,
    offset,
  });

  return (
    <div className="campus-page assignments-page">
      <AcademicPageHero
        icon="assignments"
        title={t("management.title")}
        description={t("management.description")}
        trailing={<Link className="hero-action-button hero-action-secondary" to="/assignments">{t("management.studentView")}</Link>}
        action={<Link className="hero-action-button" to="/assignments/manage/new">{t("management.new")}</Link>}
      />

      <div className="campus-filter-bar">
        <input
          type="search"
          aria-label={t("management.search")}
          placeholder={t("management.searchPlaceholder")}
          dir="auto"
          value={q}
          onChange={(event) => {
            setQ(event.target.value);
            setOffset(0);
          }}
          className="w-full min-w-0 flex-1 rounded border p-2"
        />
        <SegmentedControl
          label={t("management.lifecycle")}
          value={status ?? ""}
          options={[
            { value: "", label: t("management.all") },
            { value: "draft", label: t("status.draft") },
            { value: "published", label: t("status.published") },
            { value: "archived", label: t("status.archived") },
          ]}
          onChange={(value) => {
            setStatus((value || undefined) as AssignmentStatus | undefined);
            setOffset(0);
          }}
        />
      </div>

      {query.isPending ? (
        <div className="work-card-list" aria-busy="true" aria-label={t("management.loading")}>
          {[0, 1, 2].map((item) => <div className="work-card-skeleton" key={item}><span /><div><i /><i /><i /></div></div>)}
        </div>
      ) : query.isError ? (
        <div className="work-state work-state-error" role="alert">
          <span>{t("management.loadError")}</span>
          <button type="button" onClick={() => void query.refetch()}>{t("management.retry")}</button>
        </div>
      ) : query.data?.assignments.length === 0 ? (
        <div role="status" className="work-state work-state-empty">
          <span className="empty-icon"><AcademicIcon name="assignments" size={23} /></span>
          <h2>{t("management.empty")}</h2>
        </div>
      ) : (
        <ul className="campus-record-list">
          {query.data?.assignments.map((item) => (
            <li key={item.id} className="campus-record academic-management-record min-w-0">
              <span className="academic-record-icon"><AcademicIcon name="assignments" size={24} /></span>
              <div className="academic-record-content">
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <Link
                  to={`/assignments/manage/${item.id}`}
                  className="campus-record-title min-w-0 break-words"
                >
                  <span className="break-words" dir="auto">
                    {item.title}
                  </span>
                </Link>
                <div className="sm:shrink-0">
                  <AssignmentStatusBadge value={item.status} />
                </div>
              </div>
              <p className="break-words text-sm text-gray-600">
                <bdi dir="auto">{item.subjectOffering.subject.name}</bdi> ·{" "}
                <bdi dir="auto">{item.subjectOffering.cohort.name}</bdi>
              </p>
              <p className="break-words text-sm">
                {t("management.due", {
                  date: formatInstitutionDateTime(
                    item.dueAt,
                    query.data!.institutionTimezone,
                  ),
                })}
              </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="campus-pagination">
        <button
          type="button"
          disabled={!offset}
          onClick={() => setOffset(Math.max(0, offset - 50))}
        >
          {t("management.previous")}
        </button>
        <button
          type="button"
          disabled={!query.data?.hasMore}
          onClick={() => setOffset(offset + 50)}
        >
          {t("management.next")}
        </button>
      </div>
    </div>
  );
}
