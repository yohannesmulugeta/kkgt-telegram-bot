import { describe, expect, it } from "vitest";
import { isDownloadable } from "./product-documents";

const approvedDocument = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Approved leaflet",
  document_type: "leaflet",
  storage_path: "products/leaflet.pdf",
  review_status: "approved",
  approved_at: "2026-01-01T00:00:00Z",
  product_id: "00000000-0000-4000-8000-000000000002",
  products: {
    id: "00000000-0000-4000-8000-000000000002",
    is_public: true,
    technical_review_status: "approved",
    approved_by: "00000000-0000-4000-8000-000000000003",
    approved_at: "2026-01-01T00:00:00Z",
    last_reviewed_at: "2026-01-02T00:00:00Z",
    approved_source_document_id: "00000000-0000-4000-8000-000000000001",
  },
};

describe("public product document downloads", () => {
  it("allows approved documents for public products", () => {
    expect(isDownloadable(approvedDocument)).toBe(true);
  });

  it("rejects draft documents", () => {
    expect(isDownloadable({ ...approvedDocument, review_status: "draft" })).toBe(false);
  });

  it("rejects rejected documents", () => {
    expect(isDownloadable({ ...approvedDocument, review_status: "rejected" })).toBe(false);
  });

  it("rejects documents for unpublished products", () => {
    expect(isDownloadable({ ...approvedDocument, products: { ...approvedDocument.products, is_public: false } })).toBe(false);
  });

  it("rejects unsupported document type", () => {
    expect(isDownloadable({ ...approvedDocument, document_type: "other" })).toBe(false);
  });
});
