import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { RolloverPreviewResponse } from "@education-template/shared";
import { PermissionGuard } from "@/features/authorization";
import { AcademicPageHeader } from "./AcademicPageHeader";
import { AcademicEmptyState } from "./AcademicEmptyState";
import { AcademicErrorState, AcademicLoadingState } from "./AcademicErrorState";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { useAcademicYears } from "./use-academic-years";
import { useCurrentAcademicYear } from "./use-academic-context";
import {
  useAcademicYearRolloverHistory,
  useExecuteAcademicYearRollover,
  usePreviewAcademicYearRollover,
} from "./use-academic-year-rollover";
import { formatAcademicDate } from "./format-date";
import { formatNumber } from "../localization/formatters";
import { mapAcademicError } from "./academic-error-map";

function RolloverPreview({
  preview,
  t,
}: {
  preview: RolloverPreviewResponse;
  t: ReturnType<typeof useTranslation<"academics">>["t"];
}): React.JSX.Element {
  const hasIssues = preview.blockers.length > 0 || preview.warnings.length > 0;
  // Derive these counts from the detailed preview rows: the server's
  // cohortsToProgress summary currently reflects offering carry-forwards.
  const cohortsToProgress = preview.cohortProgressions.filter((cohort) => cohort.destinationAction === "progress").length;
  const cohortsToGraduate = preview.cohortProgressions.filter((cohort) => cohort.destinationAction === "graduate").length;
  const offeringsToCreate = preview.offeringCarryForwards.filter((offering) => offering.action === "create").length;
  const offeringsToReuse = preview.offeringCarryForwards.filter((offering) => offering.action === "reuse").length;

  return (
    <section className="rollover-preview" aria-labelledby="rollover-preview-heading">
      <div className="rollover-section-heading">
        <div>
          <p className="rollover-eyebrow">{t("rollover.previewEyebrow")}</p>
          <h2 id="rollover-preview-heading">{t("rollover.previewTitle")}</h2>
        </div>
        <span className={`rollover-readiness ${preview.blockers.length ? "is-blocked" : "is-ready"}`}>
          {preview.blockers.length ? t("rollover.blocked") : t("rollover.ready")}
        </span>
      </div>

      <div className="rollover-year-pair">
        <div className="rollover-year-card">
          <span>{t("rollover.sourceYear")}</span>
          <strong dir="auto">{preview.sourceYear.name}</strong>
          <small>{formatAcademicDate(preview.sourceYear.startDate)} – {formatAcademicDate(preview.sourceYear.endDate)}</small>
        </div>
        <span className="rollover-transition" aria-hidden="true">→</span>
        <div className="rollover-year-card is-destination">
          <span>{t("rollover.destinationYear")}</span>
          <strong dir="auto">{preview.destinationYear.name}</strong>
          <small>{formatAcademicDate(preview.destinationYear.startDate)} – {formatAcademicDate(preview.destinationYear.endDate)}</small>
        </div>
      </div>

      <div className="rollover-summary-grid">
        <div><strong>{formatNumber(cohortsToProgress)}</strong><span>{t("rollover.cohortsToProgress")}</span></div>
        <div><strong>{formatNumber(cohortsToGraduate)}</strong><span>{t("rollover.cohortsToGraduate")}</span></div>
        <div><strong>{formatNumber(offeringsToCreate)}</strong><span>{t("rollover.offeringsToCreate")}</span></div>
        <div><strong>{formatNumber(offeringsToReuse)}</strong><span>{t("rollover.offeringsToReuse")}</span></div>
      </div>

      {hasIssues && (
        <div className={`rollover-notice ${preview.blockers.length ? "is-blocked" : ""}`} role="status">
          <strong>{preview.blockers.length ? t("rollover.blockerNoticeTitle") : t("rollover.warningNoticeTitle")}</strong>
          <p>{preview.blockers.length
            ? t("rollover.blockerNoticeBody", { count: formatNumber(preview.blockers.length) })
            : t("rollover.warningNoticeBody", { count: formatNumber(preview.warnings.length) })}
          </p>
        </div>
      )}

      <details className="rollover-details">
        <summary>{t("rollover.reviewDetails")}</summary>
        <div className="rollover-detail-grid">
          <section>
            <h3>{t("rollover.termMappings", { count: formatNumber(preview.termMappings.length) })}</h3>
            {preview.termMappings.length ? (
              <ul>
                {preview.termMappings.map((term) => (
                  <li key={term.sourceTermId} className={term.missing ? "is-missing" : ""}>
                    <span dir="auto">{term.sourceTermName}</span>
                    <span aria-hidden="true">→</span>
                    <span dir="auto">{term.destinationTermName ?? t("rollover.noMatchingTerm")}</span>
                  </li>
                ))}
              </ul>
            ) : <p>{t("rollover.noTerms")}</p>}
          </section>
          <section>
            <h3>{t("rollover.cohortProgressions", { count: formatNumber(preview.cohortProgressions.length) })}</h3>
            {preview.cohortProgressions.length ? (
              <ul>
                {preview.cohortProgressions.map((cohort) => (
                  <li key={cohort.sourceCohortId}>
                    <span dir="auto">{cohort.sourceCohortName}</span>
                    <span>{t(cohort.destinationAction === "progress" ? "rollover.actionProgress" : "rollover.actionGraduate")}</span>
                    {cohort.destinationLevelName && <span dir="auto">{cohort.destinationLevelName}</span>}
                  </li>
                ))}
              </ul>
            ) : <p>{t("rollover.noCohorts")}</p>}
          </section>
          <section>
            <h3>{t("rollover.offeringCarryForwards", { count: formatNumber(preview.offeringCarryForwards.length) })}</h3>
            {preview.offeringCarryForwards.length ? (
              <ul>
                {preview.offeringCarryForwards.map((offering) => (
                  <li key={offering.sourceOfferingId} className={offering.action === "conflict" ? "is-missing" : ""}>
                    <span dir="auto">{offering.sourceSubjectName}</span>
                    <span>{t(offering.action === "create" ? "rollover.actionCreate" : offering.action === "reuse" ? "rollover.actionReuse" : "rollover.actionConflict")}</span>
                    <span dir="auto">{offering.destinationCohortName ?? offering.sourceCohortName}</span>
                  </li>
                ))}
              </ul>
            ) : <p>{t("rollover.noOfferings")}</p>}
          </section>
        </div>
        {preview.blockers.length > 0 && (
          <p className="rollover-detail-hint">{t("rollover.blockerDetailsHint")}</p>
        )}
      </details>
    </section>
  );
}

