import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { registerNativeLeaveGuard } from "../native-navigation-state";

/**
 * Warn before the browser navigates away while a page-level form has
 * unsaved changes. Android system Back uses the same confirmation policy;
 * drawer/dialog flows use `confirmDiscardChanges` instead.
 */
export function useDirtyNavigationGuard(enabled: boolean): void {
  const { t } = useTranslation("common");
  useEffect(() => {
    if (!enabled) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    const unregisterBackGuard = registerNativeLeaveGuard(
      Symbol("dirty-page"),
      () => confirmDiscardChanges(t("unsavedChangesConfirm")),
    );
    return () => {
      window.removeEventListener("beforeunload", handler);
      unregisterBackGuard();
    };
  }, [enabled, t]);
}

/** Confirm before discarding a dirty drawer/dialog form. */
export function confirmDiscardChanges(
  message = "You have unsaved changes. Discard them?",
): boolean {
  return window.confirm(message);
}
