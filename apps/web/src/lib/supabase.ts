import { createClient } from "@supabase/supabase-js";

const configuredSupabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseUrl = configuredSupabaseUrl && ["localhost", "127.0.0.1"].includes(new URL(configuredSupabaseUrl).hostname)
  ? window.location.origin
  : configuredSupabaseUrl;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const publicSupabase = supabaseUrl && publishableKey
  ? createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : undefined;
