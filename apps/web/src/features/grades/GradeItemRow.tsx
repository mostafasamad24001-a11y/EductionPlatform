import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ManagerGradeItem } from "@education-template/shared";
import { usePatchGradeItem, useDeleteGradeItem, useSyncGradeItem } from "./use-grade-management";
import { GradeItemHistoryDrawer } from "./grade-history-drawer";
import { formatPoints } from "./grade-format";

export function GradeItemRow({ item, readOnly }: { item: ManagerGradeItem; readOnly: boolean }) {
  const { t } = useTranslation("grades");
  const patch = usePatchGradeItem();
  const deleteItem = useDeleteGradeItem();
  const sync = useSyncGradeItem(item.gradeItemId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(item.name);

  const lifecycle = (
    <>
      {item.status === "draft" && (
        <button
          onClick={() => patch.mutate({ gradeItemId: item.gradeItemId, body: { status: "released" } })}
          disabled={readOnly}
          className="rounded bg-green-100 px-2 py-1 text-xs font-medium text-green-700 disabled:opacity-50"
        >
          {t("item.release")}
        </button>
      )}
      {item.status !== "archived" && (
        <button
          onClick={() => patch.mutate({ gradeItemId: item.gradeItemId, body: { status: "archived" } })}
          disabled={readOnly}
          className="rounded bg-gray-100 px-2 py-1 text-xs font-medium text-gray-600 disabled:opacity-50"
        >
          {t("item.archive")}
        </button>
      )}
      {item.sourceType === "assessment" && item.status === "draft" && (
        <button
          onClick={() => sync.mutate()}
          disabled={readOnly || sync.isPending}
          className="rounded bg-blue-100 px-2 py-1 text-xs font-medium text-blue-700 disabled:opacity-50"
        >
          {sync.isPending ? t("item.syncing") : t("item.syncAssessment")}
        </button>
      )}
      {item.status === "draft" && (
        <button
          onClick={() => deleteItem.mutate(item.gradeItemId)}
          disabled={readOnly}
          className="rounded bg-red-100 px-2 py-1 text-xs font-medium text-red-600 disabled:opacity-50"
        >
          {t("item.delete")}
        </button>
      )}
    </>
  );

  return (
    <li className="grade-item-card rounded border bg-white p-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold">{editingName ? (
            <input
              aria-label={t("item.name")}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="rounded border px-2 py-0.5 text-sm"
            />
          ) : (
            item.name
          )}</span>
          <span className="ms-2 rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
            {item.status === "draft"
              ? t("item.draft")
              : item.status === "released"
                ? t("item.released")
                : t("item.archived")}
          </span>
          <span className="ms-1 text-xs text-gray-400">
            {item.sourceType === "assessment" ? t("item.assessment") : t("item.manual")}
          </span>
        </div>
        <div className="flex flex-wrap gap-1">
          {item.sourceAssessment ? (
            <span className="text-xs text-gray-500">
              {t("item.from", { name: item.sourceAssessment.title })}
            </span>
          ) : (
            <span className="text-xs text-gray-400">
              {t("item.maxPoints", { points: formatPoints(item.maxPoints) })}
            </span>
          )}
          {!readOnly && item.status !== "archived" && (
            editingName ? (
              <>
                <button
                  onClick={() => {
                    patch.mutate({ gradeItemId: item.gradeItemId, body: { name: nameDraft } });
                    setEditingName(false);
                  }}
                  className="rounded bg-gray-200 px-2 py-1 text-xs hover:bg-gray-300"
                >
                  {t("item.save")}
                </button>
                <button
                  onClick={() => {
                    setNameDraft(item.name);
                    setEditingName(false);
                  }}
                  className="rounded px-2 py-1 text-xs hover:bg-gray-100"
                >
                  {t("item.cancel")}
                </button>
              </>
            ) : (
              <button
                onClick={() => setEditingName(true)}
                className="rounded bg-gray-200 px-2 py-1 text-xs hover:bg-gray-300"
              >
                {t("item.rename")}
              </button>
            )
          )}
          <button
            onClick={() => setHistoryOpen((v) => !v)}
            className="rounded bg-gray-200 px-2 py-1 text-xs hover:bg-gray-300"
          >
            {t("item.history")}
          </button>
        </div>
      </div>
      <div className="flex gap-2">{lifecycle}</div>
      {historyOpen && (
        <GradeItemHistoryDrawer
          gradeItemId={item.gradeItemId}
          name={item.name}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </li>
  );
}
