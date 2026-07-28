import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CustomerQuestionResponse,
  CustomerQuestionSubmission,
  OrderRequestResponse,
  OrderRequestSubmission,
} from "@kkgt/shared";

type OrderRpcRow = {
  request_number: string;
  request_intent: "order" | "quotation" | "availability_check";
  status: string;
  submitted_at: string;
  product_slug: string;
  product_name: string;
  pack_size: string;
  quantity: number;
  delivery_preference: "delivery" | "pickup";
  region: string;
  city_or_town: string;
};

type QuestionRpcRow = {
  question_number: string;
  enquiry_type: CustomerQuestionResponse["enquiryType"];
  status: string;
  submitted_at: string;
};

export async function createOrderRequest(supabase: SupabaseClient, customerId: string, input: OrderRequestSubmission): Promise<OrderRequestResponse> {
  const { data, error } = await supabase.rpc("create_customer_order_request", {
    p_customer_id: customerId,
    p_intent: input.intent,
    p_idempotency_key: input.idempotencyKey,
    p_product_slug: input.productSlug,
    p_pack_size_id: input.packSizeId,
    p_quantity: input.quantity,
    p_delivery_preference: input.deliveryMethod,
    p_customer_name: input.customerName,
    p_telephone: input.telephone,
    p_region: input.region,
    p_city_or_town: input.cityOrTown,
    p_preferred_contact_method: input.preferredContactMethod,
    p_company_or_farm_name: input.companyOrFarmName ?? null,
    p_woreda: input.woreda ?? null,
    p_delivery_address: input.deliveryAddress ?? null,
    p_required_date: input.requiredDate ?? null,
    p_customer_note: input.customerNote ?? null,
  });
  if (error) throw new Error("request_failed");
  return mapOrder((data as OrderRpcRow[])[0]);
}

export async function createQuestion(supabase: SupabaseClient, customerId: string, input: CustomerQuestionSubmission): Promise<CustomerQuestionResponse> {
  const { data, error } = await supabase.rpc("create_customer_question", {
    p_customer_id: customerId,
    p_enquiry_type: input.enquiryType,
    p_idempotency_key: input.idempotencyKey,
    p_question: input.question,
    p_customer_name: input.customerName,
    p_telephone: input.telephone,
    p_preferred_contact_method: input.preferredContactMethod,
    p_product_slug: input.productSlug ?? null,
    p_preferred_callback_period: input.preferredCallbackPeriod ?? null,
  });
  if (error) throw new Error("request_failed");
  return mapQuestion((data as QuestionRpcRow[])[0]);
}

export async function listOrderRequests(supabase: SupabaseClient, customerId: string, limit = 20, offset = 0): Promise<OrderRequestResponse[]> {
  const { data, error } = await supabase
    .from("order_requests")
    .select("request_number, request_intent, status, created_at, delivery_preference, region, city_or_town, order_request_items(quantity, pack_size_label, products(slug, name))")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw new Error("request_failed");
  return (data ?? []).map((row: any) => mapOrderRow(row));
}

export async function getOrderRequest(supabase: SupabaseClient, customerId: string, requestNumber: string) {
  const { data, error } = await supabase
    .from("order_requests")
    .select("request_number, request_intent, status, created_at, delivery_preference, region, city_or_town, customer_note, order_request_items(quantity, pack_size_label, products(slug, name)), order_status_history(to_status, note, changed_at)")
    .eq("customer_id", customerId)
    .eq("request_number", requestNumber)
    .maybeSingle();
  if (error || !data) throw new Error("not_found");
  return {
    ...mapOrderRow(data as any),
    customerNote: (data as any).customer_note ?? undefined,
    timeline: ((data as any).order_status_history ?? []).map((item: any) => ({
      status: item.to_status,
      note: item.note,
      at: item.changed_at,
    })),
  };
}

export async function listQuestions(supabase: SupabaseClient, customerId: string, limit = 20, offset = 0): Promise<CustomerQuestionResponse[]> {
  const { data, error } = await supabase
    .from("customer_questions")
    .select("question_number, enquiry_type, status, created_at")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw new Error("request_failed");
  return (data ?? []).map((row: any) => mapQuestion({
    question_number: row.question_number,
    enquiry_type: row.enquiry_type,
    status: row.status,
    submitted_at: row.created_at,
  }));
}

export function notificationChatIds(...configs: Array<string | undefined>): string[] {
  return [...new Set(configs.flatMap((config) => (config ?? "").split(",").map((value) => value.trim()).filter((value) => /^-?\d+$/.test(value))))];
}

export async function queueTelegramNotifications(supabase: SupabaseClient, chatIds: string[], subject: string, body: string): Promise<void> {
  if (!chatIds.length) return;
  const { error } = await supabase.from("notifications").insert(chatIds.map((chatId) => ({
    recipient_telegram_user_id: chatId,
    channel: "telegram",
    subject,
    body,
  })));
  if (error) throw new Error("notification_failed");
}

function mapOrder(row: OrderRpcRow): OrderRequestResponse {
  return {
    requestNumber: row.request_number,
    requestType: row.request_intent,
    status: row.status,
    submittedAt: row.submitted_at,
    deliveryMethod: row.delivery_preference,
    items: [{
      productSlug: row.product_slug,
      productName: row.product_name,
      packSize: row.pack_size,
      quantity: Number(row.quantity),
    }],
    location: {
      region: row.region,
      city: row.city_or_town,
    },
  };
}

function mapOrderRow(row: any): OrderRequestResponse {
  const item = row.order_request_items?.[0];
  const product = Array.isArray(item?.products) ? item.products[0] : item?.products;
  return {
    requestNumber: row.request_number,
    requestType: row.request_intent,
    status: row.status,
    submittedAt: row.created_at,
    deliveryMethod: row.delivery_preference,
    items: item ? [{
      productSlug: product?.slug ?? "",
      productName: product?.name ?? "",
      packSize: item.pack_size_label,
      quantity: Number(item.quantity),
    }] : [],
    location: { region: row.region, city: row.city_or_town },
  };
}

function mapQuestion(row: QuestionRpcRow): CustomerQuestionResponse {
  return {
    questionNumber: row.question_number,
    enquiryType: row.enquiry_type,
    status: row.status,
    submittedAt: row.submitted_at,
  };
}
