import { useState } from "react";
import { useTranslation } from "react-i18next";

export type CampusBrandVariant = "mark" | "wordmark";

interface CampusBrandProps {
  variant?: CampusBrandVariant;
  label?: string;
  decorative?: boolean;
  inverse?: boolean;
  /** An institution-provided logo. Failed loads gracefully return to Campus identity. */
  imageSrc?: string | null;
  className?: string;
}

const CAMPUS_ASSETS = {
  mark: "/brand/campus-mark.png",
  markLight: "/brand/campus-mark-light.png",
  wordmark: "/brand/campus-logo.png",
  wordmarkArabic: "/brand/campus-logo-ar.png",
  wordmarkLight: "/brand/campus-logo-light.png",
  wordmarkArabicLight: "/brand/campus-logo-ar-light.png",
} as const;

/**
 * Shared identity lockup. Institution logos are shown when supplied; a broken
 * custom asset falls back to the approved Campus mark without losing its name.
 */
export function CampusBrand({
  variant = "mark",
  label,
  decorative = false,
  inverse = false,
  imageSrc,
  className = "",
}: CampusBrandProps): React.JSX.Element {
  const { t, i18n } = useTranslation("common");
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isArabic = i18n.language.toLowerCase().startsWith("ar");
  const accessibleLabel = label ?? t("campusName");
  const customSrc = imageSrc && failedSrc !== imageSrc ? imageSrc : null;
  const campusSrc = variant === "mark"
    ? inverse ? CAMPUS_ASSETS.markLight : CAMPUS_ASSETS.mark
    : inverse
      ? isArabic ? CAMPUS_ASSETS.wordmarkArabicLight : CAMPUS_ASSETS.wordmarkLight
      : isArabic ? CAMPUS_ASSETS.wordmarkArabic : CAMPUS_ASSETS.wordmark;
  const src = customSrc ?? campusSrc;

  return (
    <span
      className={`campus-brand campus-brand-${variant}${inverse ? " is-inverse" : ""} ${className}`.trim()}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : accessibleLabel}
      aria-hidden={decorative ? true : undefined}
      data-campus-brand=""
    >
      <img
        key={src}
        src={src}
        alt=""
        onError={() => {
          if (customSrc) setFailedSrc(customSrc);
        }}
      />
    </span>
  );
}
