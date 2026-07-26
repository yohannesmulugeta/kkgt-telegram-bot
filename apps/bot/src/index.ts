import { loadEnv } from "./config/env";
import { createBot } from "./bot/commands";
import { logger } from "./logger";
import { createServerSupabase } from "./services/supabase";

const env = loadEnv();
const supabase = createServerSupabase(env);
const bot = createBot(env, supabase, logger);

logger.info("bot_polling_starting");
await bot.start();

