import { jwtVerify, SignJWT } from "jose";
import type { SafeCustomer } from "@kkgt/shared";

const issuer = "kkgt-telegram-bot";
const audience = "kkgt-mini-app";

export type SessionConfig = {
  secret: string;
  ttlSeconds: number;
};

export type CustomerSession = {
  customerId: string;
  telegramUserId: string;
};

export async function signCustomerSession(customer: SafeCustomer, config: SessionConfig): Promise<{ token: string; expiresAt: string }> {
  const secret = new TextEncoder().encode(config.secret);
  const now = Math.floor(Date.now() / 1000);
  const expires = now + config.ttlSeconds;
  const token = await new SignJWT({
    telegram_user_id: customer.telegramUserId,
    customer_id: customer.id,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(customer.id)
    .setIssuedAt(now)
    .setJti(crypto.randomUUID())
    .setExpirationTime(expires)
    .sign(secret);

  return { token, expiresAt: new Date(expires * 1000).toISOString() };
}

export async function verifyCustomerSession(token: string, config: SessionConfig): Promise<CustomerSession> {
  const secret = new TextEncoder().encode(config.secret);
  const { payload } = await jwtVerify(token, secret, { issuer, audience });
  if (typeof payload.sub !== "string" || typeof payload.telegram_user_id !== "string") {
    throw new Error("invalid_session");
  }
  return {
    customerId: payload.sub,
    telegramUserId: payload.telegram_user_id,
  };
}

export function readBearerToken(header: string | undefined): string {
  if (!header) throw new Error("missing_authorization");
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(header);
  if (!match) throw new Error("invalid_authorization");
  return match[1];
}

