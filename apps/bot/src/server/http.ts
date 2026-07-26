import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { webhookCallback, type Bot } from "grammy";
import { telegramSessionRequestSchema } from "@kkgt/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ServerEnv } from "../config/env";
import type { Logger } from "../logger";
import { verifyTelegramInitData, TelegramInitDataError } from "../security/telegram-init-data";
import { readBearerToken, signCustomerSession, verifyCustomerSession } from "../security/session";
import { getCustomerById, syncTelegramCustomer } from "../services/customers";
import { createPublicDocumentDownload } from "../services/product-documents";
import { createMemoryRateLimiter, type RateLimiter } from "./rate-limit";

const maxBodyBytes = 10 * 1024;

export function createHttpServer(env: ServerEnv, bot: Bot, supabase: SupabaseClient, log: Logger, limiter: RateLimiter = createMemoryRateLimiter(30, 60_000)) {
  const webhook = webhookCallback(bot, "http");

  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
      if (request.method === "OPTIONS") return options(request, response, env);
      if (url.pathname === "/health" && request.method === "GET") return json(response, 200, { ok: true });

      if (url.pathname === "/telegram/webhook") {
        if (request.method !== "POST") return json(response, 405, { error: "method_not_allowed" });
        if (request.headers["x-telegram-bot-api-secret-token"] !== env.TELEGRAM_WEBHOOK_SECRET) {
          return json(response, 403, { error: "forbidden" });
        }
        return webhook(request, response);
      }

      if (url.pathname === "/api/telegram/session") {
        if (!cors(request, response, env)) return;
        if (request.method !== "POST") return json(response, 405, { error: "method_not_allowed" });
        if (!String(request.headers["content-type"] ?? "").startsWith("application/json")) {
          return json(response, 415, { error: "unsupported_media_type" });
        }
        const ip = request.socket.remoteAddress ?? "unknown";
        if (!limiter.take(ip)) return json(response, 429, { error: "rate_limited" });

        const body = telegramSessionRequestSchema.parse(JSON.parse(await readBody(request)));
        const user = verifyTelegramInitData(body.initData, {
          botToken: env.TELEGRAM_BOT_TOKEN,
          maxAgeSeconds: env.TELEGRAM_INIT_DATA_MAX_AGE_SECONDS,
        });
        const customer = await syncTelegramCustomer(supabase, user);
        const session = await signCustomerSession(customer, {
          secret: env.APP_SESSION_SECRET,
          ttlSeconds: env.APP_SESSION_TTL_SECONDS,
        });
        return json(response, 200, { ...session, customer }, env, request);
      }

      if (url.pathname === "/api/session/me") {
        if (!cors(request, response, env)) return;
        if (request.method !== "GET") return json(response, 405, { error: "method_not_allowed" });
        const token = readBearerToken(request.headers.authorization);
        const session = await verifyCustomerSession(token, {
          secret: env.APP_SESSION_SECRET,
          ttlSeconds: env.APP_SESSION_TTL_SECONDS,
        });
        const customer = await getCustomerById(supabase, session.customerId);
        return json(response, 200, { customer }, env, request);
      }

      const documentMatch = /^\/api\/public\/product-documents\/([0-9a-fA-F-]{36})\/download$/.exec(url.pathname);
      if (documentMatch) {
        if (!cors(request, response, env)) return;
        if (request.method !== "GET") return json(response, 405, { error: "method_not_allowed" });
        const ip = request.socket.remoteAddress ?? "unknown";
        if (!limiter.take(`doc:${ip}`)) return json(response, 429, { error: "rate_limited" });
        const result = await createPublicDocumentDownload(supabase, documentMatch[1], env.PRODUCT_DOCUMENT_SIGNED_URL_TTL_SECONDS);
        return json(response, 200, result, env, request);
      }

      return json(response, 404, { error: "not_found" });
    } catch (error) {
      if (error instanceof TelegramInitDataError) {
        log.warn("telegram_auth_failed", { category: error.category });
        return json(response, 401, { error: "unauthorized" }, env, request);
      }
      const message = error instanceof Error ? error.message : "internal_error";
      log.error("http_handler_error", { category: message });
      const status = statusForError(message);
      return json(response, status, { error: errorCodeForStatus(status) }, env, request);
    }
  });
}

function cors(request: IncomingMessage, response: ServerResponse, env: ServerEnv): boolean {
  const origin = request.headers.origin;
  if (!origin || !env.ALLOWED_ORIGINS.includes(origin)) {
    json(response, 403, { error: "forbidden" });
    return false;
  }
  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Headers", "content-type, authorization");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  return true;
}

function options(request: IncomingMessage, response: ServerResponse, env: ServerEnv) {
  if (!cors(request, response, env)) return;
  response.writeHead(204);
  response.end();
}

function json(response: ServerResponse, status: number, value: unknown, env?: ServerEnv, request?: IncomingMessage) {
  if (env && request?.headers.origin && env.ALLOWED_ORIGINS.includes(request.headers.origin)) {
    response.setHeader("Access-Control-Allow-Origin", request.headers.origin);
    response.setHeader("Vary", "Origin");
  }
  response.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

async function readBody(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maxBodyBytes) {
      throw new Error("payload_too_large");
    }
  }
  return body;
}

function statusForError(message: string) {
  if (message === "payload_too_large") return 413;
  if (message === "not_found") return 404;
  if (message.includes("authorization") || message.includes("session")) return 401;
  return 400;
}

function errorCodeForStatus(status: number) {
  if (status === 413) return "payload_too_large";
  if (status === 404) return "not_found";
  if (status === 401) return "unauthorized";
  return "bad_request";
}
