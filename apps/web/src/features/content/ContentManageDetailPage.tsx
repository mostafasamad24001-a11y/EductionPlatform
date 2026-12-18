import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "@/lib/ExternalLink";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import {
  useManageContentDetail,
  usePublishContent,
  useArchiveContent,
  usePatchContent,
  useReserveAttachment,
  useConfirmAttachment,
  useManageContentDownload,
} from "./use-content-management";
import { ContentStatusBadge } from "./ContentStatusBadge";
import { formatNumber } from "@/features/localization/formatters";
import { Capacitor } from "@capacitor/core";
import { API_BASE_URL } from "@/lib/api-base";
import { ApiClientError } from "@/lib/api-client";
import {
  captureNativeFileContext,
  shareAuthorizedPrivateFile,
} from "@/lib/native-file-actions";
import {
  ALLOWED_MIME_TYPES,
  type ContentAttachmentReservationResponse,
} from "@education-template/shared";
import {
  contentFileValidationMessageKey,
  validateContentAttachmentFile,
} from "./content-file-validation";
import { useContentGate } from "./content-gate";

export function ContentManageDetailPage() {
  const { t } = useTranslation("content");
  const { contentItemId } = useParams<{ contentItemId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const gate = useContentGate();
  const contextKey = JSON.stringify([
    gate.applicationUserId,
    gate.institutionMembershipId,
    gate.institutionId,
    contentItemId ?? null,
  ]);
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const previousContextRef = useRef(contextKey);
  const pickerContextRef = useRef<string | null>(null);
  const activeUploadRef = useRef<AbortController | null>(null);
  const query = useManageContentDetail(contentItemId ?? null);
  const publishMutation = usePublishContent(contentItemId ?? "");
  const archiveMutation = useArchiveContent(contentItemId ?? "");
  const patchMutation = usePatchContent(contentItemId ?? "");
  const downloadMutation = useManageContentDownload(contentItemId ?? "");
  const reserveMutation = useReserveAttachment(contentItemId ?? "");
  const confirmMutation = useConfirmAttachment(contentItemId ?? "");
  const [isEditing, setIsEditing] = useState(false);
  const [downloadError, setDownloadError] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [uploadAttempted, setUploadAttempted] = useState(false);
  const [reservationUncertain, setReservationUncertain] = useState(false);
  const [fileSelectionError, setFileSelectionError] = useState<string | null>(null);
  const initialFile = (
    location.state as { pendingAttachmentFile?: unknown } | null
  )?.pendingAttachmentFile;
  const [pendingAttachmentFile, setPendingAttachmentFile] = useState<File | null>(
    () => (typeof File !== "undefined" && initialFile instanceof File ? initialFile : null),
  );
  const [reservation, setReservation] =
    useState<ContentAttachmentReservationResponse | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (previousContextRef.current === contextKey) return;
    previousContextRef.current = contextKey;
    pickerContextRef.current = null;
    activeUploadRef.current?.abort();
    activeUploadRef.current = null;
    setPendingAttachmentFile(null);
    setReservation(null);
    setUploadAttempted(false);
    setReservationUncertain(false);
    setUploadBusy(false);
    setUploadError(false);
    setFileSelectionError(null);
  }, [contextKey]);

  useEffect(
    () => () => {
      activeUploadRef.current?.abort();
      activeUploadRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (query.data) {
      setTitle(query.data.title);
      setDescription(query.data.description ?? "");
    }
  }, [query.data]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    patchMutation.mutate(
      { title, description: description || undefined },
      { onSuccess: () => setIsEditing(false) },
    );
  };

  async function handleDownload() {
    setDownloadError(false);
    const expectedContext = contextRef.current;
    const context = captureNativeFileContext();
    try {
      const file = await downloadMutation.mutateAsync();
      if (contextRef.current !== expectedContext) return;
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

  async function finishAttachmentUpload() {
    if (!pendingAttachmentFile || !contentItemId || reservationUncertain) return;
    const expectedContext = contextRef.current;
    setUploadBusy(true);
    setUploadError(false);
    let uploadController: AbortController | null = null;
    try {
      let currentReservation = reservation;
      if (currentReservation && uploadAttempted) {
        try {
          await confirmMutation.mutateAsync();
          if (contextRef.current !== expectedContext) return;
          await completeAttachmentUpload(expectedContext);
          return;
        } catch (error) {
          if (
            !(error instanceof ApiClientError) ||
            error.code !== "CONTENT_STORAGE_OBJECT_MISSING"
          ) {
            throw error;
          }
        }
      }

      if (!currentReservation) {
        try {
          currentReservation = await reserveMutation.mutateAsync({
            originalFilename: pendingAttachmentFile.name,
            mimeType: pendingAttachmentFile.type as (typeof ALLOWED_MIME_TYPES)[number],
            byteSize: pendingAttachmentFile.size,
          });
          if (contextRef.current !== expectedContext) return;
          setReservation(currentReservation);
        } catch (error) {
          if (contextRef.current === expectedContext) {
            setReservationUncertain(true);
          }
          throw error;
        }
      }

      setUploadAttempted(true);
      uploadController = new AbortController();
      activeUploadRef.current = uploadController;
      const response = await fetch(
        new URL(currentReservation.uploadUrl, API_BASE_URL).toString(),
        {
          method: "POST",
          headers: currentReservation.requiredHeaders,
          body: pendingAttachmentFile,
          signal: uploadController.signal,
        },
      );
      if (
        uploadController.signal.aborted ||
        contextRef.current !== expectedContext
      ) {
        return;
      }
      if (!response.ok) {
        try {
          await confirmMutation.mutateAsync();
          if (contextRef.current !== expectedContext) return;
          await completeAttachmentUpload(expectedContext);
          return;
        } catch (error) {
          if (
            !(error instanceof ApiClientError) ||
            error.code !== "CONTENT_STORAGE_OBJECT_MISSING"
          ) {
            throw error;
          }
          throw new Error("Content upload did not complete.");
        }
      }
      await confirmMutation.mutateAsync();
      if (contextRef.current !== expectedContext) return;
      await completeAttachmentUpload(expectedContext);
    } catch {
      if (
        contextRef.current === expectedContext &&
        !uploadController?.signal.aborted
      ) {
        setUploadError(true);
      }
    } finally {
      if (
        uploadController &&
        activeUploadRef.current === uploadController
      ) {
        activeUploadRef.current = null;
      }
      if (contextRef.current === expectedContext) setUploadBusy(false);
    }
  }

  async function completeAttachmentUpload(expectedContext: string) {
    if (contextRef.current !== expectedContext) return;
    setPendingAttachmentFile(null);
    setReservation(null);
    setUploadAttempted(false);
    await query.refetch();
    if (contextRef.current !== expectedContext) return;
    await navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: null,
    });
  }

  return (
    <div className="campus-page content-detail">
      <div>
        <Link
          to={{ pathname: "/content/manage", search: location.search }}
          className="text-sm text-blue-700"
        >
          <span aria-hidden="true" className="directional-arrow">←</span>{" "}{t("management.backToItems")}
        </Link>
      </div>

      {query.isPending ? (
        <p>{t("management.loadingItems")}</p>
      ) : query.isError ? (
        <p role="alert">{t("management.itemsError")}</p>
      ) : query.data ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            {isEditing ? (
              <h1 className="text-2xl font-bold">{t("management.editTitle")}</h1>
            ) : (
               <h1 dir="auto" className="text-2xl font-bold">{query.data.title}</h1>
            )}
            <ContentStatusBadge value={query.data.status} />
          </div>

          {isEditing ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label htmlFor="title" className="block text-sm font-medium">
                  {t("fields.title")}
                </label>
                <input
                  id="title"
                  dir="auto"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  className="mt-1 w-full rounded border p-2"
                />
              </div>
              <div>
                <label htmlFor="description" className="block text-sm font-medium">
                  {t("fields.descriptionOptional")}
                </label>
                <textarea
                  id="description"
                  dir="auto"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  className="mt-1 w-full rounded border p-2"
                />
              </div>
              {patchMutation.isError ? (
                <p className="text-sm text-red-600" role="alert">
                  {t("management.updateFailed")}
                </p>
              ) : null}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={patchMutation.isPending || !title.trim()}
                  className="rounded bg-blue-600 px-4 py-2 text-white"
                >
                  {patchMutation.isPending ? t("management.saving") : t("management.save")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setTitle(query.data.title);
                    setDescription(query.data.description ?? "");
                  }}
                  className="rounded border px-4 py-2"
                >
                  {t("management.cancel")}
                </button>
              </div>
            </form>
          ) : (
            <>
              {query.data.description ? (
                <p dir="auto" className="text-gray-600">{query.data.description}</p>
              ) : null}

              <div className="flex gap-2">
                {query.data.status === "draft" && (
                  <button
                    onClick={() => publishMutation.mutate()}
                    disabled={publishMutation.isPending}
                    className="rounded bg-green-600 px-4 py-2 text-white"
                  >
                    {publishMutation.isPending ? t("management.publishing") : t("management.publish")}
                  </button>
                )}
                {query.data.status === "published" && (
                  <button
                    onClick={() => archiveMutation.mutate()}
                    disabled={archiveMutation.isPending}
                    className="rounded bg-yellow-600 px-4 py-2 text-white"
                  >
                    {archiveMutation.isPending ? t("management.archiving") : t("management.archive")}
                  </button>
                )}
                <button
                  onClick={() => setIsEditing(true)}
                  className="rounded border px-4 py-2"
                >
                  {t("management.editTitle")}
                </button>
              </div>

              {query.data.attachment ? (
                <div className="rounded border bg-white p-4">
                  <h2 className="font-semibold">{t("attachment.title")}</h2>
                  <p className="mt-2 text-sm">
                    <bdi dir="auto">{query.data.attachment.originalFilename}</bdi>
                    <span className="ms-2 text-gray-400">
                      ({t("attachment.size", {
                        size: formatNumber(query.data.attachment.byteSize / 1024, undefined, {
                          maximumFractionDigits: 1,
                        }),
                      })})
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleDownload()}
                    disabled={downloadMutation.isPending}
                    className="mt-3 rounded border px-3 py-2 disabled:opacity-50"
                  >
                    {downloadMutation.isPending
                      ? t("attachment.downloading")
                      : Capacitor.isNativePlatform()
                        ? t("attachment.openShareSave")
                        : t("attachment.download")}
                  </button>
                  {downloadError ? (
                    <p role="alert" className="mt-2 text-sm text-red-700">
                      {t("attachment.downloadFailed")}
                    </p>
                  ) : null}
                </div>
              ) : query.data.contentType === "url" && query.data.externalUrl ? (
                <ExternalLink
                  href={query.data.externalUrl}
                  className="inline-block text-blue-600 underline"
                >
                  {t("attachment.openLink")}
                </ExternalLink>
              ) : (
                <p className="text-sm text-gray-500">{t("attachment.none")}</p>
              )}

              {query.data.contentType === "file" &&
              query.data.status === "draft" &&
              !query.data.attachment &&
              !pendingAttachmentFile &&
              !reservationUncertain ? (
                <div className="space-y-2">
                  <label
                    htmlFor="draft-content-attachment"
                    className="block text-sm font-medium"
                  >
                    {t("management.chooseFile")}
                  </label>
                  <input
                    id="draft-content-attachment"
                    type="file"
                    accept={ALLOWED_MIME_TYPES.join(",")}
                    onClick={() => {
                      pickerContextRef.current = contextRef.current;
                    }}
                    onChange={(event) => {
                      const pickerContext = pickerContextRef.current;
                      pickerContextRef.current = null;
                      const file = event.currentTarget.files?.[0] ?? null;
                      event.currentTarget.value = "";
                      if (
                        !pickerContext ||
                        pickerContext !== contextRef.current
                      ) {
                        return;
                      }
                      setFileSelectionError(null);
                      if (!file) return;
                      const issue = validateContentAttachmentFile(file);
                      if (issue) {
                        setFileSelectionError(
                          t(contentFileValidationMessageKey(issue)),
                        );
                        return;
                      }
                      setPendingAttachmentFile(file);
                    }}
                    className="block w-full rounded border p-2"
                  />
                  {fileSelectionError ? (
                    <p role="alert" className="text-sm text-red-700">
                      {fileSelectionError}
                    </p>
                  ) : null}
                  <p className="text-xs text-gray-500">
                    {t("management.fileSizeLimit")}
                  </p>
                </div>
              ) : null}

              {pendingAttachmentFile ? (
                <section className="space-y-3 rounded border bg-white p-4" aria-busy={uploadBusy}>
                  <h2 className="font-semibold">{t("attachment.uploadTitle")}</h2>
                  <p className="text-sm text-gray-600">
                    <bdi dir="auto">{pendingAttachmentFile.name}</bdi>
                  </p>
                  {uploadError ? (
                    <p role="alert" className="text-sm text-red-700">
                      {reservationUncertain
                        ? t("attachment.reservationUncertain")
                        : t("attachment.uploadFailed")}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void finishAttachmentUpload()}
                      disabled={uploadBusy || reservationUncertain}
                      className="rounded bg-blue-600 px-4 py-2 text-white disabled:opacity-50"
                    >
                      {uploadBusy
                        ? t("attachment.uploading")
                        : uploadAttempted
                          ? t("attachment.retryUpload")
                          : t("attachment.upload")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingAttachmentFile(null);
                        void navigate(`${location.pathname}${location.search}`, {
                          replace: true,
                          state: null,
                        });
                      }}
                      disabled={
                        uploadBusy || Boolean(reservation) || reservationUncertain
                      }
                      className="rounded border px-4 py-2 disabled:opacity-50"
                    >
                      {t("management.cancel")}
                    </button>
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
