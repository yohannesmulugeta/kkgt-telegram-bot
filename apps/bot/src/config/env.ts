import { z } from "zod";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
  ORDER_REQUEST_MAX_ITEMS: z.coerce.number().int().positive().max(10).default(1),
  ORDER_REQUEST_MAX_QUANTITY: z.coerce.number().int().positive().default(10000),
  ORDER_SUBMISSION_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  NOTIFICATION_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  NOTIFICATION_RETRY_DELAY_SECONDS: z.coerce.number().int().positive().default(300),
  TELEGRAM_SALES_NOTIFICATION_CHAT_IDS: z.string().optional(),
  TELEGRAM_TECHNICAL_NOTIFICATION_CHAT_IDS: z.string().optional(),
  TELEGRAM_SUPPORT_NOTIFICATION_CHAT_IDS: z.string().optional(),
  DEFAULT_NOTIFICATION_CHAT_IDS: z.string().optional(),
  ENABLE_LOCAL_CONTENT_MANAGER: z.coerce.boolean().default(false),
  LOCAL_CONTENT_MANAGER_TOKEN: z.string().optional(),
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

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
export const rootEnvPath = resolve(repoRoot, ".env");

export class ConfigurationError extends Error {
  constructor(public readonly issues: string[]) {
    super("configuration_error");
  }
}

export function loadEnv(input: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env, options: { loadRootEnv?: boolean } = {}): ServerEnv {
  const merged = options.loadRootEnv === false ? input : { ...parseEnvFile(rootEnvPath), ...input };
  const parsed = envSchema.safeParse(merged);
  if (!parsed.success) {
    throw new ConfigurationError(parsed.error.issues.map((issue) => `${String(issue.path[0] ?? "ENV")}: ${issue.message}`));
  }

  const serverKey = parsed.data.SUPABASE_SECRET_KEY ?? parsed.data.SUPABASE_SERVICE_ROLE_KEY;
  if (!serverKey) {
    throw new ConfigurationError(["SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY: missing"]);
  }

  if (parsed.data.ENABLE_LOCAL_CONTENT_MANAGER && !parsed.data.LOCAL_CONTENT_MANAGER_TOKEN) {
    throw new ConfigurationError(["LOCAL_CONTENT_MANAGER_TOKEN: missing"]);
  }

  const miniAppUrl = new URL(parsed.data.TELEGRAM_MINI_APP_URL);
  if (parsed.data.NODE_ENV === "production" && miniAppUrl.protocol !== "https:") {
    throw new ConfigurationError(["TELEGRAM_MINI_APP_URL: must be HTTPS in production"]);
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

export function safeConfigurationMessage(error: unknown) {
  if (error instanceof ConfigurationError && process.env.NODE_ENV !== "production") {
    return `configuration_error\n${error.issues.join("\n")}`;
  }
  return "configuration_error";
}

export function parseEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const result: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}
