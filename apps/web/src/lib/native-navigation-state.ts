export interface NativeRouteEntry {
  key: string;
  pathname: string;
  search: string;
  hash: string;
}

export type RouteNavigationAction = "POP" | "PUSH" | "REPLACE";
export type NativeBackAction =
  | "dismiss-overlay"
  | "route-back"
  | "deep-link-fallback"
  | "stay";

const MAX_TRACKED_ROUTE_ENTRIES = 100;

/**
 * Tracks only React Router location metadata so native Back never trusts
 * unrelated WebView history. It is not a second route/screen stack.
 */
export function createNativeRouteHistory() {
  let entries: NativeRouteEntry[] = [];
  let index = -1;

  return {
    observe(entry: NativeRouteEntry, action: RouteNavigationAction): void {
      if (index < 0) {
        entries = [entry];
        index = 0;
        return;
      }

      if (action === "PUSH") {
        entries = [...entries.slice(0, index + 1), entry];
        if (entries.length > MAX_TRACKED_ROUTE_ENTRIES) entries.shift();
        index = entries.length - 1;
        return;
      }

      if (action === "REPLACE") {
        entries[index] = entry;
        return;
      }

      const targetIndex = entries.findIndex((candidate) => candidate.key === entry.key);
      if (targetIndex < 0) {
        // A browser/native history entry outside the observed app session is
        // not safe to pop into. Re-baseline instead of guessing.
        entries = [entry];
        index = 0;
        return;
      }
      index = targetIndex;
    },

    reset(entry: NativeRouteEntry): void {
      entries = [entry];
      index = 0;
    },

    canGoBack(): boolean {
      return index > 0;
    },

    currentIndex(): number {
      return index;
    },

    entryCount(): number {
      return entries.length;
    },
  };
}

interface NativeBackOverlay {
  id: symbol;
  sequence: number;
  onBack?: () => void;
}

const backOverlays = new Map<symbol, NativeBackOverlay>();
let nextOverlaySequence = 0;
type NativeLeaveGuard = {
  id: symbol;
  sequence: number;
  canLeave: () => boolean | Promise<boolean>;
};
const backGuards = new Map<symbol, NativeLeaveGuard>();

/**
 * Modal owners register their existing close action; a modal without an
 * Escape/close action still consumes native Back rather than popping the page.
 */
export function registerNativeBackOverlay(
  id: symbol,
  onBack?: () => void,
): () => void {
  const overlay: NativeBackOverlay = {
    id,
    sequence: ++nextOverlaySequence,
    onBack,
  };
  backOverlays.set(id, overlay);
  return () => {
    if (backOverlays.get(id) === overlay) backOverlays.delete(id);
  };
}

/**
 * Dirty page-level forms register a leave check for native Back. This remains
 * a UX safeguard only; it does not grant or replace server authorization.
 */
export function registerNativeLeaveGuard(
  id: symbol,
  canLeave: () => boolean | Promise<boolean>,
): () => void {
  const guard: NativeLeaveGuard = {
    id,
    sequence: ++nextOverlaySequence,
    canLeave,
  };
  backGuards.set(id, guard);
  return () => {
    if (backGuards.get(id) === guard) backGuards.delete(id);
  };
}

/** Check only the topmost active page guard, matching overlay stack order. */
export function canProceedWithNativeLeave(): boolean | Promise<boolean> {
  const topmost = [...backGuards.values()].sort(
    (left, right) => right.sequence - left.sequence,
  )[0];
  if (!topmost) return true;
  try {
    return topmost.canLeave();
  } catch {
    // A failing prompt must not discard a possibly dirty page.
    return false;
  }
}

export function hasNativeBackOverlay(): boolean {
  return backOverlays.size > 0;
}

export function dismissTopNativeBackOverlay(): boolean {
  const topmost = [...backOverlays.values()].sort(
    (left, right) => right.sequence - left.sequence,
  )[0];
  if (!topmost) return false;
  try {
    topmost.onBack?.();
  } catch {
    // A failed close must not fall through and navigate the route underneath.
  }
  return true;
}

export function decideNativeBackAction(input: {
  hasOverlay: boolean;
  canGoBack: boolean;
  hasDeepLinkFallback: boolean;
}): NativeBackAction {
  if (input.hasOverlay) return "dismiss-overlay";
  if (input.canGoBack) return "route-back";
  if (input.hasDeepLinkFallback) return "deep-link-fallback";
  return "stay";
}

export function hasNativeDeepLinkFallback(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    "nativeDeepLinkFallback" in state &&
    (state as { nativeDeepLinkFallback?: unknown }).nativeDeepLinkFallback === true
  );
}
