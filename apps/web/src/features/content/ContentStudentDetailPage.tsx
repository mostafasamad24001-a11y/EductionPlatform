import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Link, useLocation, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useStudentContentDetail, useStudentContentDownload } from "./use-student-content";
import { useInstitutionDateFormatters } from "@/features/institution-settings/institution-settings";
import { AcademicIcon } from "@/features/academic-ui/AcademicIcon";
import { AcademicPageHero } from "@/features/academic-ui/AcademicPageHero";
import { ExternalLink } from "@/lib/ExternalLink";
import {
  captureNativeFileContext,
  shareAuthorizedPrivateFile,
} from "@/lib/native-file-actions";
import "./content-batch7.css";

export function ContentStudentDetailPage() {
  const { t } = useTranslation("content");
  const { contentItemId } = useParams<{ contentItemId: string }>();
  const location = useLocation();
  const { formatDate } = useInstitutionDateFormatters();
  const query = useStudentContentDetail(contentItemId ?? null);
  const downloadMutation = useStudentContentDownload(contentItemId ?? "");
  const [downloadError, setDownloadError] = useState(false);
  const downloading = downloadMutation.isPending;

  async function handleDownload() {
    setDownloadError(false);
    const context = captureNativeFileContext();
    try {
      const file = await downloadMutation.mutateAsync();
      if (Capacitor.isNativePlatform()) {
        await shareAuthorizedPrivateFile({
          url: file.url,
          filename: file.originalFilename,
          contentType: file.mimeType,
          dialogTitle: t("attachment.openShareSave"),
          expectedContext: context,
        });
      } else {
        window.open(file.url, "_blank", "noopener,noreferrer");
      }
    } catch {
      setDownloadError(true);
    }
  }

  return (
    <div className="campus-page content-detail batch7-content-detail">
      <AcademicPageHero
        icon="content"
        title={t("learning.resourceTitle")}
        description={t("learning.resourcePageDescription")}
        trailing={
          <Link
            to={{ pathname: "/content", search: location.search }}
            className="hero-back-button"
          >
            <AcademicIcon name="back" size={17} />
            {t("learning.backToResources")}
          </Link>
        }
        className="batch7-content-hero"
      />
      {query.isPending ? (
        <div
          className="batch7-resource-detail-skeleton"
          aria-busy="true"
          aria-label={t("learning.loadingResource")}
        >
          <span />
          <div><i /><i /><i /></div>
        </div>
      ) : query.isError ? (
        <div className="work-state work-state-error batch7-content-error" role="alert">
          <span>{t("management.itemsError")}</span>
          <button type="button" onClick={() => void query.refetch()}>{t("management.retry")}</button>
        </div>
      ) : query.data ? (
        <article className={`batch7-resource-detail-card ${query.data.contentType === "url" ? "is-external" : "is-file"}`}>
          <div className="batch7-resource-detail-heading">
            <span className="batch7-resource-detail-icon" aria-hidden="true">
              <AcademicIcon name={query.data.contentType === "url" ? "link" : "file"} size={28} />
            </span>
            <div>
              <span className="batch7-resource-type">
                {t(query.data.contentType === "url" ? "management.externalUrlType" : "management.fileUpload")}
              </span>
              <h2 dir="auto">{query.data.title}</h2>
            </div>
          </div>
          {query.data.description && (
            <p className="batch7-resource-detail-description" dir="auto">
              {query.data.description}
            </p>
          )}
          <div className="batch7-resource-detail-footer">
            <span className="batch7-resource-published">
              <AcademicIcon name="check" size={16} />
              {t("status.published")}
            </span>
            <time dateTime={query.data.createdAt}>{formatDate(query.data.createdAt)}</time>
          </div>
          <div className="batch7-resource-detail-action">
            {query.data.contentType === "url" && query.data.externalUrl ? (
              <ExternalLink href={query.data.externalUrl} className="batch7-resource-action">
                {t("attachment.openLink")}
                <AcademicIcon name="forward" size={18} className="directional-arrow" />
              </ExternalLink>
            ) : query.data.contentType === "file" ? (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={downloading}
                className="batch7-resource-action"
              >
                {downloading
                  ? t("attachment.downloading")
                  : Capacitor.isNativePlatform()
                    ? t("attachment.openShareSave")
                    : t("attachment.download")}
                <AcademicIcon name="forward" size={18} className="directional-arrow" />
              </button>
            ) : null}
            {downloadError && (
              <p role="alert" className="batch7-resource-download-error">
                {t("attachment.downloadFailed")}
              </p>
            )}
          </div>
        </article>
      ) : null}
    </div>
  );
}
