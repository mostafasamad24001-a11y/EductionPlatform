import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useGradeGate } from "./grade-gate";
import { useCreateGradeItem } from "./use-grade-management";
import type { CreateGradeItemRequest } from "@education-template/shared";

export function GradeItemForm({
  offeringId,
  onDone,
}: {
  offeringId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation("grades");
  const gate = useGradeGate();
  const create = useCreateGradeItem(offeringId);
  const [sourceType, setSourceType] = useState<"manual" | "assessment">("manual");
  const [name, setName] = useState("");
  const [maxPoints, setMaxPoints] = useState("");
  const [sourceAssessmentId, setSourceAssessmentId] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!gate.canManage) {
    return (
      <p role="alert" className="text-sm text-gray-600">
        {t("validation.managementUnavailable")}
      </p>
    );
  }

  const submit = () => {
    if (!name.trim()) {
      setError(t("validation.nameRequired"));
      return;
    }
    const body: CreateGradeItemRequest =
      sourceType === "manual"
        ? { name: name.trim(), sourceType: "manual", maxPoints: Number(maxPoints) }
        : { name: name.trim(), sourceType: "assessment", sourceAssessmentId };
    create.mutate(body, {
      onError: () => setError(t("item.createFailed")),
      onSuccess: () => {
        setName("");
        setMaxPoints("");
        setSourceAssessmentId("");
        setError(null);
        onDone();
      },
    });
  };

  return (
    <div className="rounded border bg-white p-4 space-y-3">
      <div className="flex gap-3 text-sm">
        {(["manual", "assessment"] as const).map((kind) => (
          <label key={kind} className="flex items-center gap-1">
            <input
              type="radio"
              name="sourceType"
              checked={sourceType === kind}
              onChange={() => setSourceType(kind)}
            />
            {kind === "manual" ? t("item.manual") : t("item.assessment")}
          </label>
        ))}
      </div>
      <input
        aria-label={t("item.nameLabel")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={t("item.name")}
        className="w-full rounded border px-2 py-1 text-sm"
      />
      {sourceType === "manual" ? (
        <input
          aria-label={t("item.maxPointsLabel")}
          value={maxPoints}
          onChange={(e) => setMaxPoints(e.target.value)}
          placeholder={t("item.maxPointsPlaceholder")}
          type="number"
          min="0"
          step="0.01"
          className="w-full rounded border px-2 py-1 text-sm"
        />
      ) : (
        <input
          aria-label={t("item.sourceAssessmentId")}
          value={sourceAssessmentId}
          onChange={(e) => setSourceAssessmentId(e.target.value)}
          placeholder={t("item.sourceAssessmentId")}
          className="w-full rounded border px-2 py-1 text-sm"
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          onClick={submit}
          disabled={create.isPending}
          className="rounded bg-green-600 px-3 py-1.5 text-sm text-white hover:bg-green-700 disabled:opacity-50"
        >
          {t("validation.addItem")}
        </button>
        <button
          onClick={onDone}
          className="rounded bg-gray-200 px-3 py-1.5 text-sm hover:bg-gray-300"
        >
          {t("validation.cancel")}
        </button>
      </div>
    </div>
  );
}