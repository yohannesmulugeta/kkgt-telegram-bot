import { Bot } from "grammy";
import { configureBot } from "./bot/commands";
import { loadEnv, safeConfigurationMessage } from "./config/env";
import { logger } from "./logger";

let env;
try {
  env = loadEnv();
} catch (error) {
  logger.error(safeConfigurationMessage(error));
  process.exit(1);
}

if (new URL(env.TELEGRAM_MINI_APP_URL).protocol !== "https:") {
  logger.error("TELEGRAM_MINI_APP_URL: HTTPS is required for Telegram setup");
  process.exit(1);
}

const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

await configureBot(bot, env.TELEGRAM_MINI_APP_URL);
await bot.api.setWebhook(new URL("/api/telegram/webhook", env.TELEGRAM_MINI_APP_URL).toString(), {
  secret_token: env.TELEGRAM_WEBHOOK_SECRET,
});
const me = await bot.api.getMe();
logger.info("bot_configuration_applied", { username: me.username });
