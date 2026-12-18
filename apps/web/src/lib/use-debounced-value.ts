import { useEffect, useState } from "react";

/**
 * Debounce a rapidly changing value (Phase 3 — Prompt 4).
 *
 * Returns `value` after it has stayed unchanged for `delayMs`. Used by the
 * platform institution search box so typing does not fire a request per
 * keystroke — the URL (and therefore the query) only updates once the input
 * settles. Dependency-free by design: no library for one `setTimeout`.
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
