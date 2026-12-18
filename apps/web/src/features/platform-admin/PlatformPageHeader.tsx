import { Fragment, type ReactNode } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";

export interface PlatformBreadcrumb {
  label: string;
  to?: string;
}

/**
 * PlatformPageHeader — consistent h1 page title with optional
 * description and breadcrumbs for platform admin pages.
 * Read-only build: no action slots.
 */
export function PlatformPageHeader({
  title,
  description,
  breadcrumbs,
  children,
}: {
  title: string;
  description?: string;
  breadcrumbs?: readonly PlatformBreadcrumb[];
  children?: ReactNode;
}): React.JSX.Element {
  const { t } = useTranslation("common");
  return (
    <header className="mb-6 space-y-2">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label={t("breadcrumb")}>
          <ol className="flex flex-wrap items-center gap-1 text-sm text-gray-500">
            {breadcrumbs.map((crumb, index) => (
              <Fragment key={`${crumb.label}-${index}`}>
                {index > 0 && (
                  <li aria-hidden="true" className="px-0.5">
                    /
                  </li>
                )}
                <li>
                  {crumb.to ? (
                    <Link
                      to={crumb.to}
                      className="hover:text-gray-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      <span dir="auto">{crumb.label}</span>
                    </Link>
                  ) : (
                    <span aria-current="page" className="font-medium text-gray-700">
                      <span dir="auto">{crumb.label}</span>
                    </span>
                  )}
                </li>
              </Fragment>
            ))}
          </ol>
        </nav>
      )}
      <h1 dir="auto" className="text-2xl font-bold text-gray-900">{title}</h1>
      {description && (
        <p dir="auto" className="text-sm text-gray-600">{description}</p>
      )}
      {children}
    </header>
  );
}