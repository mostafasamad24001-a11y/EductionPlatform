import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { onlineManager } from "@tanstack/react-query";
import { NetworkStatusBanner } from "./NetworkStatusBanner";

describe("NetworkStatusBanner", () => {
  afterEach(() => {
    act(() => onlineManager.setOnline(true));
  });

  it("announces one localized connection hint while offline", () => {
    act(() => onlineManager.setOnline(false));
    render(<NetworkStatusBanner />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "No connection right now",
    );
    expect(screen.getByRole("status")).toHaveAttribute(
      "data-connectivity",
      "offline",
    );
    expect(screen.getAllByTestId("network-status-banner")).toHaveLength(1);
  });

  it("hides after the shared online signal returns", () => {
    act(() => onlineManager.setOnline(false));
    const { rerender } = render(<NetworkStatusBanner />);
    expect(screen.getByRole("status")).toBeInTheDocument();

    act(() => onlineManager.setOnline(true));
    rerender(<NetworkStatusBanner />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
