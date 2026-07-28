import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { webhookCallback, type Bot } from "grammy";
import { customerQuestionSubmissionSchema, orderRequestSubmissionSchema, paginationSchema, requestNumberSchema, telegramSessionRequestSchema } from "@kkgt/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ServerEnv } from "../config/env";
import type { Logger } from "../logger";
import { verifyTelegramInitData, TelegramInitDataError } from "../security/telegram-init-data";
import { readBearerToken, signCustomerSession, verifyCustomerSession } from "../security/session";
import { getCustomerById, syncTelegramCustomer } from "../services/customers";
import { createOrderRequest, createQuestion, getOrderRequest, listOrderRequests, listQuestions, notificationChatIds, queueTelegramNotifications } from "../services/customer-requests";
import { createCategory, categoryInputSchema, createPackSize, createProduct, createTechnicalReview, deleteImage, documentUploadSchema, exportContent, imageUploadSchema, importContent, listContent, packSizeInputSchema, productInputSchema, publishProduct, readiness, technicalReviewInputSchema, translationInputSchema, unpublishProduct, updateCategory, updateImage, updateProduct, uploadProductDocument, uploadProductImage, upsertProductTranslation } from "../services/local-content";
import { createPublicDocumentDownload, createPublicImageDownload } from "../services/product-documents";
import { createMemoryRateLimiter, type RateLimiter } from "./rate-limit";

const maxBodyBytes = 10 * 1024;

export function createHttpServer(env: ServerEnv, bot: Bot, supabase: SupabaseClient, log: Logger, limiter: RateLimiter = createMemoryRateLimiter(30, 60_000)) {
  return createServer(createHttpHandler(env, bot, supabase, log, limiter));
}

