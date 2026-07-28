import {
  customerQuestionResponseSchema,
  orderRequestResponseSchema,
  publicDocumentDownloadResponseSchema,
  sessionMeResponseSchema,
  telegramSessionResponseSchema,
  type CustomerQuestionResponse,
  type CustomerQuestionSubmission,
  type OrderRequestResponse,
  type OrderRequestSubmission,
  type PublicDocumentDownloadResponse,
  type SessionMeResponse,
  type TelegramSessionResponse,
} from "@kkgt/shared";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "";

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
  const result = publicDocumentDownloadResponseSchema.parse(await response.json());
  return { ...result, url: accessibleDownloadUrl(result.url) };
}

export async function getApprovedImageDownload(imageId: string): Promise<{ url: string; expiresAt: string; altText?: string }> {
  const response = await fetch(`${apiBaseUrl}/api/public/product-images/${imageId}/download`);
  if (!response.ok) throw new Error("image_unavailable");
  const result = await response.json();
  return { ...result, url: accessibleDownloadUrl(result.url) };
}

export async function submitOrderRequest(token: string, input: OrderRequestSubmission): Promise<OrderRequestResponse> {
  const response = await fetch(`${apiBaseUrl}/api/customer/order-requests`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error("request_failed");
  return orderRequestResponseSchema.parse(await response.json());
}

export async function listMyOrderRequests(token: string): Promise<OrderRequestResponse[]> {
  const response = await fetch(`${apiBaseUrl}/api/customer/order-requests`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error("request_failed");
  return orderRequestResponseSchema.array().parse((await response.json()).requests);
}

export async function getMyOrderRequest(token: string, requestNumber: string): Promise<OrderRequestResponse & { timeline?: Array<{ status: string; note?: string; at: string }> }> {
  const response = await fetch(`${apiBaseUrl}/api/customer/order-requests/${requestNumber}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error("request_failed");
  return await response.json();
}

export async function submitCustomerQuestion(token: string, input: CustomerQuestionSubmission): Promise<CustomerQuestionResponse> {
  const response = await fetch(`${apiBaseUrl}/api/customer/questions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error("request_failed");
  return customerQuestionResponseSchema.parse(await response.json());
}

export async function devContent(token: string, path = "") {
  const response = await fetch(`${apiBaseUrl}/api/dev/content${path}`, { headers: devHeaders(token) });
  if (!response.ok) throw new Error("dev_content_failed");
  return await response.json();
}

export async function postDevContent(token: string, path: string, body?: unknown) {
  const response = await fetch(`${apiBaseUrl}/api/dev/content${path}`, {
    method: "POST",
    headers: { ...devHeaders(token), "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  if (!response.ok) throw new Error("dev_content_failed");
  return await response.json();
}

export async function patchDevContent(token: string, path: string, body: unknown) {
  const response = await fetch(`${apiBaseUrl}/api/dev/content${path}`, {
    method: "PATCH",
    headers: { ...devHeaders(token), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error("dev_content_failed");
  return await response.json();
}

export async function deleteDevContent(token: string, path: string) {
  const response = await fetch(`${apiBaseUrl}/api/dev/content${path}`, { method: "DELETE", headers: devHeaders(token) });
  if (!response.ok) throw new Error("dev_content_failed");
  return await response.json();
}

function devHeaders(token: string) {
  return { "x-local-content-token": token };
}

function accessibleDownloadUrl(url: string) {
  const parsed = new URL(url);
  return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"
    ? `${parsed.pathname}${parsed.search}`
    : url;
}
