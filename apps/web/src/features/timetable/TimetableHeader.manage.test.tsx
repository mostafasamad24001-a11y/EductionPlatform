import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { TimetableHeader } from "./TimetableHeader";

function renderHeader(props: {
  canManage?: boolean;
  onNewSession?: (() => void) | undefined;
}) {
  const onNewSession = props.onNewSession;
  render(
    <MemoryRouter><TimetableHeader
      view="day"
      date="2026-09-01"
      onViewChange={vi.fn()}
      onPrevious={vi.fn()}
      onNext={vi.fn()}
      onToday={vi.fn()}
      canManage={props.canManage}
      onNewSession={onNewSession}
    /></MemoryRouter>,
  );
  return onNewSession;
}

describe("TimetableHeader — New Session manage gating", () => {
  it("shows New Session only when canManage AND onNewSession provided", () => {
    const onNewSession = renderHeader({ canManage: true, onNewSession: vi.fn() });
    const button = screen.getByRole("button", { name: /new session/i });
    expect(button).toBeInTheDocument();
    fireEvent.click(button);
    expect(onNewSession).toHaveBeenCalledTimes(1);
  });

  it("hides New Session for a canManage=false caller", () => {
    renderHeader({ canManage: false });
    expect(screen.queryByRole("button", { name: /new session/i })).toBeNull();
  });

  it("hides New Session when canManage true but no onNewSession handler wired", () => {
    renderHeader({ canManage: true });
    expect(screen.queryByRole("button", { name: /new session/i })).toBeNull();
  });
});
