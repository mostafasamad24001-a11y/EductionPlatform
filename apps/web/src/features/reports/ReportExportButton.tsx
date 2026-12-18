import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ReportExportQuery, StaffReportExportKey } from "@education-template/shared";
import { ApiClientError, apiDownload } from "../../lib/api-client";
import { userFacingErrorMessage } from "@/lib/user-facing-error";
import { useToast } from "@/app/toast-system";
import { Capacitor } from "@capacitor/core";
import {
  captureNativeFileContext,
  isNativeFileActionError,
  shareCsvBlob,
} from "@/lib/native-file-actions";

type ExportKey = StaffReportExportKey | "attendance-own";
type ExportFilters = Pick<
  ReportExportQuery,
  "search" | "dateFrom" | "dateTo" | "attemptStatus" | "sortField" | "sortDirection"
>;

function downloadFilename(contentDisposition: string | null, fallback: string): string {
  const match = contentDisposition?.match(/filename="([^"]+)"/i);
  const filename = match?.[1];
  return filename && /^[A-Za-z0-9._-]{1,120}$/.test(filename) ? filename : fallback;
}

export function ReportExportButton({
  reportKey,
  subjectOfferingId,
  filters,
  disabled = false,
}: {
  reportKey: ExportKey;
  subjectOfferingId: string;
  filters?: ExportFilters;
  disabled?: boolean;
}): React.JSX.Element {
  const { t, i18n } = useTranslation("dashboard");
  const { showToast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  async function handleExport(): Promise<void> {
    const controller = new AbortController();
    controllerRef.current = controller;
    const expectedContext = captureNativeFileContext();
    setIsLoading(true);
    setError(null);

    const params = new URLSearchParams({
      format: "csv",
      locale: (i18n.resolvedLanguage ?? i18n.language).toLowerCase().startsWith("ar")
        ? "ar"
        : "en",
      subjectOfferingId,
    });
    for (const key of [
      "search",
      "dateFrom",
      "dateTo",
      "attemptStatus",
      "sortField",
      "sortDirection",
    ] as const) {
      const value = filters?.[key];
      if (value) params.set(key, value);
    }

    const path =
      reportKey === "attendance-own"
        ? `/api/v2/reports/attendance/own/export?${params.toString()}`
        : `/api/v2/reports/${reportKey}/export?${params.toString()}`;
    try {
      const download = await apiDownload(path, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const fallback = `${reportKey}-${new Date().toISOString().slice(0, 10)}.csv`;
      const filename = downloadFilename(download.contentDisposition, fallback);
      if (Capacitor.isNativePlatform()) {
        await shareCsvBlob({
          blob: download.blob,
          filename,
          dialogTitle: t("reportExport.saveOrShare"),
          expectedContext,
        });
        return;
      }
      const objectUrl = URL.createObjectURL(download.blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);
      showToast({
        tone: "success",
        message: t("reportExport.downloadStarted"),
        dedupeKey: `report-export:${reportKey}:${subjectOfferingId}`,
      });
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          (cause instanceof ApiClientError && cause.code === "EXPORT_TOO_LARGE") ||
            (isNativeFileActionError(cause) && cause.code === "file_too_large")
            ? t("reportExport.tooLarge")
            : isNativeFileActionError(cause)
              ? t("reportExport.error")
              : userFacingErrorMessage(cause),
        );
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setIsLoading(false);
      }
    }
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={disabled || isLoading}
        aria-busy={isLoading}
        onClick={() => void handleExport()}
        className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isLoading
          ? t("reportExport.loading")
          : error
            ? t("reportExport.retry")
            : Capacitor.isNativePlatform()
              ? t("reportExport.saveOrShare")
              : t("reportExport.button")}
      </button>
      {error && (
        <p role="alert" className="max-w-md text-sm text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
