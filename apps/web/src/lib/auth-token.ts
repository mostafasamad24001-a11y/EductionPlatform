import { isLocalAuthMode } from "./auth-mode";
import { readLocalToken } from "./local-auth";
import { loadSupabaseClient } from "./supabase-loader";

/**
 * Read the current bearer token at request time without loading the hosted
 * authentication SDK into local-auth builds.
 */
export async function getAccessToken(): Promise<string | null> {
  if (isLocalAuthMode) {
    return readLocalToken();
  }
  const supabase = await loadSupabaseClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
