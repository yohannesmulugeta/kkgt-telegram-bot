import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { phase4Path, productPath } from "@kkgt/shared";
import { isPublicProductRecord, trimSearch, visibleFilterGroups } from "./publication";
import { assertSafeSharedUrl, productShareUrl } from "./share";

const approved = {
  is_public: true,
  technical_review_status: "approved",
  approved_source_document_id: "00000000-0000-4000-8000-000000000001",
  approved_at: "2026-01-01T00:00:00Z",
  last_reviewed_at: "2026-01-02T00:00:00Z",
};

describe("public catalogue publication guards", () => {
  it("returns approved public products", () => {
    expect(isPublicProductRecord(approved)).toBe(true);
  });

  it("excludes draft products", () => {
    expect(isPublicProductRecord({ ...approved, technical_review_status: "draft" })).toBe(false);
  });

  it("excludes rejected products", () => {
    expect(isPublicProductRecord({ ...approved, technical_review_status: "rejected" })).toBe(false);
  });

  it("excludes inactive/unpublished products", () => {
    expect(isPublicProductRecord({ ...approved, is_public: false })).toBe(false);
  });

  it("excludes unreviewed products", () => {
    expect(isPublicProductRecord({ ...approved, last_reviewed_at: null })).toBe(false);
  });

  it("excludes products without approved source document", () => {
    expect(isPublicProductRecord({ ...approved, approved_source_document_id: null })).toBe(false);
  });
});

describe("catalogue search and filters", () => {
  it("trims whitespace", () => {
    expect(trimSearch("  glyphosate  ")).toBe("glyphosate");
  });

  it("rejects excessive search length", () => {
    expect(() => trimSearch("x".repeat(81))).toThrow("search_too_long");
  });

  it("allows empty search to become undefined", () => {
    expect(trimSearch("   ")).toBeUndefined();
  });

  it("handles special characters as plain input", () => {
    expect(trimSearch("50% WP")).toBe("50% WP");
  });

  it("does not show empty filter groups", () => {
    expect(visibleFilterGroups({ category: ["herbicide"], crop: [], disease: [] })).toEqual(["category"]);
  });
});

describe("routes and sharing", () => {
  it("generates product slug routes", () => {
    expect(productPath("approved-product")).toBe("/products/approved-product");
  });

  it("rejects unsafe slugs", () => {
    expect(() => productPath("../secret")).toThrow();
  });

  it("creates clean shared URLs", () => {
    const url = productShareUrl("https://mini.example?token=no", "approved-product");
    expect(url).toBe("https://mini.example/products/approved-product");
  });

  it("shared URL contains no session token", () => {
    expect(assertSafeSharedUrl(productShareUrl("https://mini.example", "approved-product"))).toBe(true);
  });

  it("unsafe shared URL with initData is detected", () => {
    expect(assertSafeSharedUrl("https://mini.example/products/a?initData=secret")).toBe(false);
  });

  it("phase 4 placeholder preserves safe product slug only", () => {
    expect(phase4Path("approved-product")).toBe("/phase-4?product=approved-product");
  });
});

describe("phase 3 migration", () => {
  const sql = readFileSync("supabase/migrations/20260726200216_phase3_public_catalogue_search.sql", "utf8");

  it("uses security invoker for public search", () => {
    expect(sql).toContain("security invoker");
  });

  it("keeps publication filtering in public search", () => {
    expect(sql).toContain("p.is_public");
    expect(sql).toContain("p.technical_review_status = 'approved'");
    expect(sql).toContain("source_doc.review_status = 'approved'");
  });

  it("searches approved crop, pest, weed and disease relationships", () => {
    expect(sql).toContain("public.crops");
    expect(sql).toContain("public.pests");
    expect(sql).toContain("public.weeds");
    expect(sql).toContain("public.diseases");
  });

  it("limits page size", () => {
    expect(sql).toContain("limit least(greatest(coalesce(p_limit, 12), 1), 50)");
  });
});

