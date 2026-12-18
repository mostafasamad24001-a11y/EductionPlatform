import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useManagerGradeOfferings } from "./use-grade-management";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";

export function ManageGradesPage() {
  const { t } = useTranslation("grades");
  const [offset, setOffset] = useState(0);
  const query = useManagerGradeOfferings({ limit: 20, offset });

  return (
    <div className="campus-page grades-page">
      <AcademicPageHero icon="grades" title={t("management.title")} description={t("management.description")} />

      <div className="flex items-center gap-2 text-sm">
        <span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">{t("status.active")}</span>
        <span className="rounded bg-gray-100 px-2 py-0.5 font-medium text-gray-600">{t("item.archived")}</span>
        <span className="ms-2 text-xs text-gray-500">{t("management.readOnly")}</span>
      </div>

      {query.isPending ? (
        <div className="grade-manager-offering-grid" aria-busy="true" aria-label={t("management.loading")}>{[0,1,2].map((item)=><div className="grade-manager-offering-skeleton" key={item}/>)}</div>
      ) : query.isError ? (
        <div className="work-state work-state-error" role="alert"><span>{t("management.loadError")}</span><button type="button" onClick={() => void query.refetch()}>{t("management.retry")}</button></div>
      ) : !query.data?.length ? (
        <p className="text-gray-600">{t("management.empty")}</p>
      ) : (
        <div className="grade-manager-offering-grid">
          {query.data.map((offering) => (
            <article key={offering.subjectOfferingId} className="grade-manager-offering-card">
              <div className="grade-manager-offering-head">
                <span className="grade-offering-icon"><AcademicIcon name="grades" size={22} /></span>
                <span className={`grade-enrollment-state${offering.offeringStatus === "active" ? " is-active" : ""}`}><span className="grade-state-dot" />{offering.offeringStatus === "active" ? t("status.active") : t("item.archived")}</span>
              </div>
              <div className="grade-manager-offering-copy">
                <h2><Link to={`/grades/manage/${offering.subjectOfferingId}`} dir="auto">{offering.subjectName}</Link></h2>
                <p dir="auto">{offering.termName}</p>
              </div>
              <Link className="grade-offering-link" to={`/grades/manage/${offering.subjectOfferingId}`}>
                <span>{t("management.openGradebook")}</span><AcademicIcon name="forward" size={17} />
              </Link>
            </article>
          ))}
        </div>
      )}

      <div className="campus-pagination">
        <button
          disabled={!offset}
          onClick={() => setOffset(Math.max(0, offset - 20))}
          className="rounded bg-gray-200 px-3 py-1.5 text-sm hover:bg-gray-300 disabled:opacity-50"
        >
          {t("pagination.previous")}
        </button>
        <button
          disabled={!(query.data?.length === 20)}
          onClick={() => setOffset(offset + 20)}
          className="rounded bg-gray-200 px-3 py-1.5 text-sm hover:bg-gray-300 disabled:opacity-50"
        >
          {t("pagination.next")}
        </button>
      </div>
    </div>
  );
}