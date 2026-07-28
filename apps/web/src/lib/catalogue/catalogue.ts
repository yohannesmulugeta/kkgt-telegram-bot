import { normalizeLanguage, type LanguageCode } from "@kkgt/shared";
import { getApprovedImageDownload } from "../api";
import { publicSupabase } from "../supabase";
import { trimSearch } from "./publication";
import type { CatalogueFilters, ProductDocument, PublicCategory, PublicProductCard, PublicProductDetail } from "./types";

export const cataloguePageSize = 12;

export class CatalogueError extends Error {
  constructor(public readonly code: "missing_frontend_configuration" | "supabase_api_unreachable" | "database_function_unavailable" | "access_denied" | "catalogue_error") {
    super(code);
  }
}

export async function listPublicCategories(language: LanguageCode): Promise<PublicCategory[]> {
  if (!publicSupabase) throw new CatalogueError("missing_frontend_configuration");
  const { data, error } = await publicSupabase
    .from("categories")
    .select("id, slug, sort_order, category_translations(language, name)")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });
  if (error) throw catalogueError(error);

  return (data ?? []).map((row: any) => ({
    id: row.id,
    slug: row.slug,
    sortOrder: row.sort_order ?? 0,
    name: pickTranslation(row.category_translations, language) ?? row.slug,
  }));
}

export async function listPublicProducts(filters: CatalogueFilters): Promise<{ products: PublicProductCard[]; total: number }> {
  if (!publicSupabase) throw new CatalogueError("missing_frontend_configuration");
  const { data, error } = await publicSupabase.rpc("search_public_products", {
    p_language: filters.language,
    p_query: trimSearch(filters.search) ?? null,
    p_category_slug: filters.categorySlug ?? null,
    p_crop_id: filters.cropId ?? null,
    p_target_type: filters.targetType ?? null,
    p_formulation: filters.formulation ?? null,
    p_availability: filters.availability ?? null,
    p_sort: filters.sort,
    p_limit: filters.pageSize,
    p_offset: filters.page * filters.pageSize,
  });
  if (error) throw catalogueError(error);
  const rows = (data ?? []) as any[];
  const products = rows.map(mapCard);
  await attachCardImages(products);
  return {
    products,
    total: Number(rows[0]?.total_count ?? 0),
  };
}

export async function getPublicProduct(slug: string, language: LanguageCode): Promise<PublicProductDetail | undefined> {
  if (!publicSupabase) throw new CatalogueError("missing_frontend_configuration");
  const { data, error } = await publicSupabase
    .from("products")
    .select(`
      id, slug, name, active_ingredient, formulation, country_of_origin, registration_number,
      product_purpose, availability, last_reviewed_at,
      category:categories(id, slug, category_translations(language, name)),
      product_translations(language, name, product_purpose, application_timing, mixing_information, safety_information, ppe, storage, disposal),
      product_pack_sizes(id, pack_size, unit, is_active, sort_order),
      product_images(id, alt_text, is_primary, sort_order),
      product_documents!product_documents_product_id_fkey(id, document_type, title, source_name, review_status, approved_at),
      product_approved_uses(
        id, target_type, application_rate, application_timing, mixing_information,
        pre_harvest_interval, re_entry_interval, safety_information, review_status,
        crop:crops(name, name_i18n),
        pest:pests(name, name_i18n),
        weed:weeds(name, name_i18n),
        disease:diseases(name, name_i18n)
      )
    `)
    .eq("slug", slug)
    .eq("is_public", true)
    .eq("technical_review_status", "approved")
    .maybeSingle();
  if (error) throw catalogueError(error);
  if (!data) return undefined;

  const card = mapDetail(data as any, language);
  await attachDetailImages(card);
  const related = await listPublicProducts({
    language,
    categorySlug: card.categorySlug,
    sort: "recommended",
    page: 0,
    pageSize: 4,
  });
  card.relatedProducts = related.products.filter((product) => product.id !== card.id).slice(0, 3);
  return card;
}

export async function listPublicContacts() {
  if (!publicSupabase) throw new CatalogueError("missing_frontend_configuration");
  const { data, error } = await publicSupabase
    .from("contacts")
    .select("label, contact_type, value")
    .eq("is_public", true)
    .order("sort_order", { ascending: true });
  if (error) throw catalogueError(error);
  return data ?? [];
}

function mapCard(row: any): PublicProductCard {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    description: row.description ?? undefined,
    activeIngredient: row.active_ingredient ?? undefined,
    formulation: row.formulation ?? undefined,
    availability: row.availability,
    lastReviewedAt: row.last_reviewed_at ?? undefined,
    packSizes: row.pack_sizes ?? [],
  };
}

