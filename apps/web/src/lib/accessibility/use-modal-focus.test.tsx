import { useRef, useState } from "react";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useModalFocus } from "./use-modal-focus";

function NestedModalHarness(): React.JSX.Element {
  const [outerOpen, setOuterOpen] = useState(false);
  const [innerOpen, setInnerOpen] = useState(false);
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useModalFocus(outerRef, {
    active: outerOpen,
    onEscape: () => setOuterOpen(false),
  });
  useModalFocus(innerRef, {
    active: innerOpen,
    onEscape: () => setInnerOpen(false),
  });

  return (
    <>
      <button
        data-testid="background"
        onClick={() => setOuterOpen(true)}
      >
        Open outer dialog
      </button>
      {outerOpen && (
        <div ref={outerRef} role="dialog" aria-modal="true" tabIndex={-1}>
          <button onClick={() => setInnerOpen(true)}>Open nested dialog</button>
          <button>Outer last action</button>
          {innerOpen && (
            <div ref={innerRef} role="dialog" aria-modal="true" tabIndex={-1}>
              <button>Inner first action</button>
              <button>Inner last action</button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

describe("useModalFocus nested dialogs", () => {
  it("keeps document scrolling locked until the last nested dialog closes", () => {
    const originalHtmlStyles = {
      overflow: document.documentElement.style.overflow,
      overscrollBehavior: document.documentElement.style.overscrollBehavior,
    };
    const originalBodyStyles = {
      overflow: document.body.style.overflow,
      overscrollBehavior: document.body.style.overscrollBehavior,
      paddingInlineEnd: document.body.style.paddingInlineEnd,
    };
    document.documentElement.style.overflow = "clip";
    document.documentElement.style.overscrollBehavior = "auto";
    document.body.style.overflow = "scroll";
    document.body.style.overscrollBehavior = "auto";
    document.body.style.paddingInlineEnd = "8px";

    const view = render(<NestedModalHarness />);
    try {
      const background = view.getByTestId("background");
      fireEvent.click(background);
      expect(document.documentElement.style.overflow).toBe("hidden");
      expect(document.body.style.overflow).toBe("hidden");
      expect(document.documentElement.style.overscrollBehavior).toBe("none");
      expect(document.body.style.overscrollBehavior).toBe("contain");

      fireEvent.click(view.getByRole("button", { name: "Open nested dialog" }));
      fireEvent.keyDown(document, { key: "Escape" });
      expect(view.getAllByRole("dialog")).toHaveLength(1);
      expect(document.documentElement.style.overflow).toBe("hidden");

      fireEvent.keyDown(document, { key: "Escape" });
      expect(view.queryAllByRole("dialog")).toHaveLength(0);
      expect(document.documentElement.style.overflow).toBe("clip");
      expect(document.documentElement.style.overscrollBehavior).toBe("auto");
      expect(document.body.style.overflow).toBe("scroll");
      expect(document.body.style.overscrollBehavior).toBe("auto");
      expect(document.body.style.paddingInlineEnd).toBe("8px");
    } finally {
      view.unmount();
      document.documentElement.style.overflow = originalHtmlStyles.overflow;
      document.documentElement.style.overscrollBehavior =
        originalHtmlStyles.overscrollBehavior;
      document.body.style.overflow = originalBodyStyles.overflow;
      document.body.style.overscrollBehavior =
        originalBodyStyles.overscrollBehavior;
      document.body.style.paddingInlineEnd = originalBodyStyles.paddingInlineEnd;
    }
  });

  it("traps focus in the topmost dialog, closes one layer, and restores focus", () => {
    const { getByRole, getByTestId, queryAllByRole } = render(
      <NestedModalHarness />,
    );
    const background = getByTestId("background");
    background.focus();
    fireEvent.click(background);
    const openNested = getByRole("button", { name: "Open nested dialog" });
    expect(openNested).toHaveFocus();
    expect(background).toHaveAttribute("aria-hidden", "true");

    fireEvent.click(openNested);
    const innerFirst = getByRole("button", { name: "Inner first action" });
    const innerLast = getByRole("button", { name: "Inner last action" });
    expect(innerFirst).toHaveFocus();

    fireEvent.keyDown(innerLast, { key: "Tab" });
    expect(innerFirst).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(queryAllByRole("dialog")).toHaveLength(1);
    expect(openNested).toHaveFocus();
    expect(background).toHaveAttribute("aria-hidden", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(queryAllByRole("dialog")).toHaveLength(0);
    expect(background).toHaveFocus();
    expect(background).not.toHaveAttribute("aria-hidden");
  });

  it("returns focus to main content when no trigger had focus", () => {
    function UntriggeredDialog(): React.JSX.Element {
      const [open, setOpen] = useState(true);
      const dialogRef = useRef<HTMLDivElement>(null);
      useModalFocus(dialogRef, {
        active: open,
        onEscape: () => setOpen(false),
      });

      return (
        <main id="main-content" tabIndex={-1}>
          {open && (
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              tabIndex={-1}
            >
              <button>Close</button>
            </div>
          )}
        </main>
      );
    }

    const { getByRole, queryByRole } = render(<UntriggeredDialog />);
    expect(getByRole("button", { name: "Close" })).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(queryByRole("dialog")).toBeNull();
    expect(document.getElementById("main-content")).toHaveFocus();
  });
});
