import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadEnv, parseEnvFile, safeConfigurationMessage } from "./env";

const validEnv = {
  NODE_ENV: "production",
  PORT: "3000",
  TELEGRAM_BOT_TOKEN: "test_fake_bot_token",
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
    expect(loadEnv(validEnv, { loadRootEnv: false }).ALLOWED_ORIGINS).toContain("https://example.com");
  });

  it("rejects missing token", () => {
    const { TELEGRAM_BOT_TOKEN, ...env } = validEnv;
    expect(() => loadEnv(env, { loadRootEnv: false })).toThrow("configuration_error");
  });

  it("rejects unsafe production Mini App URL", () => {
    expect(() => loadEnv({ ...validEnv, TELEGRAM_MINI_APP_URL: "http://example.com" }, { loadRootEnv: false })).toThrow("configuration_error");
  });

  it("parses root env files without exposing values", () => {
    const dir = mkdtempSync(join(tmpdir(), "kkgt-env-"));
    const path = join(dir, ".env");
    writeFileSync(path, "TELEGRAM_BOT_TOKEN=test-token\nAPP_SESSION_SECRET=\"hidden\"\n");
    expect(parseEnvFile(path).TELEGRAM_BOT_TOKEN).toBe("test-token");
    rmSync(dir, { recursive: true, force: true });
  });

  it("returns safe development diagnostics", () => {
    const { TELEGRAM_BOT_TOKEN, ...env } = validEnv;
    try {
      loadEnv(env, { loadRootEnv: false });
    } catch (error) {
      expect(safeConfigurationMessage(error)).toContain("TELEGRAM_BOT_TOKEN");
      expect(safeConfigurationMessage(error)).not.toContain(validEnv.APP_SESSION_SECRET);
    }
  });
});
