import { useIdentityResolution } from "./use-identity-resolution";
import { useTranslation } from "react-i18next";

interface MemberIdentityBadgeProps {
  membershipId: string;
  showEmail?: boolean;
  size?: "sm" | "md" | "lg";
}

const sizeClasses = {
  sm: "h-6 w-6 text-xs",
  md: "h-8 w-8 text-sm",
  lg: "h-10 w-10 text-base",
};

const textSizes = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-base",
};

/**
 * Display member identity with avatar and name.
 * Resolves membership ID to user profile automatically.
 * Generic identity-display primitive — not a participation UI.
 *
 * Tenant context is obtained internally from InstitutionProvider.
 * Components cannot supply or override X-Institution-Id.
 */
export function MemberIdentityBadge({
  membershipId,
  size = "md",
}: MemberIdentityBadgeProps) {
  const { t } = useTranslation("participation");
  const { identities, isLoading } = useIdentityResolution([membershipId]);
  const identity = identities.get(membershipId);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2">
        <div className={`${sizeClasses[size]} rounded-full bg-gray-200 animate-pulse`} />
        <div className="flex flex-col">
          <div className="h-4 w-24 bg-gray-200 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (!identity) {
    return (
      <div className="flex items-center gap-2">
        <div className={`${sizeClasses[size]} rounded-full bg-gray-100 flex items-center justify-center`}>
          <span className="text-gray-400">?</span>
        </div>
        <div className="flex flex-col">
          <span className={`${textSizes[size]} text-gray-500`}>{t("identity.unknownMember")}</span>
        </div>
      </div>
    );
  }

  const displayName = identity.displayName || t("identity.unknownName");
  const initials = identity.displayName
    ? identity.displayName.split(" ").map((n) => n[0]).filter(Boolean).slice(0, 2).join("").toUpperCase()
    : "?";

  return (
    <div className="flex items-center gap-2">
      {identity.avatarUrl ? (
        <img
          src={identity.avatarUrl}
          alt={displayName}
          className={`${sizeClasses[size]} rounded-full object-cover`}
        />
      ) : (
        <div className={`${sizeClasses[size]} rounded-full bg-indigo-100 flex items-center justify-center`}>
          <span className={`${textSizes[size]} font-medium text-indigo-600`}>{initials}</span>
        </div>
      )}
      <div className="flex flex-col">
          <span dir="auto" className={`${textSizes[size]} font-medium text-gray-900`}>{displayName}</span>
      </div>
    </div>
  );
}
