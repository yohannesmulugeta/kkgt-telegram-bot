# KKGT Telegram Catalogue

Telegram bot and Mini App for KKGT Import Export agrochemical catalogue browsing, quotation/order requests, and agronomist support.

Phase 1: project skeleton and Supabase schema.  
Phase 2: Telegram bot foundation, Mini App initialization, secure Telegram customer authentication, and short-lived customer sessions.  
Phase 3: public approved-product catalogue, product detail pages, public search/filtering, product sharing, and approved-document signed downloads.

## Architecture

- `apps/web` - React/Vite Telegram Mini App shell
- `apps/bot` - grammY bot, webhook HTTP server, customer session API
- `packages/shared` - browser-safe schemas, languages, routes, DTOs, translations
- `supabase/migrations` - forward-only database migrations

Phase 3 keeps public catalogue reads in the browser with the Supabase publishable key and RLS. The bot backend is used only where server-side secrets are required, currently approved private PDF document signed URLs.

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
- `/phase-4` - placeholder for request actions

Publication filtering is enforced by RLS and by the `search_public_products` database function. A product must be public, technically approved, approved by a user, have an approval date, have a last review date, and have an approved source document.

Search supports product name, active ingredient, formulation, category, crop, pest, weed, and disease through approved public records. Search input is trimmed and capped at 80 characters. Filters are only shown when backed by loaded approved data.

Product detail sections are rendered only when approved data exists. Approved uses are displayed as separate records; the UI does not combine, convert, or reinterpret application rates.

Product documents are stored in the private `product-documents` bucket. `GET /api/public/product-documents/:documentId/download` validates the document and product publication state, then returns a short-lived signed URL. Draft, rejected, unsupported, or unpublished-product documents return a generic not-found response.

Product sharing uses a clean public URL with no session token, Telegram `initData`, hash, or secret query values.

## Localization

Interface text supports `en`, `am`, and `om`. Product content comes only from database translations. Missing product translations are not machine-translated; the app falls back to approved English where available or hides the field.

## Checks

```powershell
npm install
npm run lint
npm run typecheck
npm test
npm run build
npm run check:secrets
npm audit --audit-level=high
```

## Supabase Verification

Phase 1 database execution verification is still pending until Docker Desktop is available.

After Docker Desktop is running:

```powershell
supabase db reset
```

That command should execute both migrations from a clean local database.

Current local status: `supabase start` applied migrations but failed because `supabase_storage_kkgt_telegram_bot` was unhealthy. Do not treat Storage or clean reset verification as complete until this command succeeds.

## Known Limitations

- Order requests are not implemented in Phase 3.
- Product Finder matching is not implemented in Phase 3.
- Admin dashboard and staff login are not implemented in Phase 3.
- Contact output uses configured `contacts` rows only; no contact details are invented.
- Amharic and Afaan Oromoo interface translations are starter text and require human review.
- Product images currently render a neutral unavailable state unless approved image delivery is configured.
- No production product seed data is included.

## Product Data Preparation

Use [docs/product-data-template.md](docs/product-data-template.md) to prepare real product data. All technical fields must come from approved labels, leaflets, registration documents, or technical data sheets and pass KKGT technical review before publication.

## Phase 3 Handoff

Phase 4 should implement order-request and enquiry submission. Keep the Phase 3 action routes as placeholders until the Phase 4 forms, validation, duplicate protection, activity logging, and Telegram notifications are implemented.
