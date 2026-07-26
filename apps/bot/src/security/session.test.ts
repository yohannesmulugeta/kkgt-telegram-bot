import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { readBearerToken, signCustomerSession, verifyCustomerSession } from "./session";

const config = {
  secret: "test_session_secret_32_bytes_minimum",
  ttlSeconds: 900,
};

const customer = {
  id: "00000000-0000-4000-8000-000000000001",
  telegramUserId: "42",
  displayName: "Test Customer",
  preferredLanguage: "en" as const,
};

describe("customer sessions", () => {
  it("accepts a valid token", async () => {
    const { token } = await signCustomerSession(customer, config);
    await expect(verifyCustomerSession(token, config)).resolves.toMatchObject({ customerId: customer.id, telegramUserId: "42" });
  });

  it("rejects expired token", async () => {
    const token = await makeToken({ issuer: "kkgt-telegram-bot", audience: "kkgt-mini-app", expiresAt: Math.floor(Date.now() / 1000) - 1 });
    await expect(verifyCustomerSession(token, config)).rejects.toThrow();
  });

  it("rejects wrong audience", async () => {
    const token = await makeToken({ issuer: "kkgt-telegram-bot", audience: "wrong", expiresAt: "5m" });
    await expect(verifyCustomerSession(token, config)).rejects.toThrow();
  });

  it("rejects wrong issuer", async () => {
    const token = await makeToken({ issuer: "wrong", audience: "kkgt-mini-app", expiresAt: "5m" });
    await expect(verifyCustomerSession(token, config)).rejects.toThrow();
  });

  it("rejects tampered token", async () => {
    const { token } = await signCustomerSession(customer, config);
    await expect(verifyCustomerSession(`${token.slice(0, -1)}x`, config)).rejects.toThrow();
  });

  it("rejects missing authorization header", () => {
    expect(() => readBearerToken(undefined)).toThrow("missing_authorization");
  });

  it("rejects invalid bearer format", () => {
    expect(() => readBearerToken("Token abc")).toThrow("invalid_authorization");
  });
});

async function makeToken(options: { issuer: string; audience: string; expiresAt: string | number }) {
  return new SignJWT({ telegram_user_id: "42", customer_id: customer.id })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(customer.id)
    .setIssuer(options.issuer)
    .setAudience(options.audience)
    .setExpirationTime(options.expiresAt)
    .sign(new TextEncoder().encode(config.secret));
}

