import { createClient } from "@supabase/supabase-js";
import type { ServerEnv } from "../config/env";

export function createServerSupabase(env: Pick<ServerEnv, "SUPABASE_URL" | "SUPABASE_SERVER_KEY">) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVER_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

