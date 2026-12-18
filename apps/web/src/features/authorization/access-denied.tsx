import { Link } from "react-router";
import { useTranslation } from "react-i18next";

/**
 * AccessDenied — controlled page-level permission denial.
 *
 * UX-only component. No permission-key internals, roles, or institution
 * details are exposed. No sign-out is triggered.
 */
export function AccessDenied(): React.JSX.Element {
  const { t } = useTranslation("common");
  return (
    <div className="flex min-h-[400px] items-center justify-center bg-gray-50">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-gray-900">{t("accessDeniedTitle")}</h1>
        <p className="mt-2 text-sm text-gray-600">
          {t("accessDeniedDescription")}
        </p>
        <Link
          to="/"
          className="mt-6 inline-block rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          {t("backHome")}
        </Link>
      </div>
    </div>
  );
}
