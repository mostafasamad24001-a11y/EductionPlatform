import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGradeGate } from "./grade-gate";
import { useGradeItemHistory } from "./use-grade-management";
import type { GradeHistoryRow } from "@education-template/shared";
import { formatPoints } from "./grade-format";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";

export function GradeItemHistoryDrawer({
  gradeItemId,
  name,
  onClose,
}: {
  gradeItemId: string;
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("grades");
  const gate = useGradeGate();
  const { formatStamp } = useInstitutionDateFormatters();
  const [offset, setOffset] = useState(0);
  const query = useGradeItemHistory(gradeItemId, { limit: 20, offset });

  if (!gate.canReadAuthorized) {
    return (
      <p role="alert" className="text-sm text-gray-600">
        {t("history.unavailable")}
      </p>
    );
  }

  return (
    <div className="rounded border bg-white p-4">
      <div className="flex items-start justify-between">
        <h3 className="font-semibold">{t("history.title", { name })}</h3>
        <button onClick={onClose} aria-label={t("history.close")} className="text-gray-500 hover:text-gray-700">
          \u00d7
        </button>
      </div>

      {query.isPending ? (
        <p className="text-sm text-gray-500">{t("history.loading")}</p>
      ) : query.isError ? (
        <p role="alert" className="text-sm text-red-600">
          {t("history.loadError")}
        </p>
      ) : !query.data?.history.length ? (
        <p className="text-sm text-gray-500">{t("history.empty")}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {query.data.history.map((row: GradeHistoryRow) => (
            <li key={row.id} className="rounded bg-gray-50 p-2 text-sm">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-medium">
                  {row.action === "created" ? t("history.created") : row.action === "updated" ? t("history.updated") : t("history.cleared")}
                </span>
                <span className="text-xs text-gray-500">{formatStamp(row.occurredAt)}</span>
              </div>
              <p className="mt-1 text-gray-600">
                {formatPoints(row.pointsBefore)} \u2192 {formatPoints(row.pointsAfter)}{" "}
                <span className="ms-1 text-xs text-gray-400">
                  · {row.changeOrigin === "manual" ? t("history.manual") : t("history.assessmentSync")} · <bdi dir="auto">{row.actor.displayName}</bdi>
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex gap-2">
        <button
          onClick={() => setOffset(Math.max(0, offset - 20))}
          disabled={!offset}
          className="rounded bg-gray-200 px-2 py-1 text-xs hover:bg-gray-300 disabled:opacity-50"
        >
          {t("pagination.previous")}
        </button>
        <button
          onClick={() => setOffset(offset + 20)}
          disabled={!(query.data?.history.length === 20)}
          className="rounded bg-gray-200 px-2 py-1 text-xs hover:bg-gray-300 disabled:opacity-50"
        >
          {t("pagination.next")}
        </button>
      </div>
    </div>
  );
}