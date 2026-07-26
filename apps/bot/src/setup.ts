import { Bot } from "grammy";
import { configureBot } from "./bot/commands";
import { loadEnv } from "./config/env";
import { logger } from "./logger";

const env = loadEnv();
const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

await configureBot(bot, env.TELEGRAM_MINI_APP_URL);
logger.info("bot_configuration_applied");
