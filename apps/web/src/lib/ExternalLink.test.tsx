import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExternalLink } from "./ExternalLink";

const mocks = vi.hoisted(() => ({
  native: true,
  open: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => mocks.native },
}));

vi.mock("@capacitor/browser", () => ({
  Browser: { open: mocks.open },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/app/toast-system", () => ({
  useOptionalToast: () => ({ showToast: mocks.showToast }),
}));

function renderLink(href: string): void {
  render(
    <MemoryRouter>
      <ExternalLink href={href}>Open resource</ExternalLink>
    </MemoryRouter>,
  );
}

describe("ExternalLink", () => {
  beforeEach(() => {
    mocks.native = true;
    mocks.open.mockReset().mockResolvedValue(undefined);
    mocks.showToast.mockReset();
  });

  it("opens only validated HTTPS targets through the native browser surface", async () => {
    renderLink("https://docs.example/guide");
    fireEvent.click(screen.getByRole("link", { name: "Open resource" }));

    await waitFor(() =>
      expect(mocks.open).toHaveBeenCalledWith({
        url: "https://docs.example/guide",
      }),
    );
  });

  it("shows safe localized feedback when the native browser fails", async () => {
    mocks.open.mockRejectedValueOnce(new Error("native error details"));
    renderLink("https://docs.example/guide");
    fireEvent.click(screen.getByRole("link", { name: "Open resource" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          message: "externalLinkOpenError",
        }),
      ),
    );
    expect(mocks.showToast).not.toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("native error") }),
    );
  });

  it("keeps normal browser links as safe target-blank anchors on web", () => {
    mocks.native = false;
    renderLink("https://docs.example/guide");
    const link = screen.getByRole("link", { name: "Open resource" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(mocks.open).not.toHaveBeenCalled();
  });

  it("renders an exact same-origin destination as a React Router link", () => {
    renderLink(`${window.location.origin}/assignments/task-1?token=ignored`);
    const link = screen.getByRole("link", { name: "Open resource" });
    expect(link).toHaveAttribute("href", "/assignments/task-1");
    expect(link).not.toHaveAttribute("target");
  });

  it("does not render links with unsupported schemes", () => {
    const { container } = render(
      <MemoryRouter>
        <ExternalLink href="javascript:alert(1)">Open resource</ExternalLink>
      </MemoryRouter>,
    );
    expect(container.querySelector("a")).toBeNull();
  });
});
