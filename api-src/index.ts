import { createBot } from "../apps/bot/src/bot/commands";
import { loadEnv } from "../apps/bot/src/config/env";
import { logger } from "../apps/bot/src/logger";
import { createHttpHandler } from "../apps/bot/src/server/http";
import { createServerSupabase } from "../apps/bot/src/services/supabase";

const env = loadEnv(process.env, { loadRootEnv: false });
const supabase = createServerSupabase(env);
const bot = createBot(env, supabase, logger);
const handler = createHttpHandler(env, bot, supabase, logger);

export default function vercelHandler(request: any, response: any) {
  const url = new URL(request.url ?? "/", "http://localhost");
  const path = url.searchParams.get("path");
  if (path) {
    url.searchParams.delete("path");
    request.url = `/api/${path}${url.search}`;
  }
  return handler(request, response);
}
