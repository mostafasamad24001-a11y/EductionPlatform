import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  InlineErrorState,
  NoResultsState,
  PageLoadingState,
} from "./ux-states";

describe("shared UX state primitives", () => {
  it("announces page loading without placing server data in decorative skeletons", () => {
    render(<PageLoadingState label="Loading profile" />);

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("Loading profile");
    expect(
      screen
        .getByTestId("page-loading-state")
        .querySelector(".skeleton")
        ?.closest('[aria-hidden="true"]'),
    ).not.toBeNull();
  });

  it("keeps retryable errors visible and invokes only the explicit safe retry", () => {
    const onRetry = vi.fn();
    render(
      <InlineErrorState
        title="Could not load this section"
        description="Your changes are safe."
        retryLabel="Try again"
        onRetry={onRetry}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("offers a clear action for filtered no-results state", () => {
    const onClear = vi.fn();
    render(
      <NoResultsState
        title="No matching records"
        description="Try clearing the search."
        clearLabel="Clear filters"
        onClear={onClear}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClear).toHaveBeenCalledOnce();
  });
});