function mapDetail(row: any, language: LanguageCode): PublicProductDetail {
  const translations = (row.product_translations ?? []).map((translation: any) => ({
    language: normalizeLanguage(translation.language),
    name: translation.name,
    productPurpose: translation.product_purpose ?? undefined,
    applicationTiming: translation.application_timing ?? undefined,
    mixingInformation: translation.mixing_information ?? undefined,
    safetyInformation: translation.safety_information ?? undefined,
    ppe: translation.ppe ?? undefined,
    storage: translation.storage ?? undefined,
    disposal: translation.disposal ?? undefined,
  }));
  const chosen = translations.find((item: any) => item.language === language) ?? translations.find((item: any) => item.language === "en");
  const category = Array.isArray(row.category) ? row.category[0] : row.category;
  return {
    id: row.id,
    slug: row.slug,
    name: chosen?.name ?? row.name,
    categorySlug: category?.slug ?? "",
    categoryName: pickTranslation(category?.category_translations, language) ?? category?.slug ?? "",
    description: chosen?.productPurpose ?? row.product_purpose ?? undefined,
    activeIngredient: row.active_ingredient ?? undefined,
    formulation: row.formulation ?? undefined,
    availability: row.availability,
    lastReviewedAt: row.last_reviewed_at ?? undefined,
    countryOfOrigin: row.country_of_origin ?? undefined,
    registrationNumber: row.registration_number ?? undefined,
    productPurpose: chosen?.productPurpose ?? row.product_purpose ?? undefined,
    translations,
    packSizes: (row.product_pack_sizes ?? []).filter((pack: any) => pack.is_active).sort(bySort).map((pack: any) => `${pack.pack_size} ${pack.unit}`),
    packSizeOptions: (row.product_pack_sizes ?? []).filter((pack: any) => pack.is_active).sort(bySort).map((pack: any) => ({
      id: pack.id,
      label: `${pack.pack_size} ${pack.unit}`,
    })),
    images: (row.product_images ?? []).sort(bySort).map((image: any) => ({
      id: image.id,
      altText: image.alt_text ?? undefined,
      isPrimary: Boolean(image.is_primary),
      sortOrder: image.sort_order ?? 0,
    })),
    documents: (row.product_documents ?? []).filter((document: any) => document.review_status === "approved").map(mapDocument),
    approvedUses: (row.product_approved_uses ?? []).filter((use: any) => use.review_status === "approved").map((use: any) => ({
      id: use.id,
      crop: pickName(use.crop, language),
      targetType: use.target_type,
      targetName: pickName(use.pest ?? use.weed ?? use.disease, language),
      applicationRate: use.application_rate ?? undefined,
      applicationTiming: use.application_timing ?? undefined,
      mixingInformation: use.mixing_information ?? undefined,
      preHarvestInterval: use.pre_harvest_interval ?? undefined,
      reEntryInterval: use.re_entry_interval ?? undefined,
      safetyInformation: use.safety_information ?? undefined,
    })),
    relatedProducts: [],
  };
}

function mapDocument(document: any): ProductDocument {
  return {
    id: document.id,
    documentType: document.document_type,
    title: document.title,
    sourceName: document.source_name ?? undefined,
    approvedAt: document.approved_at ?? undefined,
  };
}

function pickTranslation(translations: any[] | null | undefined, language: LanguageCode): string | undefined {
  return translations?.find((item) => item.language === language)?.name
    ?? translations?.find((item) => item.language === "en")?.name;
}

function pickName(row: any, language: LanguageCode): string | undefined {
  if (!row) return undefined;
  return row.name_i18n?.[language] ?? row.name_i18n?.en ?? row.name ?? undefined;
}

function bySort(left: any, right: any) {
  return (left.sort_order ?? 0) - (right.sort_order ?? 0);
}

async function attachCardImages(products: PublicProductCard[]) {
  if (!products.length || !publicSupabase) return;
  const { data } = await publicSupabase
    .from("product_images")
    .select("id, product_id, alt_text, is_primary, sort_order")
    .in("product_id", products.map((product) => product.id))
    .order("sort_order", { ascending: true });
  const byProduct = new Map<string, any>();
  for (const image of data ?? []) {
    if (!byProduct.has(image.product_id) || image.is_primary) byProduct.set(image.product_id, image);
  }
  await Promise.all(products.map(async (product) => {
    const image = byProduct.get(product.id);
    if (!image) return;
    try {
      const signed = await getApprovedImageDownload(image.id);
      product.imageUrl = signed.url;
      product.imageAltText = signed.altText ?? image.alt_text ?? product.name;
    } catch {
      // Product images are optional; text catalogue data should still render.
    }
  }));
}

async function attachDetailImages(product: PublicProductDetail) {
  await Promise.all(product.images.map(async (image) => {
    try {
      const signed = await getApprovedImageDownload(image.id);
      image.url = signed.url;
    } catch {
      // Optional image preview.
    }
  }));
  const primary = product.images.find((image) => image.isPrimary && image.url) ?? product.images.find((image) => image.url);
  product.imageUrl = primary?.url;
  product.imageAltText = primary?.altText ?? product.name;
}

function catalogueError(error: any) {
  const message = String(error?.message ?? "");
  const code = String(error?.code ?? "");
  if (code === "42883" || message.includes("search_public_products")) return new CatalogueError("database_function_unavailable");
  if (code === "42501" || message.toLowerCase().includes("permission")) return new CatalogueError("access_denied");
  if (message.toLowerCase().includes("failed to fetch") || message.toLowerCase().includes("network")) return new CatalogueError("supabase_api_unreachable");
  return new CatalogueError("catalogue_error");
}