export function AcademicYearRolloverPage(): React.JSX.Element {
  const { t, i18n } = useTranslation("academics");
  const yearsQuery = useAcademicYears();
  const currentYearQuery = useCurrentAcademicYear();
  const historyQuery = useAcademicYearRolloverHistory();
  const previewMutation = usePreviewAcademicYearRollover();
  const executeMutation = useExecuteAcademicYearRollover();
  const [destinationYearId, setDestinationYearId] = useState("");
  const [confirmExecution, setConfirmExecution] = useState(false);
  const [executionUncertain, setExecutionUncertain] = useState(false);

  const years = yearsQuery.data?.academicYears ?? [];
  const currentYear = currentYearQuery.data;
  const destinations = useMemo(
    () => years.filter((year) =>
      year.id !== currentYear?.id &&
      year.status === "active" &&
      Boolean(currentYear && year.startDate > currentYear.endDate),
    ),
    [years, currentYear],
  );
  const yearNames = useMemo(
    () => new Map(years.map((year) => [year.id, year.name])),
    [years],
  );
  const preview = previewMutation.data;
  const history = historyQuery.data?.history ?? [];
  const isLoading = yearsQuery.isPending || currentYearQuery.isPending || historyQuery.isPending;
  const firstError = [yearsQuery, currentYearQuery, historyQuery].find((query) => query.isError);

  useEffect(() => {
    if (!destinations.some((year) => year.id === destinationYearId)) {
      setDestinationYearId(destinations[0]?.id ?? "");
    }
  }, [destinationYearId, destinations]);

  const resetReview = () => {
    previewMutation.reset();
    executeMutation.reset();
    setConfirmExecution(false);
    setExecutionUncertain(false);
  };

  const handlePreview = async () => {
    if (!currentYear || !destinationYearId) return;
    setConfirmExecution(false);
    setExecutionUncertain(false);
    await previewMutation.mutateAsync({
      sourceAcademicYearId: currentYear.id,
      destinationAcademicYearId: destinationYearId,
    }).catch(() => undefined);
  };

  const handleExecute = async () => {
    if (!currentYear || !preview || !confirmExecution || preview.blockers.length > 0) return;
    setExecutionUncertain(false);
    try {
      await executeMutation.mutateAsync({
        sourceAcademicYearId: currentYear.id,
        destinationAcademicYearId: destinationYearId,
        previewHash: preview.previewHash,
      });
      setConfirmExecution(false);
    } catch {
      previewMutation.reset();
      setExecutionUncertain(true);
      setConfirmExecution(false);
    }
  };

  const formatTimestamp = (value: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

  return (
    <div className="academic-admin-page academic-rollover-page">
      <AcademicPageHeader
        title={t("rollover.title")}
        description={t("rollover.description")}
        breadcrumbs={[
          { label: t("navigation.academic"), to: "/academic" },
          { label: t("navigation.years"), to: "/academic/years" },
          { label: t("rollover.title") },
        ]}
      />

      {isLoading ? (
        <AcademicLoadingState label={t("rollover.loading")} />
      ) : firstError ? (
        <AcademicErrorState error={firstError.error} onRetry={() => {
          void yearsQuery.refetch();
          void currentYearQuery.refetch();
          void historyQuery.refetch();
        }} />
      ) : executeMutation.data ? (
        <section className="rollover-complete" role="status">
          <span className={`rollover-complete-mark ${executeMutation.data.status === "completed" ? "is-success" : "is-failed"}`} aria-hidden="true">
            {executeMutation.data.status === "completed" ? "✓" : "!"}
          </span>
          <h2>{t(executeMutation.data.status === "completed" ? "rollover.completeTitle" : "rollover.failedTitle")}</h2>
          <p>{t(executeMutation.data.status === "completed" ? "rollover.completeBody" : "rollover.failedBody")}</p>
          <div className="rollover-summary-grid">
            <div><strong>{formatNumber(executeMutation.data.summary.cohortsProgressed)}</strong><span>{t("rollover.resultProgressed")}</span></div>
            <div><strong>{formatNumber(executeMutation.data.summary.cohortsGraduated)}</strong><span>{t("rollover.resultGraduated")}</span></div>
            <div><strong>{formatNumber(executeMutation.data.summary.offeringsCreated)}</strong><span>{t("rollover.resultCreated")}</span></div>
            <div><strong>{formatNumber(executeMutation.data.summary.offeringsReused)}</strong><span>{t("rollover.resultReused")}</span></div>
          </div>
          <button type="button" className="academic-admin-secondary-button" onClick={resetReview}>{t("rollover.startAnotherReview")}</button>
        </section>
      ) : (
        <>
          <section className="rollover-workflow" aria-labelledby="rollover-setup-heading">
            <div className="rollover-section-heading">
              <div>
                <p className="rollover-eyebrow">{t("rollover.workflowEyebrow")}</p>
                <h2 id="rollover-setup-heading">{t("rollover.setupTitle")}</h2>
              </div>
              <span className="rollover-step-indicator"><b>1</b><span>{t("rollover.stepSelect")}</span><i aria-hidden="true" /><b>2</b><span>{t("rollover.stepReview")}</span><i aria-hidden="true" /><b>3</b><span>{t("rollover.stepConfirm")}</span></span>
            </div>
            {!currentYear ? (
              <AcademicEmptyState title={t("rollover.noCurrentYear")} description={t("rollover.noCurrentYearDescription")} />
            ) : (
              <>
                <div className="rollover-select-grid">
                  <label>
                    <span>{t("rollover.sourceYear")}</span>
                    <div className="rollover-source-value">
                      <strong dir="auto">{currentYear.name}</strong>
                      <AcademicStatusBadge status={currentYear.status} />
                      <small>{formatAcademicDate(currentYear.startDate)} – {formatAcademicDate(currentYear.endDate)}</small>
                    </div>
                    <small className="rollover-field-help">{t("rollover.sourceYearHelp")}</small>
                  </label>
                  <PermissionGuard permission="academics.manage">
                    <label>
                      <span>{t("rollover.destinationYear")}</span>
                      <select
                        value={destinationYearId}
                        onChange={(event) => {
                          setDestinationYearId(event.target.value);
                          resetReview();
                        }}
                        disabled={destinations.length === 0 || previewMutation.isPending || executeMutation.isPending}
                      >
                        <option value="">{t("rollover.chooseDestination")}</option>
                        {destinations.map((year) => (
                          <option key={year.id} value={year.id}>{year.name}</option>
                        ))}
                      </select>
                      <small className="rollover-field-help">{destinations.length
                        ? t("rollover.destinationYearHelp")
                        : t("rollover.noDestination")}
                      </small>
                    </label>
                  </PermissionGuard>
                </div>
                <PermissionGuard permission="academics.manage">
                  {destinations.length === 0 && (
                    <Link className="rollover-create-year-link" to="/academic/years/new">{t("rollover.createYear")}</Link>
                  )}
                  <button
                    type="button"
                    className="academic-admin-primary-button"
                    onClick={() => void handlePreview()}
                    disabled={!currentYear || !destinationYearId || previewMutation.isPending || executeMutation.isPending}
                  >
                    {previewMutation.isPending ? t("rollover.previewLoading") : t("rollover.previewAction")}
                  </button>
                </PermissionGuard>
                {previewMutation.error && (
                  <p className="rollover-error" role="alert">{mapAcademicError(previewMutation.error)}</p>
                )}
              </>
            )}
          </section>

          {executionUncertain && (
            <div className="rollover-notice is-blocked" role="alert">
              <strong>{t("rollover.uncertainTitle")}</strong>
              <p>{t("rollover.uncertainBody")}</p>
            </div>
          )}

          {preview && (
            <>
              <RolloverPreview preview={preview} t={t} />
              <section className="rollover-final-review">
                <div>
                  <strong>{t("rollover.historySafetyTitle")}</strong>
                  <p>{t("rollover.historySafetyBody")}</p>
                </div>
                {preview.blockers.length > 0 ? (
                  <p className="rollover-final-blocked">{t("rollover.executionBlocked")}</p>
                ) : (
                  <PermissionGuard permission="academics.manage">
                    <label className="rollover-confirm-check">
                      <input
                        type="checkbox"
                        checked={confirmExecution}
                        onChange={(event) => setConfirmExecution(event.target.checked)}
                      />
                      <span>{t("rollover.confirmText", { source: preview.sourceYear.name, destination: preview.destinationYear.name })}</span>
                    </label>
                    <button
                      type="button"
                      className="academic-admin-danger-button"
                      onClick={() => void handleExecute()}
                      disabled={!confirmExecution || executeMutation.isPending}
                    >
                      {executeMutation.isPending ? t("rollover.executeLoading") : t("rollover.executeAction")}
                    </button>
                  </PermissionGuard>
                )}
                {executeMutation.error && (
                  <p className="rollover-error" role="alert">{mapAcademicError(executeMutation.error)}</p>
                )}
              </section>
            </>
          )}

          <section className="rollover-history" aria-labelledby="rollover-history-heading">
            <div className="rollover-section-heading">
              <div>
                <p className="rollover-eyebrow">{t("rollover.historyEyebrow")}</p>
                <h2 id="rollover-history-heading">{t("rollover.historyTitle")}</h2>
              </div>
            </div>
            {history.length === 0 ? (
              <p className="rollover-history-empty">{t("rollover.historyEmpty")}</p>
            ) : (
              <div className="rollover-history-list">
                {history.map((item) => (
                  <article className="rollover-history-row" key={item.id}>
                    <div>
                      <strong dir="auto">{yearNames.get(item.sourceAcademicYearId) ?? t("rollover.unknownYear")} <span aria-hidden="true">→</span> {yearNames.get(item.destinationAcademicYearId) ?? t("rollover.unknownYear")}</strong>
                      <small>{formatTimestamp(item.completedAt ?? item.startedAt)}</small>
                    </div>
                    <span className={`rollover-history-status is-${item.status}`}>{t(`rollover.historyStatus.${item.status}`)}</span>
                    <p>{t("rollover.historySummary", {
                      progressed: formatNumber(item.summary.cohortsProgressed),
                      graduated: formatNumber(item.summary.cohortsGraduated),
                      created: formatNumber(item.summary.offeringsCreated),
                      reused: formatNumber(item.summary.offeringsReused),
                    })}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
