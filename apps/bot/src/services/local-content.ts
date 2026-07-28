import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const languageSchema = z.enum(["en", "am", "om"]);
const reviewStatusSchema = z.enum(["draft", "in_review", "approved", "rejected"]);
const documentTypeSchema = z.enum(["label", "leaflet", "technical_data_sheet", "registration", "other"]);
const imageMime = new Set(["image/png", "image/jpeg", "image/webp"]);
const imageExt: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export const categoryInputSchema = z.object({
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),
  sortOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.coerce.boolean().default(true),
  names: z.object({ en: z.string().trim().min(1).max(160), am: z.string().trim().max(160).optional(), om: z.string().trim().max(160).optional() }),
});

export const productInputSchema = z.object({
  categoryId: z.string().uuid(),
  slug: z.string().trim().min(2).max(120).regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1).max(180),
  activeIngredient: z.string().trim().max(240).optional(),
  formulation: z.string().trim().max(120).optional(),
  countryOfOrigin: z.string().trim().max(120).optional(),
  registrationNumber: z.string().trim().max(120).optional(),
  productPurpose: z.string().trim().max(1000).optional(),
  availability: z.enum(["available", "limited", "out_of_stock", "unknown"]).default("unknown"),
});

export const translationInputSchema = z.object({
  language: languageSchema,
  name: z.string().trim().min(1).max(180),
  productPurpose: z.string().trim().max(1000).optional(),
  applicationTiming: z.string().trim().max(1000).optional(),
  mixingInformation: z.string().trim().max(1000).optional(),
  safetyInformation: z.string().trim().max(1000).optional(),
  ppe: z.string().trim().max(1000).optional(),
  storage: z.string().trim().max(1000).optional(),
  disposal: z.string().trim().max(1000).optional(),
});

