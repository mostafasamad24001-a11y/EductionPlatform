import { ReactNode, useMemo } from "react";
import { useFeatureEnabled } from "@/features/institution-config";
import { FeatureUnavailable } from "./FeatureUnavailable";

interface FeatureGuardProps {
  feature: "announcements" | "reports" | "content";
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * FeatureGuard — route-level feature flag gate.
 *
 * Renders children only if the specified institution feature is enabled.
 * Otherwise renders the fallback (default: FeatureUnavailable) or redirects.
 *
 * This is a UX gate — the server remains the authoritative enforcement.
 * Direct API calls to disabled features will still return 403 FEATURE_DISABLED.
 */
export function FeatureGuard({
  feature,
  fallback,
  children,
}: FeatureGuardProps): React.JSX.Element {
  const { enabled, isLoading, isError } = useFeatureEnabled(feature);

  const defaultFallback = useMemo(
    () => <FeatureUnavailable featureName={feature} />,
    [feature],
  );

  if (isLoading || isError) {
    // Fail closed while loading/errored
    return <>{fallback ?? defaultFallback}</>;
  }

  if (!enabled) {
    return <>{fallback ?? defaultFallback}</>;
  }

  return <>{children}</>;
}