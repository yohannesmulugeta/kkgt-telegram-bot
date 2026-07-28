import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const localEnv = Object.fromEntries(
  readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1).replace(/^(['"])(.*)\1$/, "$2")];
    }),
);

const remoteUrl = process.env.REMOTE_SUPABASE_URL ?? process.argv[2];
const remoteKey = process.env.REMOTE_SUPABASE_SERVICE_ROLE_KEY ?? process.argv[3];
const localKey = localEnv.SUPABASE_SERVICE_ROLE_KEY ?? localEnv.SUPABASE_SECRET_KEY;
if (!remoteUrl || !remoteKey || !localEnv.SUPABASE_URL || !localKey) {
  throw new Error("Missing local or remote Supabase configuration");
}

const local = createClient(localEnv.SUPABASE_URL, localKey, { auth: { persistSession: false } });
const remote = createClient(remoteUrl, remoteKey, { auth: { persistSession: false } });

async function rows(client, table) {
  const { data, error } = await client.from(table).select("*");
  if (error) throw error;
  return data ?? [];
}

async function upsert(table, data) {
  if (!data.length) return;
  const { error } = await remote.from(table).upsert(data);
  if (error) throw error;
}

const source = Object.fromEntries(
  await Promise.all([
    "profiles",
    "categories",
    "category_translations",
    "products",
    "product_translations",
    "product_pack_sizes",
    "product_images",
    "product_documents",
    "product_approved_uses",
    "technical_reviews",
    "contacts",
  ].map(async (table) => [table, await rows(local, table)])),
);

const reviewerEmail = "catalogue-reviewer@kkgt.invalid";
const { data: users, error: usersError } = await remote.auth.admin.listUsers();
if (usersError) throw usersError;
let reviewer = users.users.find((user) => user.email === reviewerEmail);
if (!reviewer) {
  const { data, error } = await remote.auth.admin.createUser({
    email: reviewerEmail,
    password: randomBytes(32).toString("base64url"),
    email_confirm: true,
    user_metadata: { full_name: "KKGT Catalogue Reviewer" },
  });
  if (error) throw error;
  reviewer = data.user;
}

await upsert("profiles", [{
  id: reviewer.id,
  full_name: source.profiles[0]?.full_name ?? "KKGT Catalogue Reviewer",
  preferred_language: "en",
}]);
await upsert("categories", source.categories);
await upsert("category_translations", source.category_translations);

const staffFields = ["approved_by", "created_by", "updated_by", "uploaded_by", "reviewer_id"];
const remapStaff = (row) => Object.fromEntries(
  Object.entries(row).map(([key, value]) => [key, staffFields.includes(key) && value ? reviewer.id : value]),
);
const products = source.products.map((product) => ({
  ...remapStaff(product),
  approved_source_document_id: null,
  is_public: false,
}));

await upsert("products", products);
await upsert("product_translations", source.product_translations);
await upsert("product_pack_sizes", source.product_pack_sizes);
await upsert("product_images", source.product_images);
await upsert("product_documents", source.product_documents.map(remapStaff));
await upsert("product_approved_uses", source.product_approved_uses.map(remapStaff));
await upsert("technical_reviews", source.technical_reviews.map(remapStaff));
await upsert("contacts", source.contacts);
await upsert("products", source.products.map(remapStaff));

for (const [bucket, records] of [
  ["product-images", source.product_images],
  ["product-documents", source.product_documents],
]) {
  for (const record of records) {
    const { data, error } = await local.storage.from(bucket).download(record.storage_path);
    if (error) throw error;
    const upload = await remote.storage.from(bucket).upload(record.storage_path, data, {
      contentType: data.type || undefined,
      upsert: true,
    });
    if (upload.error) throw upload.error;
  }
}

console.log(JSON.stringify({
  products: source.products.length,
  images: source.product_images.length,
  documents: source.product_documents.length,
}));
