import { Capacitor } from "@capacitor/core";
import { FileTransfer } from "@capacitor/file-transfer";
import {
  Directory,
  Encoding,
  Filesystem,
} from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

const PRIVATE_SHARE_DIRECTORY = "education-template-private-share";
const PRIVATE_SHARE_PREFIX = "education-template-private-";
const SHARE_FILE_TTL_MS = 60_000;
const MAX_TEMP_FILE_COUNT = 10;
const REPORT_EXPORT_MAX_BYTES = 5 * 1024 * 1024;

const FILE_EXTENSIONS: Record<string, string> = {
  "application/msword": "doc",
  "application/vnd.ms-excel": "xls",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "text/plain": "txt",
  "text/csv": "csv",
};

export type NativeFileActionErrorCode =
  | "context_changed"
  | "share_unavailable"
  | "download_failed"
  | "share_failed"
  | "file_too_large";

export class NativeFileActionError extends Error {
  constructor(readonly code: NativeFileActionErrorCode) {
    super(code);
    this.name = "NativeFileActionError";
  }
}

let activeIdentity: string | null = null;
let identityVersion = 0;
let identityTransition: Promise<void> = Promise.resolve();
let shareSheetInFlight = false;

export function captureNativeFileContext(): number {
  return identityVersion;
}

/**
 * Temp downloads live only in this app-owned cache folder. A new identity,
 * tenant, or app session clears that folder; no private-file index is stored.
 */
export function setNativeFileIdentity(identity: string | null): Promise<void> {
  if (!Capacitor.isNativePlatform() || activeIdentity === identity) {
    return identityTransition;
  }

  activeIdentity = identity;
  identityVersion += 1;
  identityTransition = identityTransition
    .catch(() => undefined)
    .then(clearPrivateShareDirectory);
  return identityTransition;
}

export function isNativeFileActionError(
  error: unknown,
): error is NativeFileActionError {
  return error instanceof NativeFileActionError;
}

export async function shareAuthorizedPrivateFile(options: {
  url: string;
  filename: string;
  contentType: string;
  dialogTitle: string;
  expectedContext: number;
}): Promise<void> {
  await withShareSheet(options.expectedContext, async () => {
    let fileUri: string | null = null;
    let stage: "download" | "share" = "download";
    try {
      await Filesystem.mkdir({
        path: PRIVATE_SHARE_DIRECTORY,
        directory: Directory.Cache,
        recursive: true,
      });
      await prunePrivateShareDirectory();
      const path = await createPrivatePath(
        options.filename,
        options.contentType,
      );
      fileUri = (
        await Filesystem.getUri({
          path,
          directory: Directory.Cache,
        })
      ).uri;

      await FileTransfer.downloadFile({
        url: options.url,
        path: fileUri,
        progress: false,
      });
      assertCurrentContext(options.expectedContext);

      stage = "share";
      await Share.share({
        title: safeDisplayName(options.filename),
        files: [fileUri],
        dialogTitle: options.dialogTitle,
      });
      scheduleTempCleanup(fileUri);
      fileUri = null;
    } catch (error) {
      if (stage === "share" && isShareCancellation(error)) {
        if (fileUri) await deleteTempFile(fileUri);
        fileUri = null;
        return;
      }
      if (fileUri) await deleteTempFile(fileUri);
      if (error instanceof NativeFileActionError) throw error;
      throw new NativeFileActionError(
        stage === "download" ? "download_failed" : "share_failed",
      );
    }
  });
}

/**
 * Report CSVs are server-bounded to 5 MiB. Write their UTF-8 text directly so
 * native sharing does not create a larger Base64 copy in JavaScript memory.
 */
export async function shareCsvBlob(options: {
  blob: Blob;
  filename: string;
  dialogTitle: string;
  expectedContext: number;
}): Promise<void> {
  if (options.blob.size > REPORT_EXPORT_MAX_BYTES) {
    throw new NativeFileActionError("file_too_large");
  }

  await withShareSheet(options.expectedContext, async () => {
    let fileUri: string | null = null;
    let stage: "write" | "share" = "write";
    try {
      await Filesystem.mkdir({
        path: PRIVATE_SHARE_DIRECTORY,
        directory: Directory.Cache,
        recursive: true,
      });
      await prunePrivateShareDirectory();
      const path = await createPrivatePath(options.filename, "text/csv");
      fileUri = (
        await Filesystem.getUri({
          path,
          directory: Directory.Cache,
        })
      ).uri;
      await Filesystem.writeFile({
        path: fileUri,
        data: await options.blob.text(),
        encoding: Encoding.UTF8,
      });
      assertCurrentContext(options.expectedContext);

      stage = "share";
      await Share.share({
        title: safeDisplayName(options.filename),
        files: [fileUri],
        dialogTitle: options.dialogTitle,
      });
      scheduleTempCleanup(fileUri);
      fileUri = null;
    } catch (error) {
      if (stage === "share" && isShareCancellation(error)) {
        if (fileUri) await deleteTempFile(fileUri);
        fileUri = null;
        return;
      }
      if (fileUri) await deleteTempFile(fileUri);
      if (error instanceof NativeFileActionError) throw error;
      throw new NativeFileActionError(
        stage === "write" ? "download_failed" : "share_failed",
      );
    }
  });
}