export function createHttpHandler(env: ServerEnv, bot: Bot, supabase: SupabaseClient, log: Logger, limiter: RateLimiter = createMemoryRateLimiter(30, 60_000)) {
  const webhook = webhookCallback(bot, "http");

  return async (request: IncomingMessage, response: ServerResponse) => {
    try {
      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
      if (request.method === "OPTIONS") return options(request, response, env);
      if (url.pathname === "/health" && request.method === "GET") return json(response, 200, { ok: true });

      if (url.pathname === "/telegram/webhook" || url.pathname === "/api/telegram/webhook") {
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

      if (url.pathname === "/api/customer/order-requests") {
        if (!cors(request, response, env)) return;
        const session = await readCustomerSession(request, env);
        const ip = request.socket.remoteAddress ?? "unknown";
        if (!limiter.take(`order:${session.customerId}:${ip}`)) return json(response, 429, { error: "rate_limited" }, env, request);

        if (request.method === "POST") {
          requireJson(request);
          const body = orderRequestSubmissionSchema.parse(JSON.parse(await readBody(request)));
          const result = await createOrderRequest(supabase, session.customerId, body);
          await queueStaffNotification(supabase, log, notificationChatIds(env.TELEGRAM_SALES_NOTIFICATION_CHAT_IDS, env.DEFAULT_NOTIFICATION_CHAT_IDS), "New customer request", `${result.requestNumber}: ${result.requestType} - ${result.items[0]?.productName ?? "product"}`);
          return json(response, 201, result, env, request);
        }
        if (request.method === "GET") {
          const page = paginationSchema.parse(Object.fromEntries(url.searchParams));
          const result = await listOrderRequests(supabase, session.customerId, page.limit, page.offset);
          return json(response, 200, { requests: result }, env, request);
        }
        return json(response, 405, { error: "method_not_allowed" }, env, request);
      }

      const orderMatch = /^\/api\/customer\/order-requests\/(AGR-\d{4}-\d{5})$/.exec(url.pathname);
      if (orderMatch) {
        if (!cors(request, response, env)) return;
        if (request.method !== "GET") return json(response, 405, { error: "method_not_allowed" }, env, request);
        const session = await readCustomerSession(request, env);
        const result = await getOrderRequest(supabase, session.customerId, requestNumberSchema.parse(orderMatch[1]));
        return json(response, 200, result, env, request);
      }

      if (url.pathname === "/api/customer/questions") {
        if (!cors(request, response, env)) return;
        const session = await readCustomerSession(request, env);
        const ip = request.socket.remoteAddress ?? "unknown";
        if (!limiter.take(`question:${session.customerId}:${ip}`)) return json(response, 429, { error: "rate_limited" }, env, request);

        if (request.method === "POST") {
          requireJson(request);
          const body = customerQuestionSubmissionSchema.parse(JSON.parse(await readBody(request)));
          const result = await createQuestion(supabase, session.customerId, body);
          await queueStaffNotification(supabase, log, questionNotificationRecipients(env, body.enquiryType), "New customer enquiry", `${result.questionNumber}: ${result.enquiryType}`);
          return json(response, 201, result, env, request);
        }
        if (request.method === "GET") {
          const page = paginationSchema.parse(Object.fromEntries(url.searchParams));
          const result = await listQuestions(supabase, session.customerId, page.limit, page.offset);
          return json(response, 200, { questions: result }, env, request);
        }
        return json(response, 405, { error: "method_not_allowed" }, env, request);
      }

      if (url.pathname.startsWith("/api/dev/content")) {
        if (!cors(request, response, env)) return;
        if (!isLocalContentAllowed(env) || !hasLocalContentToken(request, env)) return json(response, 403, { error: "forbidden" }, env, request);
        const result = await handleLocalContent(request, url, supabase);
        return json(response, result.status, result.body, env, request);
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

      const imageMatch = /^\/api\/public\/product-images\/([0-9a-fA-F-]{36})\/download$/.exec(url.pathname);
      if (imageMatch) {
        if (!cors(request, response, env)) return;
        if (request.method !== "GET") return json(response, 405, { error: "method_not_allowed" });
        const ip = request.socket.remoteAddress ?? "unknown";
        if (!limiter.take(`image:${ip}`)) return json(response, 429, { error: "rate_limited" });
        const result = await createPublicImageDownload(supabase, imageMatch[1], env.PRODUCT_DOCUMENT_SIGNED_URL_TTL_SECONDS);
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
  };
}

function cors(request: IncomingMessage, response: ServerResponse, env: ServerEnv): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  if (!env.ALLOWED_ORIGINS.includes(origin)) {
    json(response, 403, { error: "forbidden" });
    return false;
  }
  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Headers", "content-type, authorization, x-local-content-token");
  response.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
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

async function readBody(request: IncomingMessage, limitBytes = maxBodyBytes): Promise<string> {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > limitBytes) {
      throw new Error("payload_too_large");
    }
  }
  return body;
}

async function readCustomerSession(request: IncomingMessage, env: ServerEnv) {
  const token = readBearerToken(request.headers.authorization);
  return verifyCustomerSession(token, {
    secret: env.APP_SESSION_SECRET,
    ttlSeconds: env.APP_SESSION_TTL_SECONDS,
  });
}

function requireJson(request: IncomingMessage) {
  if (!String(request.headers["content-type"] ?? "").startsWith("application/json")) {
    throw new Error("unsupported_media_type");
  }
}

function isLocalContentAllowed(env: ServerEnv) {
  return env.NODE_ENV === "development" && env.ENABLE_LOCAL_CONTENT_MANAGER;
}

function hasLocalContentToken(request: IncomingMessage, env: ServerEnv) {
  const expected = env.LOCAL_CONTENT_MANAGER_TOKEN;
  const provided = String(request.headers["x-local-content-token"] ?? "");
  if (!expected || !provided) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function handleLocalContent(request: IncomingMessage, url: URL, supabase: SupabaseClient): Promise<{ status: number; body: unknown }> {
  if (url.pathname === "/api/dev/content/status" && request.method === "GET") return { status: 200, body: { ok: true } };
  if (url.pathname === "/api/dev/content/export" && request.method === "GET") return { status: 200, body: await exportContent(supabase) };
  if (url.pathname === "/api/dev/content/import" && request.method === "POST") return { status: 200, body: await importContent(supabase, await readJson(request, 10 * 1024 * 1024)) };
  if (url.pathname === "/api/dev/content/categories" && request.method === "GET") return { status: 200, body: await listContent(supabase) };
  if (url.pathname === "/api/dev/content/categories" && request.method === "POST") return { status: 201, body: await createCategory(supabase, categoryInputSchema.parse(await readJson(request))) };
  const categoryMatch = /^\/api\/dev\/content\/categories\/([0-9a-fA-F-]{36})$/.exec(url.pathname);
  if (categoryMatch && request.method === "PATCH") return { status: 200, body: await updateCategory(supabase, categoryMatch[1], categoryInputSchema.partial().parse(await readJson(request))) };

  if (url.pathname === "/api/dev/content/products" && request.method === "GET") return { status: 200, body: await listContent(supabase) };
  if (url.pathname === "/api/dev/content/products" && request.method === "POST") return { status: 201, body: await createProduct(supabase, productInputSchema.parse(await readJson(request))) };
  const productMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})$/.exec(url.pathname);
  if (productMatch && request.method === "PATCH") return { status: 200, body: await updateProduct(supabase, productMatch[1], productInputSchema.partial().parse(await readJson(request))) };
  const translationMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})\/translations$/.exec(url.pathname);
  if (translationMatch && request.method === "POST") return { status: 201, body: await upsertProductTranslation(supabase, translationMatch[1], translationInputSchema.parse(await readJson(request))) };
  const packMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})\/pack-sizes$/.exec(url.pathname);
  if (packMatch && request.method === "POST") return { status: 201, body: await createPackSize(supabase, packMatch[1], packSizeInputSchema.parse(await readJson(request))) };
  const imageUploadMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})\/images$/.exec(url.pathname);
  if (imageUploadMatch && request.method === "POST") return { status: 201, body: await uploadProductImage(supabase, imageUploadMatch[1], imageUploadSchema.parse(await readJson(request, 8 * 1024 * 1024))) };
  const imageMatch = /^\/api\/dev\/content\/images\/([0-9a-fA-F-]{36})$/.exec(url.pathname);
  if (imageMatch && request.method === "PATCH") return { status: 200, body: await updateImage(supabase, imageMatch[1], await readJson(request)) };
  if (imageMatch && request.method === "DELETE") return { status: 200, body: await deleteImage(supabase, imageMatch[1]) };
  const documentUploadMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})\/documents$/.exec(url.pathname);
  if (documentUploadMatch && request.method === "POST") return { status: 201, body: await uploadProductDocument(supabase, documentUploadMatch[1], documentUploadSchema.parse(await readJson(request, 30 * 1024 * 1024))) };
  const reviewMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})\/technical-review$/.exec(url.pathname);
  if (reviewMatch && request.method === "POST") return { status: 201, body: await createTechnicalReview(supabase, reviewMatch[1], technicalReviewInputSchema.parse(await readJson(request))) };
  const readinessMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})\/readiness$/.exec(url.pathname);
  if (readinessMatch && request.method === "GET") return { status: 200, body: await readiness(supabase, readinessMatch[1]) };
  const publishMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})\/publish$/.exec(url.pathname);
  if (publishMatch && request.method === "POST") return { status: 200, body: await publishProduct(supabase, publishMatch[1]) };
  const unpublishMatch = /^\/api\/dev\/content\/products\/([0-9a-fA-F-]{36})\/unpublish$/.exec(url.pathname);
  if (unpublishMatch && request.method === "POST") return { status: 200, body: await unpublishProduct(supabase, unpublishMatch[1]) };
  return { status: 404, body: { error: "not_found" } };
}

