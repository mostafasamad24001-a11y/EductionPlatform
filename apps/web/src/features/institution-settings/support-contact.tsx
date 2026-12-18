import { useTranslation } from "react-i18next";
import {
  httpsUrlSchema,
  supportEmailSchema,
} from "@education-template/shared";
import { ExternalLink } from "@/lib/ExternalLink";
import { useInstitutionSettings } from "./institution-settings";

/**
 * Institution support/contact surface (Phase 3, Prompt 8).
 *
 * Renders the tenant's configured support contact in the app shell so a
 * member can always reach help from any screen. Renders nothing when the
 * tenant has configured neither channel.
 *
 * Both values are re-validated against the canonical write-time schemas
 * before they become an `href`: the read schema only guarantees "string or
 * null", so trusting it blindly would let a tampered row turn into a
 * `javascript:` link.
 */
export function SupportContact(): React.JSX.Element | null {
  const { t } = useTranslation("common");
  const { settings } = useInstitutionSettings();

  const email =
    settings.supportEmail &&
    supportEmailSchema.safeParse(settings.supportEmail).success
      ? settings.supportEmail
      : null;
  const url =
    settings.supportUrl && httpsUrlSchema.safeParse(settings.supportUrl).success
      ? settings.supportUrl
      : null;

  if (!email && !url) return null;

  return (
    <div
      className="space-y-1 text-xs text-gray-500"
      data-testid="institution-support"
    >
      <p className="font-medium text-gray-600">{t("support")}</p>
      {email ? (
        <ExternalLink
          dir="ltr"
          href={`mailto:${email}`}
          className="block break-all text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          data-testid="institution-support-email"
        >
          <bdi dir="ltr">{email}</bdi>
        </ExternalLink>
      ) : null}
      {url ? (
        <ExternalLink
          dir="ltr"
          href={url}
          className="block break-all text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          data-testid="institution-support-url"
        >
          <bdi dir="ltr">{url}</bdi>
        </ExternalLink>
      ) : null}
    </div>
  );
}
