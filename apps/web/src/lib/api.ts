import { publicDocumentDownloadResponseSchema, sessionMeResponseSchema, telegramSessionResponseSchema, type PublicDocumentDownloadResponse, type SessionMeResponse, type TelegramSessionResponse } from "@kkgt/shared";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL;

export async function createTelegramSession(initData: string): Promise<TelegramSessionResponse> {
  const response = await fetch(`${apiBaseUrl}/api/telegram/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ initData }),
  });
  if (!response.ok) throw new Error("authentication_failed");
  return telegramSessionResponseSchema.parse(await response.json());
}

export async function getSessionMe(token: string): Promise<SessionMeResponse> {
  const response = await fetch(`${apiBaseUrl}/api/session/me`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error("authentication_failed");
  return sessionMeResponseSchema.parse(await response.json());
}

export async function getApprovedDocumentDownload(documentId: string): Promise<PublicDocumentDownloadResponse> {
  const response = await fetch(`${apiBaseUrl}/api/public/product-documents/${documentId}/download`);
  if (!response.ok) throw new Error("document_unavailable");
  return publicDocumentDownloadResponseSchema.parse(await response.json());
}
