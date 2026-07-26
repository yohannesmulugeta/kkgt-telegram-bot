import { z } from "zod";

const nodeEnvSchema = z.enum(["development", "test", "production"]).default("development");

const urlSchema = z.string().url();

const envSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  PORT: z.coerce.number().int().positive().default(3000),
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(16),
  TELEGRAM_MINI_APP_URL: urlSchema,
  TELEGRAM_INIT_DATA_MAX_AGE_SECONDS: z.coerce.number().int().positive().max(86400).default(600),
  APP_SESSION_SECRET: z.string().min(32),
  APP_SESSION_TTL_SECONDS: z.coerce.number().int().positive().max(3600).default(900),
  PRODUCT_DOCUMENT_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().max(900).default(300),
  SUPABASE_URL: urlSchema,
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  WEB_APP_ORIGIN: urlSchema,
  ALLOWED_DEV_ORIGINS: z.string().optional(),
});

export type ServerEnv = z.infer<typeof envSchema> & {
  SUPABASE_SERVER_KEY: string;
  ALLOWED_ORIGINS: string[];
};

export function loadEnv(input: NodeJS.ProcessEnv = process.env): ServerEnv {
  const parsed = envSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error("configuration_error");
  }

  const serverKey = parsed.data.SUPABASE_SECRET_KEY ?? parsed.data.SUPABASE_SERVICE_ROLE_KEY;
  if (!serverKey) {
    throw new Error("configuration_error");
  }

  const miniAppUrl = new URL(parsed.data.TELEGRAM_MINI_APP_URL);
  if (parsed.data.NODE_ENV === "production" && miniAppUrl.protocol !== "https:") {
    throw new Error("configuration_error");
  }

  const origins = new Set([parsed.data.WEB_APP_ORIGIN]);
  for (const origin of parsed.data.ALLOWED_DEV_ORIGINS?.split(",") ?? []) {
    const trimmed = origin.trim();
    if (trimmed) origins.add(trimmed);
  }

  return {
    ...parsed.data,
    SUPABASE_SERVER_KEY: serverKey,
    ALLOWED_ORIGINS: [...origins],
  };
}
