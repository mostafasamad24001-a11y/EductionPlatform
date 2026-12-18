import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  SUPPORT_ATTACHMENT_CONTENT_TYPES,
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_MAX_COUNT,
  type SupportAttachmentRef,
  type SupportAttachmentReservationResponse,
} from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { apiBaseUrl } from "@/lib/api-client";
import { csrfHeaders } from "@/lib/csrf";

/** Narrow union derived from the shared allowlist (no runtime cost). */
type SupportAttachmentContentType =
  (typeof SUPPORT_ATTACHMENT_CONTENT_TYPES)[number];

/**
 * Shared attachment picker (Phase 8, Prompt 8) — Reserve → upload → finalize.
 *
 * Flow mirrors the private-storage contract from Prompt 7:
 *  1. client-side pre-validation (size / type / name / count) produces either
 *     an error row the user can see and remove, or an upload row,
 *  2. `POST /support/attachment-reservations` mints an object key + signed
 *     local dev-storage upload capability,
 *  3. bytes are POSTed straight at the capability with the reservation's
 *     required headers + CSRF,
 *  4. the row becomes `ready` and exposes a `SupportAttachmentRef` that the
 *     composer sends as `attachmentRefs` when the message is created.
 *
 * Removing a row drops its ref entirely (nothing dangling is ever submitted).
 * Parents block submit while a row is `uploading` or failed AFTER upload
 * (`UPLOAD_FAILED`); pre-validation rejections never block — the row just
 * documents why the file was not accepted.
 */

export interface SupportAttachmentDraft {
  id: string;
  filename: string;
  status: "uploading" | "ready" | "error";
  ref: SupportAttachmentRef | null;
  errorCode:
    | "TOO_LARGE"
    | "EMPTY_FILE"
    | "BAD_TYPE"
    | "BAD_NAME"
    | "MAX_COUNT"
    | "UPLOAD_FAILED"
    | null;
}

/** Printable-ASCII filename policy — mirrors the server-side regex. */
const PRINTABLE_NAME = /^[\x20-\x7E]+$/;

const SUPPORTED_CONTENT_TYPES_LIST = SUPPORT_ATTACHMENT_CONTENT_TYPES;

function absolutize(path: string): string {
  return path.startsWith("http")
    ? path
    : `${apiBaseUrl.replace(/\/api\/v1$/, "")}${path}`;
}

/** Upload bytes straight at the signed local dev-storage capability. */
async function uploadReservedBytes(
  uploadUrl: string,
  requiredHeaders: Record<string, string>,
  contentType: string,
  file: File,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch(absolutize(uploadUrl), {
    method: "POST",
    headers: {
      ...requiredHeaders,
      "Content-Type": contentType || "application/octet-stream",
      ...csrfHeaders(),
    },
    body: file,
    signal,
  });
  if (!response.ok) {
    throw new Error("UPLOAD_FAILED");
  }
}

/** Ready refs only — what the composer sends as `attachmentRefs`. */
export function attachmentRefsOf(
  drafts: readonly SupportAttachmentDraft[],
): SupportAttachmentRef[] {
  return drafts
    .filter((d) => d.status === "ready" && d.ref !== null)
    .map((d) => d.ref!);
}

/** True while an upload is in flight or failed after being sent. */
export function attachmentsBlockSubmit(
  drafts: readonly SupportAttachmentDraft[],
): boolean {
  return drafts.some(
    (d) => d.status === "uploading" || d.errorCode === "UPLOAD_FAILED",
  );
}

interface SupportAttachmentPickerProps {
  institutionId: string;
  contextKey: string;
  drafts: SupportAttachmentDraft[];
  onChange: React.Dispatch<React.SetStateAction<SupportAttachmentDraft[]>>;
  disabled?: boolean;
}

