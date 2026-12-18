import { useTranslation } from "react-i18next";
import type { AuditLogAction, AuditLogResourceType } from "@education-template/shared";
import {
  AUDIT_LOG_ACTIONS,
  AUDIT_LOG_RESOURCE_TYPES,
  auditActionLabel,
  auditEntityLabel,
} from "./audit-log-labels";
import type { AuditLogFilters } from "./audit-log-keys";

const FIELD_CLASS =
  "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

type AuditLogFiltersProps = {
  value: AuditLogFilters;
  onChange: (next: AuditLogFilters) => void;
  onApply: () => void;
  onClear: () => void;
};

export function AuditLogFilterControls({
  value,
  onChange,
  onApply,
  onClear,
}: AuditLogFiltersProps): React.JSX.Element {
  const { t } = useTranslation("audit-log");

  const set = <K extends keyof AuditLogFilters>(key: K, next: AuditLogFilters[K]) => {
    onChange({ ...value, [key]: next });
  };

  return (
    <section
      aria-label={t("filters.title")}
      className="rounded-md border border-gray-200 bg-white p-4"
    >
      <h2 className="mb-3 text-sm font-semibold text-gray-700">{t("filters.title")}</h2>
      <div className="flex flex-wrap gap-3">
        <div className="min-w-40 flex-1">
          <label className="mb-1 block text-xs font-medium text-gray-600" htmlFor="audit-filter-actor">
            {t("filters.actorMembershipId")}
          </label>
          <input
            id="audit-filter-actor"
            type="text"
            dir="ltr"
            value={value.actorMembershipId}
            onChange={(e) => set("actorMembershipId", e.target.value)}
            className={FIELD_CLASS}
          />
        </div>
        <div className="min-w-40 flex-1">
          <label className="mb-1 block text-xs font-medium text-gray-600" htmlFor="audit-filter-action">
            {t("filters.action")}
          </label>
          <select
            id="audit-filter-action"
            value={value.action}
            onChange={(e) => set("action", e.target.value as AuditLogAction | "")}
            className={FIELD_CLASS}
          >
            <option value="">{t("filters.all")}</option>
            {AUDIT_LOG_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {auditActionLabel(t, action)}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-40 flex-1">
          <label className="mb-1 block text-xs font-medium text-gray-600" htmlFor="audit-filter-entity">
            {t("filters.resourceType")}
          </label>
          <select
            id="audit-filter-entity"
            value={value.resourceType}
            onChange={(e) => set("resourceType", e.target.value as AuditLogResourceType | "")}
            className={FIELD_CLASS}
          >
            <option value="">{t("filters.all")}</option>
            {AUDIT_LOG_RESOURCE_TYPES.map((entity) => (
              <option key={entity} value={entity}>
                {auditEntityLabel(t, entity)}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-36">
          <label className="mb-1 block text-xs font-medium text-gray-600" htmlFor="audit-filter-from">
            {t("filters.from")}
          </label>
          <input
            id="audit-filter-from"
            type="date"
            value={value.from}
            onChange={(e) => set("from", e.target.value)}
            className={FIELD_CLASS}
          />
        </div>
        <div className="min-w-36">
          <label className="mb-1 block text-xs font-medium text-gray-600" htmlFor="audit-filter-to">
            {t("filters.to")}
          </label>
          <input
            id="audit-filter-to"
            type="date"
            value={value.to}
            onChange={(e) => set("to", e.target.value)}
            className={FIELD_CLASS}
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onApply}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          {t("filters.apply")}
        </button>
        <button
          type="button"
          onClick={onClear}
          className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          {t("filters.clear")}
        </button>
      </div>
    </section>
  );
}
