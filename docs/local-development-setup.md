# Local Development Setup

## 1. Create Environment Files

Copy `.env.example` to `.env` at the repository root and fill server-only values. Do not prefix secrets with `VITE_`.

Copy `apps/web/.env.example` to `apps/web/.env.local` and fill only frontend-safe values:

- `VITE_API_BASE_URL`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_ENABLE_TELEGRAM_DEV_PREVIEW`
- `VITE_ENABLE_LOCAL_CONTENT_MANAGER`

Restart Vite after changing any `VITE_` variable.

## 2. Run Diagnostics

```powershell
npm run doctor
```

The doctor checks Node, npm, Docker, Supabase, `.env`, `apps/web/.env.local`, API health, frontend health, Cloudflared, and storage buckets. It masks configured keys and never prints full secrets.

## 3. Start Local Services

```powershell
npm run dev:all
```

URLs:

- Frontend: `http://127.0.0.1:5173`
- API: `http://127.0.0.1:3000`
- Health: `http://127.0.0.1:3000/health`
- Supabase Studio: `http://127.0.0.1:54323`

Use this health check when needed:

```powershell
npm run health
```

## 4. Common Fixes

If the catalogue says the frontend Supabase configuration is missing, create `apps/web/.env.local` and restart Vite.

If `setup:bot` reports missing variables, fill root `.env`. In development it lists missing variable names, not values.

If PowerShell cannot find `cloudflared` after Winget install, use `npm run dev:telegram`; the resolver checks PATH and common Winget install locations.

## 5. Supabase Reset

```powershell
supabase db reset
```

This removes manually entered local records. Export local content first from `/dev/content` when needed.
