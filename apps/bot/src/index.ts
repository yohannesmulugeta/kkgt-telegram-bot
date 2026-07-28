import { loadEnv, safeConfigurationMessage } from "./config/env";
import { createBot } from "./bot/commands";
import { logger } from "./logger";
import { createServerSupabase } from "./services/supabase";

let env;
try {
  env = loadEnv();
} catch (error) {
  logger.error(safeConfigurationMessage(error));
  process.exit(1);
}
const supabase = createServerSupabase(env);
const bot = createBot(env, supabase, logger);

logger.info("bot_polling_starting");
await bot.start();
