import { useLayoutEffect, useRef, type RefObject } from "react";
import { registerNativeBackOverlay } from "../native-navigation-state";

interface ModalFocusOptions {
  active?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  onEscape?: () => void;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled):not([type='hidden'])",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

interface DocumentScrollLockSnapshot {
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  bodyOverflow: string;
  bodyOverscrollBehavior: string;
  bodyPaddingInlineEnd: string;
}

let activeDocumentScrollLocks = 0;
let documentScrollLockSnapshot: DocumentScrollLockSnapshot | null = null;

function acquireDocumentScrollLock(): () => void {
  if (activeDocumentScrollLocks === 0) {
    const html = document.documentElement;
    const body = document.body;
    const scrollbarWidth =
      html.clientWidth > 0
        ? Math.max(0, window.innerWidth - html.clientWidth)
        : 0;

    documentScrollLockSnapshot = {
      htmlOverflow: html.style.overflow,
      htmlOverscrollBehavior: html.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyOverscrollBehavior: body.style.overscrollBehavior,
      bodyPaddingInlineEnd: body.style.paddingInlineEnd,
    };

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "contain";

    if (scrollbarWidth > 0) {
      const currentPadding =
        Number.parseFloat(getComputedStyle(body).paddingInlineEnd) || 0;
      body.style.paddingInlineEnd = `${currentPadding + scrollbarWidth}px`;
    }
  }

  activeDocumentScrollLocks += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;
    activeDocumentScrollLocks = Math.max(0, activeDocumentScrollLocks - 1);
    if (activeDocumentScrollLocks > 0 || !documentScrollLockSnapshot) return;

    const snapshot = documentScrollLockSnapshot;
    documentScrollLockSnapshot = null;
    document.documentElement.style.overflow = snapshot.htmlOverflow;
    document.documentElement.style.overscrollBehavior =
      snapshot.htmlOverscrollBehavior;
    document.body.style.overflow = snapshot.bodyOverflow;
    document.body.style.overscrollBehavior = snapshot.bodyOverscrollBehavior;
    document.body.style.paddingInlineEnd = snapshot.bodyPaddingInlineEnd;
  };
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.closest("[hidden], [inert], [aria-hidden='true']"),
  );
}

/**
 * Keep keyboard focus inside an open modal, hide its background from
 * interaction/assistive technology, and restore focus when it closes.
 */
export function useModalFocus<T extends HTMLElement>(
  containerRef: RefObject<T | null>,
  { active = true, initialFocusRef, onEscape }: ModalFocusOptions = {},
): void {
  const onEscapeRef = useRef(onEscape);
  const initialFocusRefRef = useRef(initialFocusRef);
  const backOverlayIdRef = useRef(Symbol("native-back-overlay"));

  useLayoutEffect(() => {
    onEscapeRef.current = onEscape;
    initialFocusRefRef.current = initialFocusRef;
  }, [initialFocusRef, onEscape]);

  useLayoutEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    const isolated: Array<{
      element: HTMLElement;
      inert: boolean;
      ariaHidden: string | null;
    }> = [];
    const releaseDocumentScrollLock = acquireDocumentScrollLock();
    const unregisterNativeBackOverlay = registerNativeBackOverlay(
      backOverlayIdRef.current,
      () => onEscapeRef.current?.(),
    );

    let branch: HTMLElement | null = container;
    while (branch) {
      const parentNode: HTMLElement | null = branch.parentElement;
      if (!parentNode) break;
      for (const sibling of Array.from(parentNode.children)) {
        if (sibling === branch || !(sibling instanceof HTMLElement)) continue;
        if (sibling.hasAttribute("data-modal-backdrop")) continue;
        isolated.push({
          element: sibling,
          inert: sibling.inert,
          ariaHidden: sibling.getAttribute("aria-hidden"),
        });
        sibling.inert = true;
        sibling.setAttribute("aria-hidden", "true");
      }
      if (parentNode === document.body) break;
      branch = parentNode;
    }

    const focusables = getFocusableElements(container);
    const alreadyFocusedInside = container.contains(document.activeElement);
    const initialFocus = initialFocusRefRef.current?.current;
    if (!alreadyFocusedInside) {
      (initialFocus ?? focusables[0] ?? container).focus({
        preventScroll: true,
      });
    }

    const isTopmostModal = () => {
      const modals = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]',
        ),
      );
      return modals.at(-1) === container;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTopmostModal()) return;

      if (event.key === "Escape" && onEscapeRef.current) {
        event.preventDefault();
        onEscapeRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const currentFocusables = getFocusableElements(container);
      const first = currentFocusables[0];
      const last = currentFocusables.at(-1);
      if (!first || !last) {
        event.preventDefault();
        container.focus();
        return;
      }

      const currentIndex = currentFocusables.indexOf(
        document.activeElement as HTMLElement,
      );
      if (event.shiftKey && (currentIndex <= 0 || !container.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (currentIndex === currentFocusables.length - 1 ||
          !container.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      unregisterNativeBackOverlay();
      releaseDocumentScrollLock();
      for (const { element, inert, ariaHidden } of isolated.reverse()) {
        element.inert = inert;
        if (ariaHidden === null) element.removeAttribute("aria-hidden");
        else element.setAttribute("aria-hidden", ariaHidden);
      }
      if (previousFocus?.isConnected) {
        previousFocus.focus({ preventScroll: true });
      } else {
        document.getElementById("main-content")?.focus({ preventScroll: true });
      }
    };
  }, [active, containerRef]);
}
