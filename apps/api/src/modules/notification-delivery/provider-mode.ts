export type NotificationProviderMode = "fake" | "disabled";
export type RuntimeMode = "development" | "test" | "production";

export class NotificationProviderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotificationProviderConfigurationError";
  }
}

export function resolveNotificationProviderMode(
  env: NodeJS.ProcessEnv = process.env,
  runtimeMode?: RuntimeMode,
): NotificationProviderMode {
  const mode =
    runtimeMode ??
    (env["NODE_ENV"]?.trim() === "production"
      ? "production"
      : env["NODE_ENV"]?.trim() === "test" || env["VITEST"] !== undefined
        ? "test"
        : "development");
  const raw = env["NOTIFICATION_PROVIDER_MODE"]?.trim().toLowerCase();
  const configured = raw === undefined || raw === "" ? undefined : raw;

  if (
    configured !== undefined &&
    configured !== "fake" &&
    configured !== "disabled"
  ) {
    throw new NotificationProviderConfigurationError(
      "NOTIFICATION_PROVIDER_MODE must be either 'fake' or 'disabled'.",
    );
  }

  if (mode === "production" && configured === "fake") {
    throw new NotificationProviderConfigurationError(
      "NOTIFICATION_PROVIDER_MODE must not simulate delivery in production.",
    );
  }

  return configured ?? (mode === "production" ? "disabled" : "fake");
}
