import { productPath, productSlugSchema } from "@kkgt/shared";

export function productShareUrl(origin: string, slug: string): string {
  const url = new URL(productPath(productSlugSchema.parse(slug)), origin);
  url.search = "";
  url.hash = "";
  return url.toString();
}

export function assertSafeSharedUrl(url: string): boolean {
  const parsed = new URL(url);
  return !parsed.searchParams.has("token")
    && !parsed.searchParams.has("initData")
    && !parsed.searchParams.has("hash")
    && !parsed.toString().includes("kkgt_session");
}

