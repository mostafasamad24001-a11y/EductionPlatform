import type { SupabaseClient } from "@supabase/supabase-js";

/** Load the hosted-auth SDK only in flows that need it. */
export async function loadSupabaseClient(): Promise<SupabaseClient> {
  const { supabase } = await import("./supabase");
  return supabase;
}
