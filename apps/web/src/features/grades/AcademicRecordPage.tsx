import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { StudentGradesOfferingSummary } from "@education-template/shared";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { useStudentGrades } from "./use-student-grades";
import { formatPercentage, formatPoints } from "./grade-format";
import "./academic-record.css";

const PAGE_SIZE = 50;

export function AcademicRecordPage(): React.JSX.Element {
  const { t } = useTranslation("grades");
  const [offset, setOffset] = useState(0);
  const [yearId, setYearId] = useState("");
  const [termId, setTermId] = useState("");
  const [records, setRecords] = useState<StudentGradesOfferingSummary[]>([]);
  const query = useStudentGrades({ limit: PAGE_SIZE, offset });

  useEffect(() => {
    if (!query.data) return;
    setRecords((current) => {
      const page = query.data.offerings;
      if (offset === 0) return page;
      const seen = new Set(current.map((record) => record.subjectOfferingId));
      return [...current, ...page.filter((record) => !seen.has(record.subjectOfferingId))];
    });
  }, [offset, query.data]);

  const years = useMemo(() => {
    const unique = new Map(records.map((record) => [record.academicYear.id, record.academicYear]));
    return [...unique.values()];
  }, [records]);
  const terms = useMemo(() => {
    const scoped = yearId
      ? records.filter((record) => record.academicYear.id === yearId)
      : records;
    const unique = new Map(scoped.map((record) => [
      record.term.id,
      { ...record.term, academicYearName: record.academicYear.name },
    ]));
    return [...unique.values()];
  }, [records, yearId]);
  const visibleRecords = records.filter((record) =>
    (!yearId || record.academicYear.id === yearId) &&
    (!termId || record.term.id === termId),
  );

  function changeYear(value: string): void {
    setYearId(value);
    setTermId("");
  }

  return (
    <div className="campus-page academic-record-page">
      <AcademicPageHero
        icon="grades"
        title={t("record.title")}
        description={t("record.description")}
        action={<Link className="hero-action-button hero-action-secondary" to="/grades">{t("record.currentGrades")}</Link>}
      />

      <section className="academic-record-panel" aria-labelledby="academic-record-heading">
        <div className="academic-record-panel-heading">
          <div>
            <span className="academic-record-eyebrow">{t("record.eyebrow")}</span>
            <h2 id="academic-record-heading">{t("record.resultsTitle")}</h2>
          </div>
          <span className="academic-record-count">
            {t("record.recordsCount", { count: visibleRecords.length })}
          </span>
        </div>

        <div className="academic-record-filters">
          <label>
            <span>{t("record.yearFilter")}</span>
            <select value={yearId} onChange={(event) => changeYear(event.target.value)}>
              <option value="">{t("record.allYears")}</option>
              {years.map((year) => <option key={year.id} value={year.id}>{year.name}</option>)}
            </select>
          </label>
          <label>
            <span>{t("record.termFilter")}</span>
            <select value={termId} onChange={(event) => setTermId(event.target.value)}>
              <option value="">{t("record.allTerms")}</option>
              {terms.map((term) => (
                <option key={term.id} value={term.id}>
                  {term.name}{yearId ? "" : ` · ${term.academicYearName}`}
                </option>
              ))}
            </select>
          </label>
        </div>

        {query.isPending && records.length === 0 ? (
          <div className="academic-record-skeleton-list" aria-busy="true" aria-label={t("record.loading")}>
            <i /><i /><i />
          </div>
        ) : query.isError ? (
          <div className="work-state work-state-error" role="alert">
            <span>{t("record.loadError")}</span>
            <button type="button" onClick={() => void query.refetch()}>{t("record.retry")}</button>
          </div>
        ) : records.length === 0 ? (
          <div className="work-state work-state-empty">
            <span className="empty-icon"><AcademicIcon name="grades" size={24} /></span>
            <h2>{t("record.emptyTitle")}</h2>
            <p>{t("record.emptyDescription")}</p>
          </div>
        ) : visibleRecords.length === 0 ? (
          <div className="academic-record-filter-empty">
            <p>{t("record.noFilterResults")}</p>
            <button type="button" onClick={() => { setYearId(""); setTermId(""); }}>
              {t("record.clearFilters")}
            </button>
          </div>
        ) : (
          <>
            <div className="academic-record-table-wrap">
              <table className="academic-record-table">
                <caption className="sr-only">{t("record.tableLabel")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("record.subject")}</th>
                    <th scope="col">{t("record.year")}</th>
                    <th scope="col">{t("record.term")}</th>
                    <th scope="col">{t("record.result")}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRecords.map((record) => (
                    <RecordRow key={record.subjectOfferingId} record={record} />
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="academic-record-mobile-list" aria-label={t("record.tableLabel")}>
              {visibleRecords.map((record) => (
                <li key={record.subjectOfferingId}>
                  <Link to={`/grades/${record.subjectOfferingId}`} dir="auto">
                    <span className="academic-record-mobile-icon"><AcademicIcon name="book" size={20} /></span>
                    <span className="academic-record-mobile-copy">
                      <strong>{record.subjectName}</strong>
                      <small>{record.academicYear.name} · {record.term.name}</small>
                    </span>
                    <RecordValue record={record} />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {query.data?.hasMore && (
          <div className="academic-record-load-more">
            <button
              type="button"
              disabled={query.isFetching}
              onClick={() => setOffset((current) => current + PAGE_SIZE)}
            >
              {query.isFetching ? t("record.loadingMore") : t("record.loadMore")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function RecordRow({ record }: { record: StudentGradesOfferingSummary }): React.JSX.Element {
  return (
    <tr>
      <td><Link to={`/grades/${record.subjectOfferingId}`} dir="auto">{record.subjectName}</Link></td>
      <td>{record.academicYear.name}</td>
      <td>{record.term.name}</td>
      <td><RecordValue record={record} /></td>
    </tr>
  );
}

function RecordValue({ record }: { record: StudentGradesOfferingSummary }): React.JSX.Element {
  const { t } = useTranslation("grades");
  if (!record.overall) {
    return <span className="academic-record-unreleased">{t("record.noReleasedResult")}</span>;
  }
  return (
    <span className="academic-record-value" dir="ltr">
      <strong>{formatPoints(record.overall.earnedPoints)} / {formatPoints(record.overall.maxPoints)}</strong>
      <small>{formatPercentage(record.overall.percentage)}</small>
    </span>
  );
}
