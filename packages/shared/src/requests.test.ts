import { describe, expect, it } from "vitest";
import {
  customerQuestionSubmissionSchema,
  idempotencyKeySchema,
  orderRequestSubmissionSchema,
  requestIntentSchema,
  requestNumberSchema,
  telephoneSchema,
} from "./requests";

const baseOrder = {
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
};

describe("Phase 4 request schemas", () => {
  it("accepts order, quotation and availability intents", () => {
    expect(requestIntentSchema.parse("order")).toBe("order");
    expect(requestIntentSchema.parse("quotation")).toBe("quotation");
    expect(requestIntentSchema.parse("availability_check")).toBe("availability_check");
  });

  it("rejects unsupported request type", () => {
    expect(() => requestIntentSchema.parse("checkout")).toThrow();
  });

  it("accepts valid order request", () => {
    expect(orderRequestSubmissionSchema.parse(baseOrder).quantity).toBe(1);
  });

  it("rejects zero, negative and excessive quantity", () => {
    expect(() => orderRequestSubmissionSchema.parse({ ...baseOrder, quantity: 0 })).toThrow();
    expect(() => orderRequestSubmissionSchema.parse({ ...baseOrder, quantity: -1 })).toThrow();
    expect(() => orderRequestSubmissionSchema.parse({ ...baseOrder, quantity: 10001 })).toThrow();
  });

  it("requires delivery address for delivery", () => {
    expect(() => orderRequestSubmissionSchema.parse({ ...baseOrder, deliveryAddress: "" })).toThrow();
  });

  it("does not require delivery address for pickup", () => {
    expect(orderRequestSubmissionSchema.parse({ ...baseOrder, deliveryMethod: "pickup", deliveryAddress: "" }).deliveryMethod).toBe("pickup");
  });

  it("rejects invalid telephone and idempotency", () => {
    expect(() => telephoneSchema.parse("<script>")).toThrow();
    expect(() => idempotencyKeySchema.parse("bad")).toThrow();
  });

  it("validates request number format", () => {
    expect(requestNumberSchema.parse("AGR-2026-00001")).toBe("AGR-2026-00001");
  });

  it("accepts product question and callback submissions", () => {
    const base = {
      enquiryType: "product_question",
      idempotencyKey: "00000000-0000-4000-8000-000000000003",
      productSlug: "approved-product",
      customerName: "Test Customer",
      telephone: "0911123456",
      preferredContactMethod: "telephone",
      question: "Please contact me.",
    };
    expect(customerQuestionSubmissionSchema.parse(base).enquiryType).toBe("product_question");
    expect(customerQuestionSubmissionSchema.parse({ ...base, enquiryType: "callback_request", productSlug: undefined }).enquiryType).toBe("callback_request");
  });

  it("rejects excessive question text", () => {
    expect(() => customerQuestionSubmissionSchema.parse({
      enquiryType: "quantity_help",
      idempotencyKey: "00000000-0000-4000-8000-000000000003",
      customerName: "Test Customer",
      telephone: "0911123456",
      preferredContactMethod: "telephone",
      question: "x".repeat(2001),
    })).toThrow();
  });
});
