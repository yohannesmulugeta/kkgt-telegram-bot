# Local Content Manager

The local content manager is a development-only tool, not the Phase 5 staff dashboard.

Route:

```text
http://127.0.0.1:5173/dev/content
```

It is enabled only when all are true:

- Root `.env`: `NODE_ENV=development`
- Root `.env`: `ENABLE_LOCAL_CONTENT_MANAGER=true`
- Root `.env`: `LOCAL_CONTENT_MANAGER_TOKEN=...`
- Web `.env.local`: `VITE_ENABLE_LOCAL_CONTENT_MANAGER=true`
- Not opened inside Telegram

The token is entered in the browser and stored in `sessionStorage` for the development session. It is never bundled into frontend code.

## Workflow

1. Open `/dev/content`.
2. Enter the local manager token.
3. Create a category.
4. Create a product.
5. Add English, Amharic, and Afaan Oromoo translations manually.
6. Add a pack size.
7. Upload a product image.
8. Upload a PDF document.
9. Select a real local profile as reviewer.
10. Create technical review information.
11. Validate readiness.
12. Publish the product.
13. Open `/products` and confirm it appears.

## Images

Supported:

- PNG
- JPEG
- WebP

The server validates MIME type, extension, and size, then writes to the private `product-images` bucket using a server-controlled path. If database insertion fails, the uploaded object is removed.

Only one primary image is kept per product.

## PDFs

Supported:

- PDF label
- PDF leaflet
- PDF technical data sheet

The server validates MIME type, extension, size, and the `%PDF` signature. Uploading a document does not automatically publish a product.

## Publication Readiness

The readiness check follows existing database guards:

- Category configured
- English translation available
- Active ingredient present
- Formulation present
- Active pack size exists
- Primary image exists
- Approved source document exists
- Technical review approved
- Approved-by user configured
- Approval and last-review dates configured

The publish action uses normal database rules and fails with missing requirements instead of bypassing guards.

## Export

Export local metadata before `supabase db reset`. The export excludes secrets, customer rows, request rows, telephone numbers, staff chat IDs, signed URLs, and storage file contents.
