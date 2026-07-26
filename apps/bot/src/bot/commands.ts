import { Bot, InlineKeyboard } from "grammy";
import { languageLabels, miniAppRoutes, t, type LanguageCode, type MiniAppRoute } from "@kkgt/shared";
import { miniAppUrl } from "./mini-app";
import type { ServerEnv } from "../config/env";
import type { Logger } from "../logger";
import { getContactText } from "../services/contacts";
import { updateTelegramCustomerLanguage } from "../services/customers";
import type { SupabaseClient } from "@supabase/supabase-js";

export function createBot(env: ServerEnv, supabase: SupabaseClient, log: Logger): Bot {
  const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

  bot.catch((error) => {
    log.error("bot_handler_error", { updateId: error.ctx.update.update_id });
  });

  bot.command("start", async (ctx) => {
    await ctx.reply(startText(), { reply_markup: mainKeyboard(env.TELEGRAM_MINI_APP_URL) });
  });

  routeCommand(bot, "products", "/products", env);
  routeCommand(bot, "finder", "/finder", env);
  routeCommand(bot, "requests", "/requests", env);

  bot.command("contact", async (ctx) => {
    await ctx.reply(await getContactText(supabase), { reply_markup: routeKeyboard(env.TELEGRAM_MINI_APP_URL, "/contact", t("en", "contactUs")) });
  });

  bot.command("language", async (ctx) => {
    await ctx.reply(t("en", "selectLanguage"), { reply_markup: languageKeyboard() });
  });

  bot.command("help", async (ctx) => {
    await ctx.reply(t("en", "help"), { reply_markup: mainKeyboard(env.TELEGRAM_MINI_APP_URL) });
  });

  bot.callbackQuery(/^lang:(en|am|om)$/, async (ctx) => {
    const language = ctx.match[1] as LanguageCode | undefined;
    if (!language) return;
    if (ctx.from?.id) {
      await updateTelegramCustomerLanguage(supabase, ctx.from.id, language);
    }
    await ctx.answerCallbackQuery(languageLabels[language]);
    await ctx.editMessageText(`${t(language, "selectLanguage")}: ${languageLabels[language]}`);
  });

  return bot;
}

export async function configureBot(bot: Bot, miniAppBaseUrl: string) {
  await bot.api.setMyCommands([
    { command: "start", description: "Open KKGT Mini App" },
    { command: "products", description: "Browse products" },
    { command: "finder", description: "Find the right product" },
    { command: "requests", description: "My requests" },
    { command: "contact", description: "Contact KKGT" },
    { command: "language", description: "Choose language" },
    { command: "help", description: "Help" },
  ]);
  await bot.api.setChatMenuButton({
    menu_button: {
      type: "web_app",
      text: "Open KKGT",
      web_app: { url: miniAppUrl(miniAppBaseUrl) },
    },
  });
  await bot.api.setMyDescription("KKGT Import Export agrochemical catalogue and request system.");
  await bot.api.setMyShortDescription("KKGT catalogue and requests");
}

function routeCommand(bot: Bot, command: string, route: MiniAppRoute, env: ServerEnv) {
  bot.command(command, async (ctx) => {
    const label = routeLabel(route);
    await ctx.reply(label, { reply_markup: routeKeyboard(env.TELEGRAM_MINI_APP_URL, route, label) });
  });
}

function mainKeyboard(baseUrl: string) {
  return new InlineKeyboard()
    .webApp(t("en", "openCatalogue"), miniAppUrl(baseUrl)).row()
    .webApp(t("en", "browseProducts"), miniAppUrl(baseUrl, "/products")).row()
    .webApp(t("en", "findRightProduct"), miniAppUrl(baseUrl, "/finder")).row()
    .webApp(t("en", "myRequests"), miniAppUrl(baseUrl, "/requests")).row()
    .webApp(t("en", "contactUs"), miniAppUrl(baseUrl, "/contact")).row()
    .text(t("en", "selectLanguage"), "lang:en");
}

function routeKeyboard(baseUrl: string, route: MiniAppRoute, label: string) {
  return new InlineKeyboard().webApp(label, miniAppUrl(baseUrl, route));
}

function languageKeyboard() {
  return new InlineKeyboard()
    .text("English", "lang:en").row()
    .text("Amharic", "lang:am").row()
    .text("Afaan Oromoo", "lang:om");
}

function startText() {
  return `KKGT Import Export\n\n${t("en", "welcome")}\n${t("en", "help")}`;
}

function routeLabel(route: MiniAppRoute) {
  if (!miniAppRoutes.includes(route)) return t("en", "openCatalogue");
  return {
    "/": t("en", "openCatalogue"),
    "/products": t("en", "browseProducts"),
    "/finder": t("en", "findRightProduct"),
    "/requests": t("en", "myRequests"),
    "/contact": t("en", "contactUs"),
    "/phase-4": t("en", "phase4Coming"),
  }[route];
}
