import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useGradeGate } from "./grade-gate";
import { useManagerGradebook } from "./use-grade-management";
import { GradeItemForm } from "./grade-item-form";
import { GradeItemRow } from "./GradeItemRow";
import { RosterTable } from "./RosterTable";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";

export function ManagerGradebookPage() {
  const { t } = useTranslation("grades");
  const { subjectOfferingId } = useParams<{ subjectOfferingId: string }>();
  const gate = useGradeGate();
  const [offset, setOffset] = useState(0);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const gb = useManagerGradebook(subjectOfferingId!, { limit: 50, offset });

   if (gb.isPending) return <div className="campus-page"><div className="gradebook-loading-skeleton" aria-busy="true" aria-label={t("gradebook.loading")} /></div>;
   if (gb.isError) return <div className="work-state work-state-error" role="alert"><span>{t("gradebook.loadError")}</span><button type="button" onClick={() => void gb.refetch()}>{t("gradebook.retry")}</button></div>;

  const data = gb.data;
  const readOnly = data.offeringStatus === "archived" || !gate.canManage;

  return (
    <div className="campus-page grades-page">
      <AcademicPageHero
        icon="grades"
        title={data.subjectName}
        description={data.termName}
        trailing={<span className={`grade-enrollment-state${data.offeringStatus === "active" ? " is-active" : ""}`}><span className="grade-state-dot" />{data.offeringStatus === "active" ? t("status.active") : t("item.archived")}</span>}
        action={gate.canManage && !readOnly ? <button type="button" className="hero-action-button" onClick={() => setShowCreateForm(true)}>{t("gradebook.addItem")}</button> : undefined}
      />

      {!gate.canManage && (
        <p className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {t("gradebook.readOnly")}
        </p>
      )}

      {gate.canManage && showCreateForm ? (
        <GradeItemForm offeringId={subjectOfferingId!} onDone={() => setShowCreateForm(false)} />
      ) : null}

      <section className="grade-items-section" aria-label={t("gradebook.items")}>
        <h2 className="text-lg font-semibold">{t("gradebook.items")}</h2>
        {data.items.length === 0 ? (
          <p className="text-sm text-gray-600">{t("gradebook.emptyItems")}</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {data.items.map((item) => (
              <GradeItemRow key={item.gradeItemId} item={item} readOnly={readOnly} />
            ))}
          </ul>
        )}
      </section>

      {readOnly && data.offeringStatus === "archived" ? (
        <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600">
          {t("gradebook.archivedReadOnly")}
        </p>
      ) : null}

      <RosterTable
        data={data}
        gate={gate}
        offset={offset}
        onOffsetChange={setOffset}
      />

      <Link to="/grades/manage" className="text-sm text-blue-700 hover:underline">
        {t("gradebook.backToManagement")}
      </Link>
    </div>
  );
}
