import { z } from "zod";

export const miniAppRoutes = ["/", "/products", "/finder", "/requests", "/contact", "/phase-4"] as const;
export type MiniAppRoute = (typeof miniAppRoutes)[number];

export const miniAppRouteSchema = z.enum(miniAppRoutes);
export const productSlugSchema = z.string().trim().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const allowedQueryParams = new Set(["lang", "product"]);

export function buildMiniAppUrl(baseUrl: string, route: MiniAppRoute = "/", params: Record<string, string> = {}): string {
  const url = new URL(baseUrl);
  url.hash = "";
  url.pathname = route;
  url.search = "";

  for (const [key, value] of Object.entries(params)) {
    if (allowedQueryParams.has(key) && value) {
      url.searchParams.set(key, value);
    }
  }

  return url.toString();
}

export function assertMiniAppRoute(route: string): MiniAppRoute {
  return miniAppRouteSchema.parse(route);
}

export function productPath(slug: string): string {
  return `/products/${productSlugSchema.parse(slug)}`;
}

export function phase4Path(productSlug?: string): string {
  const query = productSlug ? `?product=${encodeURIComponent(productSlugSchema.parse(productSlug))}` : "";
  return `/phase-4${query}`;
}
