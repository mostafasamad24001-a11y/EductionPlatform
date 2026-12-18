import { useRef } from "react";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useOptionalToast } from "@/app/toast-system";
import { classifyExternalLink } from "./external-links";

interface ExternalLinkProps {
  href: string;
  className?: string;
  dir?: "ltr" | "rtl" | "auto";
  "data-testid"?: string;
  children: React.ReactNode;
}

/**
 * Safe link surface for source-backed web URLs and support mail addresses.
 * Native HTTPS links use Capacitor's system-provided browser surface; web
 * links retain ordinary browser behavior.
 */
export function ExternalLink({
  href,
  className,
  dir,
  "data-testid": testId,
  children,
}: ExternalLinkProps): React.JSX.Element | null {
  const { t } = useTranslation("common");
  const toast = useOptionalToast();
  const openingRef = useRef(false);
  const target = classifyExternalLink(href, window.location.origin);
  if (!target) return null;

  if (target.kind === "internal") {
    return (
      <Link to={target.to} className={className} dir={dir} data-testid={testId}>
        {children}
      </Link>
    );
  }

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (target.kind !== "https" || !Capacitor.isNativePlatform()) return;
    event.preventDefault();
    if (openingRef.current) return;
    openingRef.current = true;
    void Browser.open({ url: target.href })
      .catch(() => {
        toast?.showToast({
          tone: "error",
          message: t("externalLinkOpenError"),
          dedupeKey: "external-link-open-error",
        });
      })
      .finally(() => {
        openingRef.current = false;
      });
  };

  return (
    <a
      href={target.href}
      className={className}
      dir={dir}
      data-testid={testId}
      target={target.kind === "https" ? "_blank" : undefined}
      rel={target.kind === "https" ? "noopener noreferrer" : undefined}
      onClick={handleClick}
    >
      {children}
    </a>
  );
}
