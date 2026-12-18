export function resolveSupabasePublicConfig(
  supabaseUrl: string | undefined,
  supabaseAnonKey: string | undefined,
  isProduction: boolean,
): { supabaseUrl: string; supabaseAnonKey: string } {
  if (!supabaseUrl) {
    throw new Error(
      "VITE_SUPABASE_URL is required. Set it in your .env file.",
    );
  }
  if (!supabaseAnonKey) {
    throw new Error(
      "VITE_SUPABASE_ANON_KEY is required. Set it in your .env file.",
    );
  }

  if (isProduction) {
    let parsed: URL;
    try {
      parsed = new URL(supabaseUrl);
    } catch {
      throw new Error(
        "VITE_SUPABASE_URL must be an absolute HTTPS origin in production.",
      );
    }
    const hostname = parsed.hostname.toLowerCase();
    const bareHostname = hostname.replace(/^\[|\]$/g, "");
    const isLoopback =
      hostname === "localhost" ||
      hostname.endsWith(".localhost") ||
      hostname === "0.0.0.0" ||
      /^127(?:\.\d{1,3}){3}$/.test(hostname) ||
      bareHostname === "::1";
    if (
      parsed.protocol !== "https:" ||
      isLoopback ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      (parsed.pathname !== "" && parsed.pathname !== "/") ||
      parsed.search !== "" ||
      parsed.hash !== ""
    ) {
      throw new Error(
        "VITE_SUPABASE_URL must be an absolute HTTPS origin in production.",
      );
    }
  }

  return { supabaseUrl, supabaseAnonKey };
}