async function readJson(request: IncomingMessage, limitBytes = maxBodyBytes) {
  requireJson(request);
  return JSON.parse(await readBody(request, limitBytes));
}

async function queueStaffNotification(supabase: SupabaseClient, log: Logger, chatIds: string[], subject: string, body: string) {
  try {
    await queueTelegramNotifications(supabase, chatIds, subject, body);
  } catch {
    log.warn("notification_outbox_delayed", { category: subject });
  }
}

function questionNotificationRecipients(env: ServerEnv, enquiryType: string) {
  if (enquiryType === "quantity_help") {
    return notificationChatIds(env.TELEGRAM_TECHNICAL_NOTIFICATION_CHAT_IDS, env.DEFAULT_NOTIFICATION_CHAT_IDS);
  }
  if (enquiryType === "product_question" || enquiryType === "general_question") {
    return notificationChatIds(env.TELEGRAM_SUPPORT_NOTIFICATION_CHAT_IDS, env.DEFAULT_NOTIFICATION_CHAT_IDS);
  }
  return notificationChatIds(env.TELEGRAM_SALES_NOTIFICATION_CHAT_IDS, env.DEFAULT_NOTIFICATION_CHAT_IDS);
}

function statusForError(message: string) {
  if (message === "payload_too_large") return 413;
  if (message === "not_found") return 404;
  if (message === "unsupported_media_type") return 415;
  if (message.includes("authorization") || message.includes("session")) return 401;
  return 400;
}

function errorCodeForStatus(status: number) {
  if (status === 413) return "payload_too_large";
  if (status === 404) return "not_found";
  if (status === 415) return "unsupported_media_type";
  if (status === 401) return "unauthorized";
  return "bad_request";
}
