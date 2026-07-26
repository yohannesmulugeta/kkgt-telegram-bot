import { loadEnv } from "./config/env";
import { createBot } from "./bot/commands";
import { logger } from "./logger";
import { createServerSupabase } from "./services/supabase";
import { createHttpServer } from "./server/http";

const env = loadEnv();
const supabase = createServerSupabase(env);
const bot = createBot(env, supabase, logger);
const server = createHttpServer(env, bot, supabase, logger);

server.listen(env.PORT, () => {
  logger.info("http_server_listening", { port: env.PORT });
});

