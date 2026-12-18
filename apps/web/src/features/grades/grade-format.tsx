import type { GradeOverall } from "@education-template/shared";
import { formatNumber } from "@/features/localization/formatters";
import { useTranslation } from "react-i18next";

export function formatPoints(points: number | null): string {
  if (points === null) return "—";
  const rounded = Number.isInteger(points) ? points : Math.round(points * 100) / 100;
  return formatNumber(rounded, undefined, { maximumFractionDigits: 2 });
}

export function formatPercentage(percentage: number | null): string {
  if (percentage === null) return "—";
  const rounded = Number.isInteger(percentage)
    ? percentage
    : Math.round(percentage * 100) / 100;
  return `${formatNumber(rounded, undefined, { maximumFractionDigits: 2 })}%`;
}

export function OverallSummary({ overall }: { overall: GradeOverall }) {
  const { t } = useTranslation("grades");
  if (!overall) return <div className="gradebook-summary-empty">{t("roster.noResults")}</div>;
  return (
    <section className="gradebook-overall-summary" aria-label={t("overallLabel")}>
      <div className="gradebook-overall-copy">
        <span>{t("overallLabel")}</span>
        <strong>{formatPoints(overall.earnedPoints)}<i>/</i>{formatPoints(overall.maxPoints)}</strong>
      </div>
      <div className="gradebook-overall-percentage">
        <strong>{formatPercentage(overall.percentage)}</strong>
        <progress value={overall.percentage} max={100} aria-label={t("student.overallPercentage")} />
      </div>
    </section>
  );
}