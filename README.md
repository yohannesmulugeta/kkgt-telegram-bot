# KKGT Telegram Catalogue

Telegram bot and Mini App for KKGT Import Export agrochemical catalogue browsing, quotation/order requests, and agronomist support.

Phase 1: project skeleton and Supabase schema.  
Phase 2: Telegram bot foundation, Mini App initialization, secure Telegram customer authentication, and short-lived customer sessions.  
Phase 3: public approved-product catalogue, product detail pages, public search/filtering, product sharing, and approved-document signed downloads.
Phase 4: authenticated customer order requests, quotation requests, availability checks, enquiries, request history, idempotency, activity logging, and notification outbox records.
Phase 4.5: deterministic local environment loading, diagnostics, one-command local startup, Telegram tunnel startup, and a development-only content manager.

## Architecture

- `apps/web` - React/Vite Telegram Mini App shell
- `apps/bot` - grammY bot, webhook HTTP server, customer session API
- `packages/shared` - browser-safe schemas, languages, routes, DTOs, translations
- `supabase/migrations` - forward-only database migrations

Public catalogue reads stay in the browser with the Supabase publishable key and RLS. The bot backend is used where server-side secrets or customer ownership are required: Telegram sessions, approved private PDF signed URLs, order requests, customer enquiries, and request history.

Customer authentication and staff authentication are separate. Customers authenticate through verified Telegram Mini App `initData`; staff will later use Supabase Auth. Telegram customers are not converted into staff users.

## Customer Auth Flow

1. Telegram opens the Mini App.
2. The web app reads raw `initData` from Telegram.
3. The web app sends raw `initData` to `POST /api/telegram/session`.
4. The server validates the Telegram hash, `auth_date`, and user payload.
5. The server creates or updates the customer by numeric Telegram user ID.
6. The server returns a short-lived application JWT.
7. `GET /api/session/me` validates the bearer token and returns safe customer identity.

`initDataUnsafe` is display-only and is not trusted for identity.

## Environment

Copy `.env.example` to `.env` and set real values locally. Never prefix secrets with `VITE_`.

Server-only:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_WEBHOOK_SECRET`
- `TELEGRAM_MINI_APP_URL`
- `TELEGRAM_INIT_DATA_MAX_AGE_SECONDS`
- `APP_SESSION_SECRET`
- `APP_SESSION_TTL_SECONDS`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`
- `WEB_APP_ORIGIN`
- `ALLOWED_DEV_ORIGINS`
- `PORT`
- `NODE_ENV`

Frontend-safe:

