import { useTranslation } from "react-i18next";
import { Link } from "react-router";

interface FeatureUnavailableProps {
  featureName: string;
  featureDescription?: string;
  onNavigateBack?: () => void;
}

/**
 * FeatureUnavailable — standardized UI for disabled feature routes.
 *
 * Used when a user navigates directly to a route for a feature that is
 * disabled in the current institution's configuration.
 *
 * This is NOT an error boundary — it's an expected application state.
 */
export function FeatureUnavailable({
  featureName,
  featureDescription,
  onNavigateBack,
}: FeatureUnavailableProps): React.JSX.Element {
  const { t } = useTranslation("feature-unavailable");

  return (
    <div
      role="main"
      className="flex min-h-[calc(100vh-16rem)] items-center justify-center px-4"
    >
      <div className="text-center max-w-md">
        <div
          className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100"
          aria-hidden="true"
        >
          <svg
            className="h-8 w-8 text-gray-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-gray-900">{t("title", { feature: featureName })}</h1>
        <p className="mt-2 text-gray-600">
          {featureDescription ?? t("description", { feature: featureName })}
        </p>
        <div className="mt-6 flex gap-3 justify-center">
          {onNavigateBack ? (
            <button
              type="button"
              onClick={onNavigateBack}
              className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {t("goBack")}
            </button>
          ) : (
            <Link
              to="/"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {t("goHome")}
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * FeatureUnavailableInline — compact version for inline use (e.g., in cards).
 */
export function FeatureUnavailableInline({
  featureName,
}: { featureName: string }): React.JSX.Element {
  const { t } = useTranslation("feature-unavailable");

  return (
    <div className="rounded-md border border-gray-200 bg-gray-50 p-4 text-center">
      <svg
        className="mx-auto h-6 w-6 text-gray-400"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
        />
      </svg>
      <p className="mt-2 text-sm text-gray-600">
        {t("inlineDescription", { feature: featureName })}
      </p>
    </div>
  );
}