async function withShareSheet(
  expectedContext: number,
  action: () => Promise<void>,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    throw new NativeFileActionError("share_unavailable");
  }

  await identityTransition;
  assertCurrentContext(expectedContext);
  if (!activeIdentity) {
    throw new NativeFileActionError("context_changed");
  }
  if (shareSheetInFlight) {
    throw new NativeFileActionError("share_unavailable");
  }

  shareSheetInFlight = true;
  try {
    const capability = await Share.canShare();
    if (!capability.value) {
      throw new NativeFileActionError("share_unavailable");
    }
    assertCurrentContext(expectedContext);
    await action();
  } finally {
    shareSheetInFlight = false;
  }
}

function assertCurrentContext(expectedContext: number): void {
  if (expectedContext !== identityVersion || !activeIdentity) {
    throw new NativeFileActionError("context_changed");
  }
}

async function createPrivatePath(
  filename: string,
  contentType: string,
): Promise<string> {
  const extension =
    FILE_EXTENSIONS[contentType.split(";")[0]?.trim().toLowerCase() ?? ""] ??
    "bin";
  const displayName = safeDisplayName(filename);
  const stem = displayName.replace(/\.[A-Za-z0-9]{1,12}$/, "") || "download";
  const uniqueName = `${PRIVATE_SHARE_PREFIX}${Date.now()}-${crypto.randomUUID()}-${stem}.${extension}`;
  return `${PRIVATE_SHARE_DIRECTORY}/${uniqueName}`;
}

function safeDisplayName(filename: string): string {
  const normalized = Array.from(filename.normalize("NFC"))
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return !(
        codePoint < 0x20 ||
        codePoint === 0x7f ||
        (codePoint >= 0x202a && codePoint <= 0x202e) ||
        (codePoint >= 0x2066 && codePoint <= 0x2069)
      );
    })
    .join("")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return normalized || "download";
}

function scheduleTempCleanup(fileUri: string): void {
  globalThis.setTimeout(() => {
    void deleteTempFile(fileUri);
  }, SHARE_FILE_TTL_MS);
}

function isShareCancellation(error: unknown): boolean {
  const message =
    error && typeof error === "object" && "message" in error &&
    typeof error.message === "string"
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  return /^share cancell?ed$/i.test(message.trim());
}

async function prunePrivateShareDirectory(): Promise<void> {
  try {
    const { files } = await Filesystem.readdir({
      path: PRIVATE_SHARE_DIRECTORY,
      directory: Directory.Cache,
    });
    const ownedFiles = files
      .filter(
        (file) =>
          file.type === "file" && file.name.startsWith(PRIVATE_SHARE_PREFIX),
      )
      .sort((left, right) => left.name.localeCompare(right.name));
    const deleteCount = Math.max(0, ownedFiles.length - MAX_TEMP_FILE_COUNT + 1);
    for (const file of ownedFiles.slice(0, deleteCount)) {
      try {
        await Filesystem.deleteFile({
          path: `${PRIVATE_SHARE_DIRECTORY}/${file.name}`,
          directory: Directory.Cache,
        });
      } catch {
        // Best effort; cache cleanup must not interrupt the current action.
      }
    }
  } catch {
    // A fresh or unavailable cache directory is handled by the write/download.
  }
}

async function deleteTempFile(fileUri: string): Promise<void> {
  try {
    await Filesystem.deleteFile({ path: fileUri });
  } catch {
    // Cache cleanup is best-effort and must not expose native errors.
  }
}

async function clearPrivateShareDirectory(): Promise<void> {
  try {
    await Filesystem.rmdir({
      path: PRIVATE_SHARE_DIRECTORY,
      directory: Directory.Cache,
      recursive: true,
    });
  } catch {
    // The folder may not exist yet; cleanup must remain non-blocking.
  }
}
