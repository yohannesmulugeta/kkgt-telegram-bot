import { z } from "zod";
import { productSlugSchema } from "./routes";

export const requestIntents = ["order", "quotation", "availability_check"] as const;
export const enquiryTypes = ["product_question", "callback_request", "sales_contact", "quantity_help", "general_question"] as const;
export const deliveryMethods = ["delivery", "pickup"] as const;
export const contactMethods = ["telephone", "telegram", "email"] as const;

export const requestLimits = {
  maxItems: 1,
  maxQuantity: 10000,
  maxCustomerName: 120,
  maxCompanyName: 160,
  maxRegion: 120,
  maxCity: 120,
  maxWoreda: 120,
  maxAddress: 240,
  maxNote: 1000,
  maxQuestion: 2000,
};

export const requestIntentSchema = z.enum(requestIntents);
export const enquiryTypeSchema = z.enum(enquiryTypes);
export const deliveryMethodSchema = z.enum(deliveryMethods);
export const contactMethodSchema = z.enum(contactMethods);
export const idempotencyKeySchema = z.string().uuid();
export const requestNumberSchema = z.string().regex(/^AGR-\d{4}-\d{5}$/);
export const questionNumberSchema = z.string().regex(/^ENQ-\d{4}-\d{5}$/);
export const paginationSchema = z.object({
  limit: z.coerce.number().int().positive().max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const telephoneSchema = z.string().trim().min(7).max(32).regex(/^[0-9+\-()\s]+$/);

export const orderRequestSubmissionSchema = z.object({
  intent: requestIntentSchema,
  idempotencyKey: idempotencyKeySchema,
  productSlug: productSlugSchema,
  packSizeId: z.string().uuid(),
  quantity: z.coerce.number().int().positive().max(requestLimits.maxQuantity),
  deliveryMethod: deliveryMethodSchema,
  customerName: z.string().trim().min(2).max(requestLimits.maxCustomerName),
  telephone: telephoneSchema,
  region: z.string().trim().min(1).max(requestLimits.maxRegion),
  cityOrTown: z.string().trim().min(1).max(requestLimits.maxCity),
  preferredContactMethod: contactMethodSchema,
  companyOrFarmName: z.string().trim().max(requestLimits.maxCompanyName).optional(),
  woreda: z.string().trim().max(requestLimits.maxWoreda).optional(),
  deliveryAddress: z.string().trim().max(requestLimits.maxAddress).optional(),
  requiredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  customerNote: z.string().trim().max(requestLimits.maxNote).optional(),
}).superRefine((value, ctx) => {
  if (value.deliveryMethod === "delivery" && !value.deliveryAddress?.trim()) {
    ctx.addIssue({ code: "custom", path: ["deliveryAddress"], message: "delivery_address_required" });
  }
});

export const customerQuestionSubmissionSchema = z.object({
  enquiryType: enquiryTypeSchema,
  idempotencyKey: idempotencyKeySchema,
  productSlug: productSlugSchema.optional(),
  customerName: z.string().trim().min(2).max(requestLimits.maxCustomerName),
  telephone: telephoneSchema,
  preferredContactMethod: contactMethodSchema,
  question: z.string().trim().min(3).max(requestLimits.maxQuestion),
  preferredCallbackPeriod: z.string().trim().max(120).optional(),
});

export const orderRequestResponseSchema = z.object({
  requestNumber: requestNumberSchema,
  requestType: requestIntentSchema,
  status: z.string(),
  submittedAt: z.string(),
  deliveryMethod: deliveryMethodSchema,
  items: z.array(z.object({
    productSlug: productSlugSchema,
    productName: z.string(),
    packSize: z.string(),
    quantity: z.number(),
  })),
  location: z.object({
    region: z.string(),
    city: z.string(),
  }),
});

export const customerQuestionResponseSchema = z.object({
  questionNumber: questionNumberSchema,
  enquiryType: enquiryTypeSchema,
  status: z.string(),
  submittedAt: z.string(),
});

export type RequestIntent = z.infer<typeof requestIntentSchema>;
export type EnquiryType = z.infer<typeof enquiryTypeSchema>;
export type OrderRequestSubmission = z.infer<typeof orderRequestSubmissionSchema>;
export type CustomerQuestionSubmission = z.infer<typeof customerQuestionSubmissionSchema>;
export type OrderRequestResponse = z.infer<typeof orderRequestResponseSchema>;
export type CustomerQuestionResponse = z.infer<typeof customerQuestionResponseSchema>;
