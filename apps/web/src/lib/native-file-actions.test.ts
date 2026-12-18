import { beforeEach, describe, expect, it, vi } from "vitest";

const { fileTransfer, fileSystem, share } = vi.hoisted(() => ({
  fileTransfer: { downloadFile: vi.fn() },
  fileSystem: {
    mkdir: vi.fn(),
    getUri: vi.fn(),
    writeFile: vi.fn(),
    deleteFile: vi.fn(),
    readdir: vi.fn(),
    rmdir: vi.fn(),
  },
  share: { canShare: vi.fn(), share: vi.fn() },
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
}));

vi.mock("@capacitor/file-transfer", () => ({
  FileTransfer: fileTransfer,
}));

vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  Filesystem: fileSystem,
}));

vi.mock("@capacitor/share", () => ({
  Share: share,
}));

import {
  captureNativeFileContext,
  NativeFileActionError,
  setNativeFileIdentity,
  shareAuthorizedPrivateFile,
  shareCsvBlob,
} from "./native-file-actions";

describe("native file actions", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    fileSystem.getUri.mockResolvedValue({ uri: "file:///cache/private.pdf" });
    fileSystem.mkdir.mockResolvedValue(undefined);
    fileSystem.writeFile.mockResolvedValue(undefined);
    fileSystem.deleteFile.mockResolvedValue(undefined);
    fileSystem.readdir.mockResolvedValue({ files: [] });
    fileSystem.rmdir.mockResolvedValue(undefined);
    fileTransfer.downloadFile.mockResolvedValue({ path: "file:///cache/private.pdf" });
    share.canShare.mockResolvedValue({ value: true });
    share.share.mockResolvedValue({ activityType: "" });
    await setNativeFileIdentity(null);
    await setNativeFileIdentity("user-a:school-a");
  });

  it("downloads only after authorized access and shares a local file, not the URL", async () => {
    const expectedContext = captureNativeFileContext();
    const signedUrl = "https://storage.example/private-token";

    await shareAuthorizedPrivateFile({
      url: signedUrl,
      filename: "أوراق الدعم.pdf",
      contentType: "application/pdf",
      dialogTitle: "Open, share or save",
      expectedContext,
    });

    expect(fileTransfer.downloadFile).toHaveBeenCalledWith(
      expect.objectContaining({ url: signedUrl, path: "file:///cache/private.pdf" }),
    );
    expect(share.share).toHaveBeenCalledWith({
      title: "أوراق الدعم.pdf",
      files: ["file:///cache/private.pdf"],
      dialogTitle: "Open, share or save",
    });
    expect(JSON.stringify(share.share.mock.calls)).not.toContain(signedUrl);
  });

  it("writes bounded CSV text as UTF-8 and treats a dismissed share sheet as neutral", async () => {
    const expectedContext = captureNativeFileContext();
    const csv = {
      size: 10,
      text: async () => "name,value",
    } as Blob;

    await expect(
      shareCsvBlob({
        blob: csv,
        filename: "attendance.csv",
        dialogTitle: "Save or share CSV",
        expectedContext,
      }),
    ).resolves.toBeUndefined();

    expect(fileSystem.writeFile).toHaveBeenCalledWith({
      path: "file:///cache/private.pdf",
      data: "name,value",
      encoding: "utf8",
    });
    expect(share.share).toHaveBeenCalled();
  });

  it("treats the native share-sheet cancel action as neutral", async () => {
    share.share.mockRejectedValueOnce(new Error("Share canceled"));

    await expect(
      shareAuthorizedPrivateFile({
        url: "https://storage.example/private-token",
        filename: "private.pdf",
        contentType: "application/pdf",
        dialogTitle: "Open, share or save",
        expectedContext: captureNativeFileContext(),
      }),
    ).resolves.toBeUndefined();

    expect(fileSystem.deleteFile).toHaveBeenCalledWith({
      path: "file:///cache/private.pdf",
    });
  });

  it("prunes only older app-owned cache entries before another download", async () => {
    fileSystem.readdir.mockResolvedValueOnce({
      files: [
        ...Array.from({ length: 10 }, (_, index) => ({
          name: `education-template-private-${index}-old.pdf`,
          type: "file",
        })),
        { name: "other-app-file.pdf", type: "file" },
      ],
    });

    await shareAuthorizedPrivateFile({
      url: "https://storage.example/private-token",
      filename: "private.pdf",
      contentType: "application/pdf",
      dialogTitle: "Open, share or save",
      expectedContext: captureNativeFileContext(),
    });

    expect(fileSystem.deleteFile).toHaveBeenCalledWith({
      path: "education-template-private-share/education-template-private-0-old.pdf",
      directory: "CACHE",
    });
    expect(fileSystem.deleteFile).toHaveBeenCalledTimes(1);
  });

  it("does not share a late download after identity changes", async () => {
    let finishDownload!: () => void;
    fileTransfer.downloadFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishDownload = () => resolve({ path: "file:///cache/private.pdf" });
        }),
    );
    const expectedContext = captureNativeFileContext();
    const result = shareAuthorizedPrivateFile({
      url: "https://storage.example/private-token",
      filename: "private.pdf",
      contentType: "application/pdf",
      dialogTitle: "Open, share or save",
      expectedContext,
    });

    await vi.waitFor(() => expect(fileTransfer.downloadFile).toHaveBeenCalled());
    await setNativeFileIdentity("user-b:school-b");
    finishDownload();

    await expect(result).rejects.toMatchObject({
      code: "context_changed",
    } satisfies Partial<NativeFileActionError>);
    expect(share.share).not.toHaveBeenCalled();
    expect(fileSystem.deleteFile).toHaveBeenCalledWith({
      path: "file:///cache/private.pdf",
    });
  });

  it("clears only the app-owned cache directory when identity changes", async () => {
    await setNativeFileIdentity("user-b:school-b");

    expect(fileSystem.rmdir).toHaveBeenCalledWith({
      path: "education-template-private-share",
      directory: "CACHE",
      recursive: true,
    });
  });

  it("refuses an oversized CSV before writing it", async () => {
    const expectedContext = captureNativeFileContext();

    await expect(
      shareCsvBlob({
        blob: new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]),
        filename: "large.csv",
        dialogTitle: "Save or share CSV",
        expectedContext,
      }),
    ).rejects.toMatchObject({ code: "file_too_large" });
    expect(fileSystem.writeFile).not.toHaveBeenCalled();
  });
});
