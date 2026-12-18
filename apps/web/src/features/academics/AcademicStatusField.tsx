import { useId } from "react";
import { useTranslation } from "react-i18next";

interface AcademicStatusFieldProps {
  label: string;
  value: "active" | "archived";
  onChange: (value: "active" | "archived") => void;
  disabled?: boolean;
  error?: string;
}

export function AcademicStatusField({
  label,
  value,
  onChange,
  disabled,
  error,
}: AcademicStatusFieldProps): React.JSX.Element {
  const { t } = useTranslation("academics");
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-medium text-gray-700"
      >
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) =>
          onChange(e.target.value as "active" | "archived")
        }
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500"
      >
        <option value="active">{t("status.active")}</option>
        <option value="archived">{t("status.archived")}</option>
      </select>
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
