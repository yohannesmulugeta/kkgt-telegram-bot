import { z } from "zod";
import { languageSchema } from "./language";

export const telegramSessionRequestSchema = z.object({
  initData: z.string().min(1).max(8192),
});

export const safeCustomerSchema = z.object({
  id: z.string().uuid(),
  telegramUserId: z.string(),
  displayName: z.string(),
  preferredLanguage: languageSchema,
});

export const telegramSessionResponseSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.string().datetime(),
  customer: safeCustomerSchema,
});

export const sessionMeResponseSchema = z.object({
  customer: safeCustomerSchema,
});

export const publicDocumentDownloadResponseSchema = z.object({
  url: z.string().url(),
  expiresAt: z.string().datetime(),
  title: z.string(),
  documentType: z.string(),
});

export type TelegramSessionRequest = z.infer<typeof telegramSessionRequestSchema>;
export type SafeCustomer = z.infer<typeof safeCustomerSchema>;
export type TelegramSessionResponse = z.infer<typeof telegramSessionResponseSchema>;
export type SessionMeResponse = z.infer<typeof sessionMeResponseSchema>;
export type PublicDocumentDownloadResponse = z.infer<typeof publicDocumentDownloadResponseSchema>;

export const apiErrorCodes = [
  "bad_request",
  "unauthorized",
  "forbidden",
  "rate_limited",
  "configuration_error",
  "method_not_allowed",
  "unsupported_media_type",
  "payload_too_large",
  "internal_error",
] as const;

export type ApiErrorCode = (typeof apiErrorCodes)[number];
