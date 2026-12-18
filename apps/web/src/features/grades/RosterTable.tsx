import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ManagerGradebookDetail, GradeRosterRow } from "@education-template/shared";
import { useGradeGate } from "./grade-gate";
import { useSaveSingleGradeEntry, useBulkSaveGradeEntries } from "./use-grade-management";
import { formatPoints, formatPercentage } from "./grade-format";
import { formatNumber } from "@/features/localization/formatters";

export function RosterTable({
  data,
  gate,
  offset,
  onOffsetChange,
}: {
  data: ManagerGradebookDetail;
  gate: ReturnType<typeof useGradeGate>;
  offset: number;
  onOffsetChange: (next: number) => void;
}) {
  const { t } = useTranslation("grades");
  const readOnly = data.offeringStatus === "archived" || !gate.canManage;
  const [matrixItemId, setMatrixItemId] = useState<string | null>(null);
  const [showBulk, setShowBulk] = useState(false);

  if (data.roster.rows.length === 0) {
    return <p className="text-sm text-gray-600">{t("roster.empty")}</p>;
  }

  return (
    <section aria-label={t("roster.aria")}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t("roster.title")}</h2>
        <select
          aria-label={t("roster.matrixGradeItem")}
          value={matrixItemId ?? ""}
          onChange={(e) => {
            setMatrixItemId(e.target.value || null);
            setShowBulk(Boolean(e.target.value));
          }}
          className="rounded border px-2 py-1 text-sm"
        >
          <option value="">{t("roster.selectGradeItem")}</option>
          {data.items.map((item) => (
            <option key={item.gradeItemId} value={item.gradeItemId}>
              {item.name}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 overflow-x-auto rounded border bg-white">
        <table tabIndex={0} className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b bg-gray-50 text-start text-xs text-gray-600">
              <th className="p-2">{t("roster.learner")}</th>
              <th className="p-2">{t("roster.status")}</th>
              <th className="p-2">{t("roster.overall")}</th>
              {matrixItemId && <th className="p-2">{t("roster.matrixEntry")}</th>}
            </tr>
          </thead>
          <tbody>
            {data.roster.rows.map((row) => (
              <RosterRow
                key={row.offeringEnrollmentId}
                row={row}
                matrixItemId={matrixItemId}
                readOnly={readOnly}
              />
            ))}
          </tbody>
        </table>
      </div>

      {matrixItemId && showBulk && !readOnly ? (
        <BulkSaveBar key={matrixItemId} gradeItemId={matrixItemId} rows={data.roster.rows} />
      ) : null}

      <div className="mt-3 flex gap-3">
        <button
          onClick={() => onOffsetChange(Math.max(0, offset - data.roster.limit))}
          disabled={!offset}
          className="rounded bg-gray-200 px-3 py-1.5 text-sm hover:bg-gray-300 disabled:opacity-50"
        >
          {t("pagination.previous")}
        </button>
        <button
          onClick={() => onOffsetChange(offset + data.roster.limit)}
          disabled={!data.roster.hasMore}
          className="rounded bg-gray-200 px-3 py-1.5 text-sm hover:bg-gray-300 disabled:opacity-50"
        >
          {t("pagination.next")}
        </button>
      </div>
    </section>
  );
}

function BulkSaveBar({
  gradeItemId,
  rows,
}: {
  gradeItemId: string;
  rows: GradeRosterRow[];
}) {
  const { t } = useTranslation("grades");
  const bulkSave = useBulkSaveGradeEntries(gradeItemId);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const gate = useGradeGate();

  if (!gate.canManage) return null;

  const submit = () => {
    const entries = Object.entries(drafts)
      .filter(([, raw]) => raw !== undefined && raw.trim() !== "" && raw !== "\u2014")
      .map(([offeringEnrollmentId, raw]) => ({
        offeringEnrollmentId,
        points: raw === "" ? null : Number(raw),
      }));
    bulkSave.mutate({ entries }, { onSuccess: () => setDrafts({}) });
  };

  return (
    <div className="rounded border bg-white p-3 mt-3">
      <p className="mb-2 text-sm font-medium">
        {t("roster.bulkEdit", { count: rows.length, formattedCount: formatNumber(rows.length) })}
      </p>
      <div className="space-y-1">
        {rows.map((row) => (
          <div key={row.offeringEnrollmentId} className="flex items-center justify-between text-sm">
            <span dir="auto" className="truncate">{row.displayName}</span>
            <input
              aria-label={t("roster.bulkPointsFor", { name: row.displayName })}
              type="number"
              min="0"
              step="0.01"
              placeholder={formatPoints(null)}
              value={drafts[row.offeringEnrollmentId] ?? ""}
              onChange={(e) =>
                setDrafts((d) => ({ ...d, [row.offeringEnrollmentId]: e.target.value }))
              }
              dir="ltr"
              className="w-24 rounded border px-2 py-1 text-end"
            />
          </div>
        ))}
      </div>
      <button
        onClick={submit}
        disabled={bulkSave.isPending}
        className="mt-3 rounded bg-blue-700 px-3 py-1.5 text-sm text-white hover:bg-blue-800 disabled:opacity-50"
      >
        {bulkSave.isPending ? t("actions.saving") : t("actions.save")}
      </button>
      {bulkSave.isSuccess && (
        <p className="mt-2 text-xs text-green-700">
          {t("bulkSummary", {
            created: formatNumber(bulkSave.data.created.length),
            updated: formatNumber(bulkSave.data.updated.length),
            cleared: formatNumber(bulkSave.data.cleared.length),
            unchanged: formatNumber(bulkSave.data.unchanged.length),
          })}
        </p>
      )}
    </div>
  );
}

function RosterRow({
  row,
  matrixItemId,
  readOnly,
}: {
  row: GradeRosterRow;
  matrixItemId: string | null;
  readOnly: boolean;
}) {
  const { t } = useTranslation("grades");
  const entry = matrixItemId
    ? row.entries.find((e) => e.gradeItemId === matrixItemId)
    : undefined;
  const singleSave = useSaveSingleGradeEntry(matrixItemId!);
  const [draft, setDraft] = useState<string | null>(null);

  const current = draft ?? (entry === undefined ? null : entry.points === null ? "\u2014" : formatPoints(entry.points));

  const save = () => {
    const parsed = draft === null || draft === "" ? null : Number(draft);
    singleSave.mutate(
      { offeringEnrollmentId: row.offeringEnrollmentId, body: { points: parsed } },
      { onSuccess: () => setDraft(null) },
    );
  };

  return (
    <tr className="border-b last:border-0">
      <td data-label={t("roster.learner")} className="p-2 font-medium"><bdi dir="auto">{row.displayName}</bdi></td>
      <td data-label={t("roster.status")} className="p-2">
        {row.enrollmentStatus === "active"
          ? t("status.active")
          : row.enrollmentStatus === "completed"
            ? t("status.completed")
            : t("status.withdrawn")}
      </td>
      <td data-label={t("roster.overall")} className="p-2">
        {row.overall
          ? `${formatPoints(row.overall.earnedPoints)}/${formatPoints(row.overall.maxPoints)} (${formatPercentage(row.overall.percentage)})`
          : formatPoints(null)}
      </td>
      {matrixItemId && (
        <td data-label={t("roster.matrixEntry")} className="p-2">
          {readOnly ? (
            <span className="text-gray-600">{entry ? formatPoints(entry.points) : formatPoints(null)}</span>
          ) : (
            <div className="flex items-center gap-1">
              <input
                aria-label={t("roster.pointValueFor", { name: row.displayName })}
                type="number"
                min="0"
                step="0.01"
                value={current === "\u2014" ? "" : current ?? ""}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={save}
              dir="ltr"
              className="w-24 rounded border px-2 py-1 text-end"
              />
              {entry && entry.points !== null && (
                <button
                  onClick={() => {
                    setDraft(null);
                    singleSave.mutate({
                      offeringEnrollmentId: row.offeringEnrollmentId,
                      body: { points: null },
                    });
                  }}
                  disabled={singleSave.isPending}
                  className="rounded bg-gray-200 px-2 py-1 text-xs hover:bg-gray-300 disabled:opacity-50"
                >
                  {t("actions.clear")}
                </button>
              )}
            </div>
          )}
        </td>
      )}
    </tr>
  );
}
