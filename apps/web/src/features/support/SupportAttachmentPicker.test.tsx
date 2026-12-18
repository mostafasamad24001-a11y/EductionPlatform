import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SupportAttachmentPicker,
  type SupportAttachmentDraft,
} from "./SupportAttachmentPicker";

const { tenantApiClientMock } = vi.hoisted(() => ({
  tenantApiClientMock: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => tenantApiClientMock(...args),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        "attach.add": "Add files",
        "attach.uploading": "Uploading...",
        "attach.remove": "Remove attachment",
        "attach.failed": "Upload failed. Remove the file and try again.",
        "attach.emptyFile": "This file is empty.",
        "attach.tooLarge": "File is too large.",
        "attach.badType": "File type is not allowed.",
        "attach.badName": "File name is invalid.",
        "attach.maxCount": "Maximum files reached.",
      })[key] ?? key,
  }),
}));

function TestPicker({
  disabled = false,
  contextKey = "user-1:member-1:school-1",
}: {
  disabled?: boolean;
  contextKey?: string;
}) {
  const [drafts, setDrafts] = useState<SupportAttachmentDraft[]>([]);
  return (
    <>
      <SupportAttachmentPicker
        institutionId="school-1"
        contextKey={contextKey}
        drafts={drafts}
        onChange={setDrafts}
        disabled={disabled}
      />
      <output data-testid="drafts">{JSON.stringify(drafts)}</output>
    </>
  );
}

describe("SupportAttachmentPicker", () => {
  beforeEach(() => {
    tenantApiClientMock.mockReset();
    tenantApiClientMock.mockResolvedValue({
      uploadUrl: "/api/v1/dev-storage/write/capability",
      objectKey: "server-generated-key",
      requiredHeaders: { "x-upsert": "false" },
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the standard multi-file picker disabled with its form", () => {
    render(<TestPicker disabled />);
    expect(screen.getByRole("button", { name: "Add files" })).toBeDisabled();
    expect(screen.getByLabelText("Add files")).toBeDisabled();
  });

  it("rejects an empty file before requesting a server upload reservation", async () => {
    render(<TestPicker />);
    const input = screen.getByLabelText("Add files") as HTMLInputElement;

    fireEvent.click(input);
    fireEvent.change(input, {
      target: { files: [new File([], "empty.txt", { type: "text/plain" })] },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This file is empty.",
    );
    expect(tenantApiClientMock).not.toHaveBeenCalled();
    expect(input.value).toBe("");
  });

  it("accepts multiple files, uses the existing reservation pipeline, and allows same-file reselection", async () => {
    const fetchMock = vi.mocked(fetch);
    render(<TestPicker />);
    const input = screen.getByLabelText("Add files") as HTMLInputElement;
    const file = new File(["notes"], "notes.txt", { type: "text/plain" });
    const secondFile = new File(["more notes"], "second.txt", {
      type: "text/plain",
    });

    expect(input.multiple).toBe(true);
    fireEvent.click(input);
    fireEvent.change(input, { target: { files: [file, secondFile] } });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId("drafts").textContent).toContain('"status":"ready"'),
    );
    expect(tenantApiClientMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        method: "POST",
        body: file,
      }),
    );
    expect(input.value).toBe("");

    fireEvent.click(input);
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId("drafts").textContent ?? "[]"))
        .toHaveLength(3),
    );
  });

  it("aborts a pending attachment when the account or institution context changes", async () => {
    let resolveReservation:
      | ((value: {
          uploadUrl: string;
          objectKey: string;
          requiredHeaders: Record<string, string>;
        }) => void)
      | undefined;
    tenantApiClientMock.mockImplementation(
      (_path: string, _institutionId: string, options: { signal: AbortSignal }) =>
        new Promise((resolve) => {
          options.signal.addEventListener("abort", () => resolveReservation?.({
            uploadUrl: "/api/v1/dev-storage/write/capability",
            objectKey: "server-generated-key",
            requiredHeaders: { "x-upsert": "false" },
          }));
          resolveReservation = resolve;
        }),
    );

    const view = render(<TestPicker contextKey="user-1:member-1:school-1" />);
    const input = screen.getByLabelText("Add files") as HTMLInputElement;
    fireEvent.click(input);
    fireEvent.change(input, {
      target: { files: [new File(["private"], "private.txt", { type: "text/plain" })] },
    });
    await waitFor(() => expect(tenantApiClientMock).toHaveBeenCalledOnce());
    const requestOptions = tenantApiClientMock.mock.calls[0]?.[2] as {
      signal: AbortSignal;
    };

    view.rerender(<TestPicker contextKey="user-2:member-2:school-1" />);

    expect(requestOptions.signal.aborted).toBe(true);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(JSON.parse(screen.getByTestId("drafts").textContent ?? "[]")).toEqual([]),
    );
  });

  it("rejects a file returned by a picker opened under a different context", () => {
    const view = render(<TestPicker contextKey="user-1:member-1:school-1" />);
    const input = screen.getByLabelText("Add files") as HTMLInputElement;
    fireEvent.click(input);

    view.rerender(<TestPicker contextKey="user-2:member-2:school-1" />);
    fireEvent.change(input, {
      target: { files: [new File(["private"], "private.txt", { type: "text/plain" })] },
    });

    expect(tenantApiClientMock).not.toHaveBeenCalled();
    expect(JSON.parse(screen.getByTestId("drafts").textContent ?? "[]")).toEqual([]);
  });
});
