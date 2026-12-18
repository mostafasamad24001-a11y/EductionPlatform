import type { ReactNode } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import type { AcademicBreadcrumb } from "./AcademicPageHeader";

/**
 * Consistent layout wrapper for academic form pages.
 * Provides max-width, breadcrumbs, title, and form slot.
 */
export function AcademicFormLayout({
  title,
  description,
  breadcrumbs,
  children,
}: {
  title: string;
  description?: string;
  breadcrumbs?: readonly AcademicBreadcrumb[];
  children: ReactNode;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label={t("navigation.breadcrumb")} className="mb-4">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-gray-500">
            {breadcrumbs.map((crumb, index) => (
              <li key={`${crumb.label}-${index}`} className="flex items-center">
                {index > 0 && (
                  <span aria-hidden="true" className="px-0.5">
                    /
                  </span>
                )}
                {crumb.to ? (
                  <Link
                    to={crumb.to}
                    className="hover:text-gray-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    aria-current="page"
                    className="font-medium text-gray-700"
                  >
                    {crumb.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <h1 className="mb-6 text-2xl font-bold text-gray-900">{title}</h1>
      {description && (
        <p className="mb-6 text-sm text-gray-600">{description}</p>
      )}
      {children}
    </div>
  );
}
