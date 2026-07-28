import { describe, expect, it } from "vitest";
import { createOrderRequest, createQuestion, notificationChatIds, queueTelegramNotifications } from "./customer-requests";

describe("customer request services", () => {
  it("passes server-verified customer id to order RPC", async () => {
    const calls: any[] = [];
    const supabase = {
      rpc(name: string, args: any) {
        calls.push({ name, args });
        return Promise.resolve({ data: [{
          request_number: "AGR-2026-00001",
          request_intent: "order",
          status: "submitted",
          submitted_at: "2026-01-01T00:00:00Z",
          product_slug: "approved-product",
          product_name: "Approved Product",
          pack_size: "1 L",
          quantity: 1,
          delivery_preference: "delivery",
          region: "Region",
          city_or_town: "City",
        }], error: null });
      },
    };

    const result = await createOrderRequest(supabase as any, "server-customer-id", {
      intent: "order",
      idempotencyKey: "00000000-0000-4000-8000-000000000001",
      productSlug: "approved-product",
      packSizeId: "00000000-0000-4000-8000-000000000002",
      quantity: 1,
      deliveryMethod: "delivery",
      customerName: "Test Customer",
      telephone: "0911123456",
      region: "Region",
      cityOrTown: "City",
      deliveryAddress: "Address",
      preferredContactMethod: "telephone",
    });

    expect(calls[0].name).toBe("create_customer_order_request");
    expect(calls[0].args.p_customer_id).toBe("server-customer-id");
    expect(result.requestNumber).toBe("AGR-2026-00001");
  });

  it("maps question RPC response safely", async () => {
    const supabase = {
      rpc() {
        return Promise.resolve({ data: [{
          question_number: "ENQ-2026-00001",
          enquiry_type: "quantity_help",
          status: "submitted",
          submitted_at: "2026-01-01T00:00:00Z",
        }], error: null });
      },
    };
    const result = await createQuestion(supabase as any, "server-customer-id", {
      enquiryType: "quantity_help",
      idempotencyKey: "00000000-0000-4000-8000-000000000003",
      productSlug: "approved-product",
      customerName: "Test Customer",
      telephone: "0911123456",
      preferredContactMethod: "telephone",
      question: "I need human help with quantity.",
    });
    expect(result.questionNumber).toBe("ENQ-2026-00001");
    expect(result.enquiryType).toBe("quantity_help");
  });

  it("parses configured notification chat ids safely", () => {
    expect(notificationChatIds("123, -456, bad", "123", undefined)).toEqual(["123", "-456"]);
  });

  it("queues telegram notification outbox rows", async () => {
    let rows: any[] = [];
    const supabase = {
      from(table: string) {
        expect(table).toBe("notifications");
        return {
          insert(input: any[]) {
            rows = input;
            return Promise.resolve({ error: null });
          },
        };
      },
    };
    await queueTelegramNotifications(supabase as any, ["123"], "Subject", "Safe body");
    expect(rows).toEqual([{
      recipient_telegram_user_id: "123",
      channel: "telegram",
      subject: "Subject",
      body: "Safe body",
    }]);
  });
});
