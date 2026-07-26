import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { safeTimingEqualHex, TelegramInitDataError, verifyTelegramInitData } from "./telegram-init-data";

const botToken = "123456:test_fake_bot_token";
const now = 1_800_000_000;

describe("verifyTelegramInitData", () => {
  it("accepts valid initData", () => {
    const initData = makeInitData({ auth_date: String(now) });
    const user = verifyTelegramInitData(initData, { botToken, maxAgeSeconds: 600, nowSeconds: now });
    expect(user.id).toBe(42);
    expect(user.username).toBe("customer");
  });

  it("rejects invalid hash", () => {
    const initData = makeInitData({ auth_date: String(now) }).replace(/hash=[^&]+/, "hash=00");
    expectAuthError(initData, "invalid_hash");
  });

  it("rejects modified user data", () => {
    const initData = makeInitData({ auth_date: String(now) }).replace("customer", "attacker");
    expectAuthError(initData, "invalid_hash");
  });

  it("rejects modified auth_date", () => {
    const initData = makeInitData({ auth_date: String(now) }).replace(String(now), String(now - 1));
    expectAuthError(initData, "invalid_hash");
  });

  it("rejects expired initData", () => {
    const initData = makeInitData({ auth_date: String(now - 601) });
    expectAuthError(initData, "expired_init_data");
  });

  it("rejects missing hash", () => {
    expectAuthError(new URLSearchParams([["auth_date", String(now)], ["user", userJson()]]).toString(), "missing_hash");
  });

  it("rejects missing user", () => {
    expectAuthError(sign([["auth_date", String(now)]]), "missing_user");
  });

  it("rejects malformed user JSON", () => {
    expectAuthError(sign([["auth_date", String(now)], ["user", "{"]]), "malformed_user");
  });

  it("rejects empty initData", () => {
    expectAuthError("", "empty_init_data");
  });

  it("rejects duplicate query parameters", () => {
    const initData = `${makeInitData({ auth_date: String(now) })}&auth_date=${now}`;
    expectAuthError(initData, "duplicate_parameter");
  });

  it("handles unequal hash lengths without throwing", () => {
    expect(safeTimingEqualHex("abcd", "abcdef")).toBe(false);
  });

  it("does not expose secrets or raw initData in errors", () => {
    try {
      verifyTelegramInitData("bad=true", { botToken, maxAgeSeconds: 600, nowSeconds: now });
    } catch (error) {
      expect(String(error)).not.toContain(botToken);
      expect(String(error)).not.toContain("bad=true");
    }
  });
});

function expectAuthError(initData: string, category: string) {
  try {
    verifyTelegramInitData(initData, { botToken, maxAgeSeconds: 600, nowSeconds: now });
    throw new Error("expected failure");
  } catch (error) {
    expect(error).toBeInstanceOf(TelegramInitDataError);
    expect((error as TelegramInitDataError).category).toBe(category);
  }
}

function makeInitData(overrides: Record<string, string> = {}) {
  return sign(Object.entries({
    auth_date: String(now),
    query_id: "test-query",
    user: userJson(),
    ...overrides,
  }));
}

function sign(entries: [string, string][]) {
  const params = new URLSearchParams(entries);
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

function userJson() {
  return JSON.stringify({ id: 42, first_name: "Test", username: "customer", language_code: "en" });
}