export function SupportAttachmentPicker({
  institutionId,
  contextKey,
  drafts,
  onChange,
  disabled = false,
}: SupportAttachmentPickerProps) {
  const { t } = useTranslation("support");
  const inputRef = useRef<HTMLInputElement>(null);
  const contextRef = useRef(contextKey);
  contextRef.current = contextKey;
  const pickerContextRef = useRef<string | null>(null);
  const previousContextRef = useRef(contextKey);
  const mountedRef = useRef(false);
  const activeUploadsRef = useRef(new Map<string, AbortController>());

  const startUpload = (
    id: string,
    file: File,
    contentType: SupportAttachmentContentType,
    expectedContext: string,
  ): void => {
    if (!mountedRef.current || contextRef.current !== expectedContext) return;
    const controller = new AbortController();
    activeUploadsRef.current.set(id, controller);
    void (async () => {
      try {
        const reservation =
          await tenantApiClient<SupportAttachmentReservationResponse>(
            "/support/attachment-reservations",
            institutionId,
            {
              method: "POST",
              signal: controller.signal,
              body: {
                originalFilename: file.name,
                contentType,
                byteSize: file.size,
              },
            },
          );
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          contextRef.current !== expectedContext
        ) {
          return;
        }
        await uploadReservedBytes(
          reservation.uploadUrl,
          reservation.requiredHeaders,
          contentType,
          file,
          controller.signal,
        );
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          contextRef.current !== expectedContext
        ) {
          return;
        }
        onChange((prev) =>
          prev.map((d): SupportAttachmentDraft =>
            d.id === id
              ? {
                  ...d,
                  status: "ready",
                  ref: {
                    objectKey: reservation.objectKey,
                    originalFilename: file.name,
                    contentType,
                  },
                }
              : d,
          ),
        );
      } catch {
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          contextRef.current !== expectedContext
        ) {
          return;
        }
        onChange((prev) =>
          prev.map((d): SupportAttachmentDraft =>
            d.id === id
              ? { ...d, status: "error", errorCode: "UPLOAD_FAILED", ref: null }
              : d,
          ),
        );
      } finally {
        activeUploadsRef.current.delete(id);
      }
    })();
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const controller of activeUploadsRef.current.values()) {
        controller.abort();
      }
      activeUploadsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (previousContextRef.current === contextKey) return;
    previousContextRef.current = contextKey;
    pickerContextRef.current = null;
    for (const controller of activeUploadsRef.current.values()) {
      controller.abort();
    }
    activeUploadsRef.current.clear();
    onChange([]);
  }, [contextKey, onChange]);

  const onFilesSelected = (files: FileList | null): void => {
    if (!files || files.length === 0) return;
    const expectedContext = pickerContextRef.current;
    pickerContextRef.current = null;
    if (!expectedContext || expectedContext !== contextRef.current) {
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    let remaining =
      SUPPORT_ATTACHMENT_MAX_COUNT -
      drafts.filter((d) => d.status !== "error").length;

    for (const file of Array.from(files)) {
      const id = crypto.randomUUID();
      const contentType = SUPPORT_ATTACHMENT_CONTENT_TYPES.find(
        (ct) => ct === file.type,
      );
      const row = (
        errorCode: SupportAttachmentDraft["errorCode"],
      ): SupportAttachmentDraft => ({
        id,
        filename: file.name,
        status: "error",
        ref: null,
        errorCode,
      });

      if (file.size === 0) {
        onChange((prev) => [...prev, row("EMPTY_FILE")]);
      } else if (file.size > SUPPORT_ATTACHMENT_MAX_BYTES) {
        onChange((prev) => [...prev, row("TOO_LARGE")]);
      } else if (!contentType) {
        onChange((prev) => [...prev, row("BAD_TYPE")]);
      } else if (
        file.name.length === 0 ||
        file.name.length > 255 ||
        !PRINTABLE_NAME.test(file.name)
      ) {
        onChange((prev) => [...prev, row("BAD_NAME")]);
      } else if (remaining <= 0) {
        onChange((prev) => [...prev, row("MAX_COUNT")]);
      } else {
        remaining -= 1;
        onChange((prev) => [
          ...prev,
          { id, filename: file.name, status: "uploading", ref: null, errorCode: null },
        ]);
        startUpload(id, file, contentType, expectedContext);
      }
    }
    // Allow re-selecting the same file after a remove.
    if (inputRef.current) inputRef.current.value = "";
  };

  const errorText = (code: SupportAttachmentDraft["errorCode"]): string => {
    switch (code) {
      case "TOO_LARGE":
        return t("attach.tooLarge");
      case "EMPTY_FILE":
        return t("attach.emptyFile");
      case "BAD_TYPE":
        return t("attach.badType");
      case "BAD_NAME":
        return t("attach.badName");
      case "MAX_COUNT":
        return t("attach.maxCount");
      case "UPLOAD_FAILED":
        return t("attach.failed");
      default:
        return "";
    }
  };

  return (
    <div className="mt-2">
      <button
        type="button"
        className="rounded border px-2 py-1 text-sm"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {t("attach.add")}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        disabled={disabled}
        className="hidden"
        accept={SUPPORTED_CONTENT_TYPES_LIST.join(",")}
        aria-label={t("attach.add")}
        onClick={() => {
          pickerContextRef.current = contextRef.current;
        }}
        onChange={(e) => onFilesSelected(e.target.files)}
      />
      {drafts.length > 0 && (
        <ul className="mt-2 space-y-1">
          {drafts.map((d) => (
            <li
              key={d.id}
              className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-sm"
            >
              <bdi dir="auto" className="truncate">{d.filename}</bdi>
              <span className="flex items-center gap-2">
                {d.status === "uploading" && (
                  <span
                    role="status"
                    aria-live="polite"
                    aria-busy="true"
                    data-testid="attach-uploading"
                  >
                    {t("attach.uploading")}
                  </span>
                )}
                {d.status === "error" && (
                  <span role="alert" className="text-red-700">
                    {errorText(d.errorCode)}
                  </span>
                )}
                <button
                  type="button"
                  aria-label={t("attach.remove")}
                  onClick={() =>
                    onChange((prev) => prev.filter((x) => x.id !== d.id))
                  }
                >
                  ✕
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
