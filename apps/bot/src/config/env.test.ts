import { describe, expect, it } from "vitest";
import { loadEnv } from "./env";

const validEnv = {
  NODE_ENV: "production",
  PORT: "3000",
  TELEGRAM_BOT_TOKEN: "123456:test_fake_bot_token",
  TELEGRAM_WEBHOOK_SECRET: "fake_webhook_secret_32_chars",
  TELEGRAM_MINI_APP_URL: "https://example.com",
  TELEGRAM_INIT_DATA_MAX_AGE_SECONDS: "600",
  APP_SESSION_SECRET: "test_session_secret_32_bytes_minimum",
  APP_SESSION_TTL_SECONDS: "900",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: "fake-secret",
  WEB_APP_ORIGIN: "https://example.com",
};

describe("loadEnv", () => {
  it("accepts valid env", () => {
    expect(loadEnv(validEnv).ALLOWED_ORIGINS).toContain("https://example.com");
  });

  it("rejects missing token", () => {
    const { TELEGRAM_BOT_TOKEN, ...env } = validEnv;
    expect(() => loadEnv(env)).toThrow("configuration_error");
  });

  it("rejects unsafe production Mini App URL", () => {
    expect(() => loadEnv({ ...validEnv, TELEGRAM_MINI_APP_URL: "http://example.com" })).toThrow("configuration_error");
  });
});

