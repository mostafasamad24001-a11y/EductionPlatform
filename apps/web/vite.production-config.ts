import { resolveSupabasePublicConfig } from "./src/lib/supabase-public-config.js";

export function assertWebProductionBuildContract(options: {
  command: string;
  mode: string;
  authMode: string | undefined;
  buildTarget: string | undefined;
  apiBaseUrl: string | undefined;
  supabaseUrl: string | undefined;
  supabaseAnonKey: string | undefined;
}): void {
  if (options.command !== "build" || options.mode !== "production") return;

  if (options.buildTarget === "development" && options.authMode === "local") {
    return;
  }

  if (options.authMode !== "supabase") {
    throw new Error(
      "Production web builds require VITE_AUTH_MODE=supabase. Use the explicit development native sync flow for local auth.",
    );
  }

  assertPublicApiBaseUrl(options.apiBaseUrl);
  resolveSupabasePublicConfig(
    options.supabaseUrl,
    options.supabaseAnonKey,
    true,
  );
}

function assertPublicApiBaseUrl(value: string | undefined): void {
  if (!value?.trim()) {
    throw new Error("VITE_API_BASE_URL is required for production web builds.");
  }

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(
      "VITE_API_BASE_URL must be an absolute HTTPS URL for production web builds.",
    );
  }

  const hostname = url.hostname.toLowerCase();
  const bareHostname = hostname.replace(/^\[|\]$/g, "");
  const isLoopback =
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "0.0.0.0" ||
    /^127(?:\.\d{1,3}){3}$/.test(hostname) ||
    bareHostname === "::1";

  if (
    url.protocol !== "https:" ||
    hostname === "" ||
    isLoopback ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    throw new Error(
      "VITE_API_BASE_URL must be an absolute HTTPS URL for production web builds.",
    );
  }
}
