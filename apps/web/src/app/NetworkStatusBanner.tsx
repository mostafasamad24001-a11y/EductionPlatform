import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { onlineManager } from "@tanstack/react-query";

function subscribeOnline(listener: () => void): () => void {
  return onlineManager.subscribe(listener);
}

function getOnlineSnapshot(): boolean {
  return onlineManager.isOnline() ?? true;
}

export function NetworkStatusBanner(): React.JSX.Element | null {
  const { t } = useTranslation("common");
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    () => true,
  );

  if (isOnline) return null;

  return (
    <div
      className="network-status-banner"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="network-status-banner"
      data-connectivity="offline"
    >
      <span className="network-status-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" focusable="false">
          <path d="M3 9.5a15 15 0 0 1 18 0M6.5 13a9.5 9.5 0 0 1 11 0M10 16.5a4 4 0 0 1 4 0M12 20h.01" />
          <path d="m4 4 16 16" />
        </svg>
      </span>
      <p>{t("networkUnavailable")}</p>
    </div>
  );
}
