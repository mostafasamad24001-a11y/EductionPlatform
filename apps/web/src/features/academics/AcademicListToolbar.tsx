import type { ReactNode } from "react";

export function AcademicListToolbar({
  label,
  placeholder,
  value,
  onChange,
  children,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <div className="academic-admin-toolbar">
      <label className="academic-admin-search">
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
          <circle cx="8.8" cy="8.8" r="5.6" />
          <path d="m13 13 4 4" />
        </svg>
        <span className="sr-only">{label}</span>
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={label}
        />
      </label>
      {children ? <div className="academic-admin-filters">{children}</div> : null}
    </div>
  );
}