export const packSizeInputSchema = z.object({
  packSize: z.coerce.number().positive().max(100000),
  unit: z.string().trim().min(1).max(32),
  isActive: z.coerce.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const imageUploadSchema = z.object({
  fileName: z.string().trim().max(180),
  mimeType: z.string(),
  dataBase64: z.string().min(1),
  altText: z.string().trim().max(240).optional(),
  isPrimary: z.coerce.boolean().default(false),
  sortOrder: z.coerce.number().int().min(0).default(0),
});

export const documentUploadSchema = z.object({
  fileName: z.string().trim().max(180),
  mimeType: z.literal("application/pdf"),
  dataBase64: z.string().min(1),
  title: z.string().trim().min(1).max(180),
  documentType: documentTypeSchema,
  sourceName: z.string().trim().max(180).optional(),
  reviewStatus: reviewStatusSchema.default("draft"),
  approvedBy: z.string().uuid().optional(),
  approvedAt: z.string().datetime().optional(),
});

export const technicalReviewInputSchema = z.object({
  reviewerId: z.string().uuid(),
  sourceDocumentId: z.string().uuid(),
  status: z.enum(["approved", "rejected"]),
  reviewedAt: z.string().datetime().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function listContent(supabase: SupabaseClient) {
  const [categories, products, profiles] = await Promise.all([
    supabase.from("categories").select("id, slug, sort_order, is_active, category_translations(language, name)").order("sort_order"),
    supabase.from("products").select("id, slug, name, category_id, active_ingredient, formulation, country_of_origin, registration_number, product_purpose, availability, technical_review_status, approved_by, approved_at, last_reviewed_at, is_public, approved_source_document_id, product_translations(*), product_pack_sizes(*), product_images(*), product_documents!product_documents_product_id_fkey(*)").order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, full_name, telephone").limit(50),
  ]);
  if (categories.error || products.error || profiles.error) throw new Error("content_failed");
  return { categories: categories.data ?? [], products: products.data ?? [], profiles: profiles.data ?? [] };
}

export async function createCategory(supabase: SupabaseClient, input: z.infer<typeof categoryInputSchema>) {
  const { data, error } = await supabase.from("categories").insert({ slug: input.slug, sort_order: input.sortOrder, is_active: input.isActive }).select("id").single();
  if (error || !data) throw new Error("content_failed");
  await upsertCategoryTranslations(supabase, data.id, input.names);
  return data;
}

export async function updateCategory(supabase: SupabaseClient, id: string, input: Partial<z.infer<typeof categoryInputSchema>>) {
  const patch: any = {};
  if (input.slug) patch.slug = input.slug;
  if (input.sortOrder !== undefined) patch.sort_order = input.sortOrder;
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  if (Object.keys(patch).length) {
    const { error } = await supabase.from("categories").update(patch).eq("id", id);
    if (error) throw new Error("content_failed");
  }
  if (input.names) await upsertCategoryTranslations(supabase, id, input.names);
  return { id };
}

export async function createProduct(supabase: SupabaseClient, input: z.infer<typeof productInputSchema>) {
  const { data, error } = await supabase.from("products").insert(mapProduct(input)).select("id, slug").single();
  if (error || !data) throw new Error("content_failed");
  return data;
}

export async function updateProduct(supabase: SupabaseClient, id: string, input: Partial<z.infer<typeof productInputSchema>>) {
  const { error } = await supabase.from("products").update(mapProduct(input)).eq("id", id);
  if (error) throw new Error("content_failed");
  return { id };
}

export async function upsertProductTranslation(supabase: SupabaseClient, productId: string, input: z.infer<typeof translationInputSchema>) {
  const { error } = await supabase.from("product_translations").upsert({
    product_id: productId,
    language: input.language,
    name: input.name,
    product_purpose: input.productPurpose ?? null,
    application_timing: input.applicationTiming ?? null,
    mixing_information: input.mixingInformation ?? null,
    safety_information: input.safetyInformation ?? null,
    ppe: input.ppe ?? null,
    storage: input.storage ?? null,
    disposal: input.disposal ?? null,
  });
  if (error) throw new Error("content_failed");
  return { productId, language: input.language };
}

export async function createPackSize(supabase: SupabaseClient, productId: string, input: z.infer<typeof packSizeInputSchema>) {
  const { data, error } = await supabase.from("product_pack_sizes").insert({ product_id: productId, pack_size: input.packSize, unit: input.unit, is_active: input.isActive, sort_order: input.sortOrder }).select("id").single();
  if (error || !data) throw new Error("content_failed");
  return data;
}

export async function uploadProductImage(supabase: SupabaseClient, productId: string, input: z.infer<typeof imageUploadSchema>) {
  if (!imageMime.has(input.mimeType)) throw new Error("invalid_file_type");
  const buffer = Buffer.from(input.dataBase64, "base64");
  if (buffer.byteLength > 5 * 1024 * 1024) throw new Error("file_too_large");
  const ext = imageExt[input.mimeType];
  if (!input.fileName.toLowerCase().endsWith(`.${ext}`) && !(ext === "jpg" && input.fileName.toLowerCase().endsWith(".jpeg"))) throw new Error("invalid_file_type");
  const path = `products/${productId}/images/${randomUUID()}.${ext}`;
  const uploaded = await supabase.storage.from("product-images").upload(path, buffer, { contentType: input.mimeType, upsert: false });
  if (uploaded.error) throw new Error("upload_failed");
  try {
    if (input.isPrimary) await supabase.from("product_images").update({ is_primary: false }).eq("product_id", productId);
    const { data, error } = await supabase.from("product_images").insert({ product_id: productId, storage_path: path, alt_text: input.altText ?? null, is_primary: input.isPrimary, sort_order: input.sortOrder }).select("id").single();
    if (error || !data) throw new Error("content_failed");
    return data;
  } catch (error) {
    await supabase.storage.from("product-images").remove([path]);
    throw error;
  }
}

export async function updateImage(supabase: SupabaseClient, id: string, input: { altText?: string; isPrimary?: boolean; sortOrder?: number }) {
  if (input.isPrimary) {
    const current = await supabase.from("product_images").select("product_id").eq("id", id).single();
    if (current.error || !current.data) throw new Error("content_failed");
    await supabase.from("product_images").update({ is_primary: false }).eq("product_id", current.data.product_id);
  }
  const { error } = await supabase.from("product_images").update({ alt_text: input.altText, is_primary: input.isPrimary, sort_order: input.sortOrder }).eq("id", id);
  if (error) throw new Error("content_failed");
  return { id };
}

export async function deleteImage(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase.from("product_images").select("storage_path").eq("id", id).single();
  if (error || !data) throw new Error("content_failed");
  await supabase.from("product_images").delete().eq("id", id);
  await supabase.storage.from("product-images").remove([data.storage_path]);
  return { id };
}

export async function uploadProductDocument(supabase: SupabaseClient, productId: string, input: z.infer<typeof documentUploadSchema>) {
  if (!input.fileName.toLowerCase().endsWith(".pdf")) throw new Error("invalid_file_type");
  const buffer = Buffer.from(input.dataBase64, "base64");
  if (buffer.byteLength > 20 * 1024 * 1024) throw new Error("file_too_large");
  if (buffer.subarray(0, 4).toString("ascii") !== "%PDF") throw new Error("invalid_file_type");
  const path = `products/${productId}/documents/${randomUUID()}.pdf`;
  const uploaded = await supabase.storage.from("product-documents").upload(path, buffer, { contentType: "application/pdf", upsert: false });
  if (uploaded.error) throw new Error("upload_failed");
  try {
    const { data, error } = await supabase.from("product_documents").insert({
      product_id: productId,
      document_type: input.documentType,
      title: input.title,
      storage_path: path,
      source_name: input.sourceName ?? null,
      review_status: input.reviewStatus,
      approved_by: input.reviewStatus === "approved" ? input.approvedBy : null,
      approved_at: input.reviewStatus === "approved" ? input.approvedAt : null,
    }).select("id").single();
    if (error || !data) throw new Error("content_failed");
    return data;
  } catch (error) {
    await supabase.storage.from("product-documents").remove([path]);
    throw error;
  }
}

export async function createTechnicalReview(supabase: SupabaseClient, productId: string, input: z.infer<typeof technicalReviewInputSchema>) {
  const reviewedAt = input.reviewedAt ?? new Date().toISOString();
  const { data, error } = await supabase.from("technical_reviews").insert({
    product_id: productId,
    reviewer_id: input.reviewerId,
    source_document_id: input.sourceDocumentId,
    status: input.status,
    notes: input.notes ?? null,
    reviewed_at: reviewedAt,
  }).select("id").single();
  if (error || !data) throw new Error("content_failed");
  if (input.status === "approved") {
    await supabase.from("product_documents").update({ review_status: "approved", approved_by: input.reviewerId, approved_at: reviewedAt }).eq("id", input.sourceDocumentId);
    await supabase.from("products").update({
      technical_review_status: "approved",
      approved_by: input.reviewerId,
      approved_at: reviewedAt,
      last_reviewed_at: reviewedAt,
      approved_source_document_id: input.sourceDocumentId,
    }).eq("id", productId);
  }
  return data;
}

export async function readiness(supabase: SupabaseClient, productId: string) {
  const { data, error } = await supabase.from("products").select("*, categories(id), product_translations(language, name), product_pack_sizes(id, is_active), product_images(id, is_primary), product_documents!product_documents_product_id_fkey(id, review_status, approved_by, approved_at)").eq("id", productId).single();
  if (error || !data) throw new Error("content_failed");
  const missing = [];
  if (!data.category_id) missing.push("Category configured");
  if (!data.product_translations?.some((item: any) => item.language === "en" && item.name)) missing.push("English translation available");
  if (!data.active_ingredient) missing.push("Active ingredient present");
  if (!data.formulation) missing.push("Formulation present");
  if (!data.product_pack_sizes?.some((item: any) => item.is_active)) missing.push("At least one active pack size");
  if (!data.product_images?.some((item: any) => item.is_primary)) missing.push("Primary image available");
  if (!data.approved_source_document_id || !data.product_documents?.some((item: any) => item.id === data.approved_source_document_id && item.review_status === "approved" && item.approved_by && item.approved_at)) missing.push("Approved source document available");
  if (data.technical_review_status !== "approved") missing.push("Approved technical review available");
  if (!data.approved_by) missing.push("Approved-by user configured");
  if (!data.approved_at) missing.push("Approval date configured");
  if (!data.last_reviewed_at) missing.push("Last review date configured");
  return { ready: missing.length === 0, missing };
}

export async function publishProduct(supabase: SupabaseClient, productId: string) {
  const result = await readiness(supabase, productId);
  if (!result.ready) return result;
  const { error } = await supabase.from("products").update({ is_public: true }).eq("id", productId);
  if (error) throw new Error("content_failed");
  return { ready: true, missing: [] };
}

export async function unpublishProduct(supabase: SupabaseClient, productId: string) {
  const { error } = await supabase.from("products").update({ is_public: false }).eq("id", productId);
  if (error) throw new Error("content_failed");
  return { id: productId };
}

export async function exportContent(supabase: SupabaseClient) {
  const tables = ["categories", "category_translations", "products", "product_translations", "product_pack_sizes", "product_images", "product_documents", "technical_reviews"];
  const output: Record<string, unknown> = {};
  for (const table of tables) {
    const { data, error } = await supabase.from(table).select("*");
    if (error) throw new Error("content_failed");
    output[table] = data ?? [];
  }
  return output;
}

export async function importContent(supabase: SupabaseClient, input: unknown) {
  const parsed = z.record(z.string(), z.array(z.record(z.string(), z.unknown()))).parse(input);
  const tables = ["categories", "category_translations", "products", "product_translations", "product_pack_sizes", "product_images", "product_documents", "technical_reviews"];
  for (const table of tables) {
    const rows = parsed[table];
    if (!rows?.length) continue;
    const { error } = await supabase.from(table).upsert(rows as any[]);
    if (error) throw new Error("content_failed");
  }
  return { imported: true };
}

function mapProduct(input: Partial<z.infer<typeof productInputSchema>>) {
  return {
    category_id: input.categoryId,
    slug: input.slug,
    name: input.name,
    active_ingredient: input.activeIngredient ?? null,
    formulation: input.formulation ?? null,
    country_of_origin: input.countryOfOrigin ?? null,
    registration_number: input.registrationNumber ?? null,
    product_purpose: input.productPurpose ?? null,
    availability: input.availability,
  };
}

async function upsertCategoryTranslations(supabase: SupabaseClient, categoryId: string, names: z.infer<typeof categoryInputSchema>["names"]) {
  const rows = Object.entries(names).filter(([, name]) => name).map(([language, name]) => ({ category_id: categoryId, language, name }));
  const { error } = await supabase.from("category_translations").upsert(rows);
  if (error) throw new Error("content_failed");
}
