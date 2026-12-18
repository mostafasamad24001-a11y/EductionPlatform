import { useInstitution } from "./InstitutionProvider";
import { useTranslation } from "react-i18next";

/**
 * InstitutionSelector — minimal UI for choosing an institution.
 *
 * Responsibilities:
 * - Show selection when 2+ selectable institutions exist
 * - Auto-select when exactly 1 exists (no UI needed)
 * - Show no-institution state when 0 exist
 * - Accessible, keyboard usable
 *
 * This is a minimal proof implementation.
 * Product UI will be designed later.
 */
export function InstitutionSelector(): React.JSX.Element | null {
  const { t } = useTranslation("institutions");
  const {
    selectableInstitutions,
    selectedInstitution,
    isLoading,
    isReady,
    selectInstitution,
  } = useInstitution();

  // Don't render until selection is ready
  if (!isReady) return null;

  // Loading state
  if (isLoading) {
    return (
      <div className="rounded-md border border-gray-200 bg-white p-4">
        <p className="text-sm text-gray-500">{t("selector.loading")}</p>
      </div>
    );
  }

  // Zero institutions — no selection UI needed
  if (selectableInstitutions.length === 0) {
    return (
      <div className="rounded-md border border-gray-200 bg-white p-4">
        <p className="text-sm text-gray-600">
          {t("selector.noAccess")}
        </p>
      </div>
    );
  }

  // Single institution — auto-selected, minimal indicator
  if (selectableInstitutions.length === 1 && selectedInstitution) {
    return (
      <div className="rounded-md border border-gray-200 bg-white p-4">
        <p className="text-sm text-gray-500">{t("selector.institution")}</p>
        <p className="mt-1 text-sm font-medium text-gray-900">
          <span dir="auto">{selectedInstitution.name}</span>
        </p>
      </div>
    );
  }

  // Multiple institutions — show selection
  return (
    <div className="rounded-md border border-gray-200 bg-white p-4">
      <label
        htmlFor="institution-select"
        className="block text-sm font-medium text-gray-700"
      >
        {t("selector.select")}
      </label>
      <select
        id="institution-select"
        value={selectedInstitution?.id ?? ""}
        onChange={(e) => {
          if (e.target.value) selectInstitution(e.target.value);
        }}
        className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
      >
        <option value="">{t("selector.choose")}</option>
        {selectableInstitutions.map((inst) => (
          <option key={inst.id} value={inst.id} dir="auto">
            {inst.name}
          </option>
        ))}
      </select>
    </div>
  );
}
