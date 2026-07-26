import { createHmac, timingSafeEqual } from "node:crypto";
import { languageSchema, normalizeLanguage, type LanguageCode } from "@kkgt/shared";

export type VerifiedTelegramUser = {
  id: number;
  firstName?: string;
  lastName?: string;
  username?: string;
  languageCode: LanguageCode;
};

export type VerifyInitDataOptions = {
  botToken: string;
  maxAgeSeconds: number;
  nowSeconds?: number;
};

export class TelegramInitDataError extends Error {
  constructor(public readonly category: string) {
    super("telegram_auth_failed");
  }
}

export function safeTimingEqualHex(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "hex");
  const rightBuffer = Buffer.from(right, "hex");
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function verifyTelegramInitData(initData: string, options: VerifyInitDataOptions): VerifiedTelegramUser {
  if (!initData) throw new TelegramInitDataError("empty_init_data");

  const params = new URLSearchParams(initData);
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (seen.has(key)) throw new TelegramInitDataError("duplicate_parameter");
    seen.add(key);
  }

  const submittedHash = params.get("hash");
  if (!submittedHash) throw new TelegramInitDataError("missing_hash");
  params.delete("hash");
  params.delete("signature");

  const authDateRaw = params.get("auth_date");
  const authDate = authDateRaw ? Number(authDateRaw) : NaN;
  if (!Number.isInteger(authDate) || authDate <= 0) throw new TelegramInitDataError("invalid_auth_date");

  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (authDate > now + 60) throw new TelegramInitDataError("future_auth_date");
  if (now - authDate > options.maxAgeSeconds) throw new TelegramInitDataError("expired_init_data");

  const userRaw = params.get("user");
  if (!userRaw) throw new TelegramInitDataError("missing_user");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = createHmac("sha256", "WebAppData").update(options.botToken).digest();
  const calculatedHash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  if (!safeTimingEqualHex(calculatedHash, submittedHash)) {
    throw new TelegramInitDataError("invalid_hash");
  }

  let user: unknown;
  try {
    user = JSON.parse(userRaw);
  } catch {
    throw new TelegramInitDataError("malformed_user");
  }

  if (!isTelegramUser(user)) throw new TelegramInitDataError("invalid_user");

  return {
    id: user.id,
    firstName: clean(user.first_name),
    lastName: clean(user.last_name),
    username: clean(user.username),
    languageCode: languageSchema.catch(normalizeLanguage(user.language_code)).parse(user.language_code),
  };
}

function clean(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isTelegramUser(value: unknown): value is {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
} {
  if (!value || typeof value !== "object") return false;
  const user = value as Record<string, unknown>;
  return Number.isSafeInteger(user.id) && Number(user.id) > 0;
}

