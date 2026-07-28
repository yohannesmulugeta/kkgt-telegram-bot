import type { SupabaseClient } from "@supabase/supabase-js";

const allowedTypes = new Set(["label", "leaflet", "technical_data_sheet"]);

type DocumentRow = {
  id: string;
  title: string;
  document_type: string;
  storage_path: string;
  review_status: string;
  approved_at: string | null;
  product_id: string;
  products: {
    id: string;
    is_public: boolean;
    technical_review_status: string;
    approved_by: string | null;
    approved_at: string | null;
    last_reviewed_at: string | null;
    approved_source_document_id: string | null;
  } | null;
};

type ImageRow = {
  id: string;
  storage_path: string;
  alt_text: string | null;
  products: {
    id: string;
    is_public: boolean;
    technical_review_status: string;
    approved_by: string | null;
    approved_at: string | null;
    last_reviewed_at: string | null;
    approved_source_document_id: string | null;
  } | null;
};

export async function createPublicDocumentDownload(supabase: SupabaseClient, documentId: string, ttlSeconds: number) {
  const { data, error } = await supabase
    .from("product_documents")
    .select(`
      id, title, document_type, storage_path, review_status, approved_at, product_id,
      products!product_documents_product_id_fkey(id, is_public, technical_review_status, approved_by, approved_at, last_reviewed_at, approved_source_document_id)
    `)
    .eq("id", documentId)
    .maybeSingle<DocumentRow>();

  if (error || !data || !isDownloadable(data)) throw new Error("not_found");

  const { data: signed, error: signedError } = await supabase.storage
    .from("product-documents")
    .createSignedUrl(data.storage_path, ttlSeconds, { download: data.title });

  if (signedError || !signed?.signedUrl) throw new Error("not_found");

  return {
    url: signed.signedUrl,
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    title: data.title,
    documentType: data.document_type,
  };
}

export function isDownloadable(document: DocumentRow): boolean {
  const product = document.products;
  return Boolean(
    allowedTypes.has(document.document_type)
      && document.review_status === "approved"
      && document.approved_at
      && document.storage_path
      && product?.is_public
      && product.technical_review_status === "approved"
      && product.approved_by
      && product.approved_at
      && product.last_reviewed_at
      && product.approved_source_document_id,
  );
}

export async function createPublicImageDownload(supabase: SupabaseClient, imageId: string, ttlSeconds: number) {
  const { data, error } = await supabase
    .from("product_images")
    .select(`
      id, storage_path, alt_text,
      products(id, is_public, technical_review_status, approved_by, approved_at, last_reviewed_at, approved_source_document_id)
    `)
    .eq("id", imageId)
    .maybeSingle<ImageRow>();

  if (error || !data || !isProductPublished(data.products) || !data.storage_path) throw new Error("not_found");

  const { data: signed, error: signedError } = await supabase.storage
    .from("product-images")
    .createSignedUrl(data.storage_path, ttlSeconds);

  if (signedError || !signed?.signedUrl) throw new Error("not_found");

  return {
    url: signed.signedUrl,
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    altText: data.alt_text ?? undefined,
  };
}

function isProductPublished(product: ImageRow["products"]) {
  return Boolean(
    product?.is_public
      && product.technical_review_status === "approved"
      && product.approved_by
      && product.approved_at
      && product.last_reviewed_at
      && product.approved_source_document_id,
  );
}