- `VITE_API_BASE_URL`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_ENABLE_TELEGRAM_DEV_PREVIEW`

Phase 4 server-only:

- `ORDER_REQUEST_MAX_ITEMS`
- `ORDER_REQUEST_MAX_QUANTITY`
- `ORDER_SUBMISSION_RATE_LIMIT`
- `NOTIFICATION_MAX_ATTEMPTS`
- `NOTIFICATION_RETRY_DELAY_SECONDS`
- `TELEGRAM_SALES_NOTIFICATION_CHAT_IDS`
- `TELEGRAM_TECHNICAL_NOTIFICATION_CHAT_IDS`
- `TELEGRAM_SUPPORT_NOTIFICATION_CHAT_IDS`
- `DEFAULT_NOTIFICATION_CHAT_IDS`
- `ENABLE_LOCAL_CONTENT_MANAGER`
- `LOCAL_CONTENT_MANAGER_TOKEN`

## Bot Setup

Configure BotFather manually with the bot token, Mini App URL, and allowed domain. Then run:

```powershell
npm run setup:bot
```

The setup command is idempotent and configures commands, the menu button, and bot descriptions. It is not run during normal startup.

## Local Development

Run the web app:

```powershell
npm run dev:web
```

Run diagnostics:

```powershell
npm run doctor
```

Run the full local stack:

```powershell
npm run dev:all
```

Run temporary Telegram live testing through Cloudflare Quick Tunnels:

```powershell
npm run dev:telegram
```

Run the bot with long polling:

```powershell
npm run dev:bot
```

The production server uses webhook mode and does not call `bot.start()`:

```powershell
npm --workspace @kkgt/bot run start
```

Endpoints:

- `GET /health`
- `POST /telegram/webhook`
- `POST /api/telegram/session`
- `GET /api/session/me`
- `POST /api/customer/order-requests`
- `GET /api/customer/order-requests`
- `GET /api/customer/order-requests/:requestNumber`
- `POST /api/customer/questions`
- `GET /api/customer/questions`

## Security Notes

- No online payment or automatic sale confirmation exists.
- No automatic pesticide prescription exists.
- Public catalogue queries show approved, published, source-backed product records only.
- Product technical text is never generated or translated by the app.
- Missing product technical fields are hidden or shown as unavailable.
- Raw Telegram `initData`, hashes, bot token, session secret, and session tokens are never logged intentionally.
- Webhook requests must include Telegram's secret header.
- Authenticated browser routes use an explicit CORS allowlist.
- The session endpoint has a replaceable in-memory rate limiter.
- The in-memory limiter is single-instance only; use a distributed limiter before multi-instance production deployment.
- The frontend secret scan checks built assets for server-only variable names.

## Public Catalogue

Routes:

- `/` - catalogue home
- `/products` - product grid with search, category filter, sorting, and pagination
- `/products/:slug` - public product detail
- `/contact` - configured public contacts only
- `/request/:slug` - authenticated order, quotation, or availability request form
- `/ask/:slug` - authenticated product enquiry form
- `/contact/request-callback` - authenticated callback request form
- `/requests` - authenticated customer request history
- `/requests/:requestNumber` - authenticated customer request detail

Publication filtering is enforced by RLS and by the `search_public_products` database function. A product must be public, technically approved, approved by a user, have an approval date, have a last review date, and have an approved source document.

Search supports product name, active ingredient, formulation, category, crop, pest, weed, and disease through approved public records. Search input is trimmed and capped at 80 characters. Filters are only shown when backed by loaded approved data.

Product detail sections are rendered only when approved data exists. Approved uses are displayed as separate records; the UI does not combine, convert, or reinterpret application rates.

Product documents are stored in the private `product-documents` bucket. `GET /api/public/product-documents/:documentId/download` validates the document and product publication state, then returns a short-lived signed URL. Draft, rejected, unsupported, or unpublished-product documents return a generic not-found response.

Product sharing uses a clean public URL with no session token, Telegram `initData`, hash, or secret query values.

## Phase 4 Requests

Submitting requests requires a verified Telegram Mini App session and a short-lived KKGT customer JWT. Browsing, sharing, documents, and contact display still work outside Telegram, but order and enquiry submissions show the Telegram authentication-required state.

Order request intents are controlled values: `order`, `quotation`, and `availability_check`. A submitted request is stored with the existing `submitted` order status and is not a confirmed sale, payment request, stock reservation, or delivery guarantee.

Request numbers use the existing database sequence format `AGR-YYYY-00001`. Customer enquiries use `ENQ-YYYY-00001`. Both are generated in PostgreSQL.

Order submission is atomic through the server-only `create_customer_order_request` RPC. It validates the server-verified customer, public approved source-backed product, active pack size, idempotency key, Ethiopian telephone format, delivery address rules, quantity limits, and text limits before creating the order request, item, initial status history, activity log, and notification outbox row.

Customer enquiry submission uses the server-only `create_customer_question` RPC for product questions, callback requests, sales contact, quantity-help, and general questions. Quantity-help creates a human-review enquiry only; it does not calculate rates, coverage, pesticide suitability, or recommended quantities.

Idempotency keys are UUIDs associated with the authenticated customer. Retrying the same key returns the same request or enquiry and does not create duplicate rows. Different customers cannot retrieve each other's idempotent result.

Notifications are queued in `notifications` with `pending`, `sent`, or `failed` status, retry counters, `next_attempt_at`, and `last_error`. Phase 4 creates outbox rows; Telegram delivery/retry workers are deferred to later operational wiring.

Telephone values are normalized server-side to canonical Ethiopian `+251...` format. Do not log full telephone numbers, full addresses, notes, raw Telegram `initData`, bearer tokens, bot tokens, or session secrets.

More detail:

- [Order request workflow](docs/order-request-workflow.md)
- [Customer enquiry workflow](docs/customer-enquiry-workflow.md)
- [Notification configuration](docs/notification-configuration.md)
- [Local development setup](docs/local-development-setup.md)
- [Telegram live testing](docs/telegram-live-testing.md)
- [Local content manager](docs/local-content-manager.md)

## Local Content Manager

The route `/dev/content` is a development-only manual product-content tool. It requires `ENABLE_LOCAL_CONTENT_MANAGER=true`, `LOCAL_CONTENT_MANAGER_TOKEN`, `VITE_ENABLE_LOCAL_CONTENT_MANAGER=true`, and a local token entered by the user. It is not linked from customer navigation and is unavailable in production.

## Localization

Interface text supports `en`, `am`, and `om`. Product content comes only from database translations. Missing product translations are not machine-translated; the app falls back to approved English where available or hides the field.

## Checks

```powershell
npm install
npm run lint
npm run typecheck
npm run test:phase4
npm test
npm run build
npm run check:secrets
npm audit --audit-level=high
```

## Supabase Verification

Run a clean local reset after migration changes:

```powershell
supabase db reset
```

The Phase 4 verification path also checks RLS, idempotency indexes, RPC creation, request and question numbering, notification outbox rows, duplicate retry behavior, and Storage container health.

## Known Limitations

- Product Finder matching is not implemented.
- Admin dashboard, staff login, and staff status updates are not implemented.
- Notification worker delivery and retry processing are not implemented beyond outbox records.
- Online payment, checkout, stock reservation, warehouse release, delivery management, and invoices are not implemented.
- Attachments remain deferred; no insecure temporary upload exists.
- Contact output uses configured `contacts` rows only; no contact details are invented.
- Amharic and Afaan Oromoo interface translations are starter text and require human review.
- Product images currently render a neutral unavailable state unless approved image delivery is configured.
- No production product seed data is included.

## Product Data Preparation

Use [docs/product-data-template.md](docs/product-data-template.md) to prepare real product data. All technical fields must come from approved labels, leaflets, registration documents, or technical data sheets and pass KKGT technical review before publication.

## Phase 5 Handoff

Phase 5 should add staff authentication and a staff request-management workflow before any status update API, notification sender, attachment upload flow, inventory reservation, invoice, or delivery operation is exposed.
