import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

export type ToastTone = "success" | "error" | "warning" | "info";

export interface ToastInput {
  tone: ToastTone;
  message: string;
  dedupeKey?: string;
  durationMs?: number;
}

interface ToastEntry extends ToastInput {
  id: number;
}

interface ToastContextValue {
  showToast: (input: ToastInput) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const MAX_VISIBLE_TOASTS = 3;
const DEDUPE_WINDOW_MS = 4_000;

const toneClasses: Record<ToastTone, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-950",
  error: "border-red-200 bg-red-50 text-red-950",
  warning: "border-amber-200 bg-amber-50 text-amber-950",
  info: "border-sky-200 bg-sky-50 text-sky-950",
};

const toneMarks: Record<ToastTone, string> = {
  success: "✓",
  error: "!",
  warning: "!",
  info: "i",
};

export function ToastProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const { t } = useTranslation("common");
  const [entries, setEntries] = useState<ToastEntry[]>([]);
  const entriesRef = useRef(entries);
  const timersRef = useRef(new Map<number, number>());
  const lastShownAt = useRef(new Map<string, number>());
  const nextId = useRef(0);
  entriesRef.current = entries;

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    const next = entriesRef.current.filter((entry) => entry.id !== id);
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const showToast = useCallback(
    (input: ToastInput) => {
      const now = Date.now();
      const signature = input.dedupeKey ?? `${input.tone}:${input.message}`;
      const lastShown = lastShownAt.current.get(signature);
      if (lastShown !== undefined && now - lastShown < DEDUPE_WINDOW_MS) return;
      lastShownAt.current.set(signature, now);
      for (const [key, shownAt] of lastShownAt.current) {
        if (now - shownAt > DEDUPE_WINDOW_MS) lastShownAt.current.delete(key);
      }

      const id = ++nextId.current;
      const visible = entriesRef.current;
      if (visible.length >= MAX_VISIBLE_TOASTS) {
        const removed = visible.slice(0, visible.length - MAX_VISIBLE_TOASTS + 1);
        for (const entry of removed) {
          const timer = timersRef.current.get(entry.id);
          if (timer !== undefined) window.clearTimeout(timer);
          timersRef.current.delete(entry.id);
        }
      }
      const next = [...entriesRef.current.slice(-(MAX_VISIBLE_TOASTS - 1)), { ...input, id }];
      entriesRef.current = next;
      setEntries(next);

      const duration = Math.max(1_500, Math.min(input.durationMs ?? 6_000, 12_000));
      const timer = window.setTimeout(() => dismissToast(id), duration);
      timersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  useEffect(
    () => () => {
      for (const timer of timersRef.current.values()) window.clearTimeout(timer);
      timersRef.current.clear();
    },
    [],
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        className="app-toast-region fixed z-[100] grid gap-2"
        aria-label={t("toast.regionLabel")}
      >
        {entries.map((entry) => (
          <div
            key={entry.id}
            role={entry.tone === "error" ? "alert" : "status"}
            aria-atomic="true"
            data-testid="toast"
            data-tone={entry.tone}
            className={`flex items-start gap-3 rounded-xl border p-4 shadow-lg ${toneClasses[entry.tone]}`}
          >
            <span
              aria-hidden="true"
              className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-current text-sm font-bold"
            >
              {toneMarks[entry.tone]}
            </span>
            <p className="min-w-0 flex-1 text-sm font-medium leading-6">
              {entry.message}
            </p>
            <button
              type="button"
              onClick={() => dismissToast(entry.id)}
              aria-label={t("toast.dismiss")}
              className="rounded px-2 py-1 text-sm font-semibold hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (!value) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return value;
}

export function useOptionalToast(): ToastContextValue | null {
  return useContext(ToastContext);
}
