import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { apiDownloadMock, nativeRuntime, shareCsvBlobMock } = vi.hoisted(() => ({
  apiDownloadMock: vi.fn(),
  nativeRuntime: { value: false },
  shareCsvBlobMock: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => nativeRuntime.value },
}));

vi.mock("@/lib/native-file-actions", () => ({
  captureNativeFileContext: () => 44,
  isNativeFileActionError: () => false,
  shareCsvBlob: (...args: unknown[]) => shareCsvBlobMock(...args),
}));

vi.mock("../../lib/api-client", () => ({
  apiDownload: apiDownloadMock,
  ApiClientError: class ApiClientError extends Error {
    code: string;
    status: number;
    constructor(status: number, body: { code: string; message: string }) {
      super(body.message);
      this.code = body.code;
      this.status = status;
    }
  },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        "reportExport.button": "Download CSV",
        "reportExport.loading": "Preparing CSV…",
        "reportExport.error": "Could not export this report. Try again.",
        "reportExport.tooLarge": "Narrow the filters and try again.",
        "reportExport.retry": "Try export again",
        "reportExport.downloadStarted": "Your report download has started.",
        "reportExport.saveOrShare": "Save or share CSV",
        "toast.regionLabel": "Notifications",
        "toast.dismiss": "Dismiss notification",
      })[key] ?? key,
    i18n: { language: "ar", resolvedLanguage: "ar" },
  }),
}));

import { ReportExportButton } from "./ReportExportButton";
import { ToastProvider } from "@/app/toast-system";
import { ApiClientError } from "../../lib/api-client";

function renderExportButton(props: Parameters<typeof ReportExportButton>[0]) {
  return render(
    <ToastProvider>
      <ReportExportButton {...props} />
    </ToastProvider>,
  );
}

describe("ReportExportButton", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    apiDownloadMock.mockReset();
    nativeRuntime.value = false;
    shareCsvBlobMock.mockReset().mockResolvedValue(undefined);
    apiDownloadMock.mockResolvedValue({
      blob: new Blob(["csv"], { type: "text/csv" }),
      contentDisposition: 'attachment; filename="attendance-2026-10-24.csv"',
    });
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:report-export"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: originalCreateObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: originalRevokeObjectURL,
    });
    vi.restoreAllMocks();
  });

  it("downloads using applied filters, Arabic locale, and no page pagination", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderExportButton({
      reportKey: "attendance",
      subjectOfferingId: "11111111-1111-1111-1111-111111111111",
      filters: {
        search: "Math class",
        dateFrom: "2026-09-01",
        dateTo: "2026-10-24",
        sortField: "studentName",
        sortDirection: "asc",
      },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(apiDownloadMock).toHaveBeenCalledTimes(1));
    expect(click).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Your report download has started."),
    ).toBeTruthy();

    const [path, options] = apiDownloadMock.mock.calls[0] as [string, { signal: AbortSignal }];
    const url = new URL(path, "http://test.local");
    expect(url.pathname).toBe("/api/v2/reports/attendance/export");
    expect(url.searchParams.get("format")).toBe("csv");
    expect(url.searchParams.get("locale")).toBe("ar");
    expect(url.searchParams.get("subjectOfferingId")).toBe("11111111-1111-1111-1111-111111111111");
    expect(url.searchParams.get("search")).toBe("Math class");
    expect(url.searchParams.get("dateFrom")).toBe("2026-09-01");
    expect(url.searchParams.get("dateTo")).toBe("2026-10-24");
    expect(url.searchParams.has("limit")).toBe(false);
    expect(url.searchParams.has("offset")).toBe(false);
    expect(options.signal).toBeInstanceOf(AbortSignal);

    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe("attendance-2026-10-24.csv");
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 1_050));
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:report-export");
  });

  it("aborts an in-flight download when the report view unmounts", () => {
    let requestSignal: AbortSignal | undefined;
    apiDownloadMock.mockImplementationOnce(
      (_path: string, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          requestSignal = options.signal;
          options.signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    );
    const view = renderExportButton({
      reportKey: "attendance-own",
      subjectOfferingId: "11111111-1111-1111-1111-111111111111",
    });
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    expect(requestSignal).toBeInstanceOf(AbortSignal);

    view.unmount();

    expect(requestSignal?.aborted).toBe(true);
  });

  it("uses the native share sheet for the authenticated CSV instead of a Blob URL", async () => {
    nativeRuntime.value = true;
    const createObjectURL = vi.mocked(URL.createObjectURL);
    renderExportButton({
      reportKey: "attendance",
      subjectOfferingId: "11111111-1111-1111-1111-111111111111",
    });

    fireEvent.click(screen.getByRole("button", { name: "Save or share CSV" }));

    await waitFor(() => expect(shareCsvBlobMock).toHaveBeenCalledTimes(1));
    expect(shareCsvBlobMock).toHaveBeenCalledWith({
      blob: expect.any(Blob),
      filename: "attendance-2026-10-24.csv",
      dialogTitle: "Save or share CSV",
      expectedContext: 44,
    });
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("shows a safe export-size error and offers an explicit retry", async () => {
    apiDownloadMock.mockRejectedValueOnce(
      new ApiClientError(413, {
        code: "EXPORT_TOO_LARGE",
        message: "Sensitive server detail must not be shown.",
      }),
    );
    renderExportButton({
      reportKey: "attendance",
      subjectOfferingId: "11111111-1111-1111-1111-111111111111",
    });

    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Narrow the filters and try again.",
    );
    expect(
      screen.getByRole("button", { name: "Try export again" }),
    ).toBeEnabled();
    expect(
      screen.queryByText("Sensitive server detail must not be shown."),
    ).toBeNull();
  });
});
