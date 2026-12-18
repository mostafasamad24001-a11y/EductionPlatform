import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

export interface AcademicBreadcrumb {
  label: string;
  to?: string;
}

/**
 * AcademicPageHeader — consistent h1 page title with optional
 * description and breadcrumbs. Read-only build: no action slots.
 */
export function AcademicPageHeader({
  title,
  description,
  breadcrumbs,
  children,
}: {
  title: string;
  description?: string;
  breadcrumbs?: readonly AcademicBreadcrumb[];
  children?: ReactNode;
}): React.JSX.Element {
  const { t } = useTranslation("academics");
  return (
    <header className="academic-page-header">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label={t("navigation.breadcrumb")}>
          <ol className="academic-breadcrumbs">
            {breadcrumbs.map((crumb, index) => (
              <Fragment key={`${crumb.label}-${index}`}>
                {index > 0 && (
                  <li aria-hidden="true" className="academic-breadcrumb-separator">
                    <span className="directional-arrow">→</span>
                  </li>
                )}
                <li>
                  {crumb.to ? (
                    <Link
                      to={crumb.to}
                      className="academic-breadcrumb-link"
                    >
                      <span dir="auto">{crumb.label}</span>
                    </Link>
                  ) : (
                    <span aria-current="page" className="academic-breadcrumb-current">
                      <span dir="auto">{crumb.label}</span>
                    </span>
                  )}
                </li>
              </Fragment>
            ))}
          </ol>
        </nav>
      )}
      <div className="academic-header-main">
        <div className="min-w-0">
          <span className="page-kicker">{t("navigation.academic")}</span>
          <h1 dir="auto">{title}</h1>
          {description && <p dir="auto">{description}</p>}
        </div>
        {children && <div className="academic-header-actions">{children}</div>}
      </div>
    </header>
  );
}
