import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { apiPort, mask, parseEnvFile, printTable, reachable, resolveCloudflared, rootEnvPath, serverEnv, webEnv, webEnvPath } from "./lib/dev-utils.mjs";

const env = serverEnv();
const frontendEnv = webEnv();
const rows = [];

function add(check, ok, action = "") {
  rows.push({ check, status: ok ? "ok" : "fail", action: ok ? "" : action });
}

add("Node >=22", Number(process.versions.node.split(".")[0]) >= 22, "Install Node.js 22 or newer");
add("npm", run("npm", "--version").status === 0, "Install npm");
add("Docker CLI", run("docker", "--version").status === 0, "Install Docker Desktop");
add("Docker daemon", run("docker", "info", { stdio: "ignore" }).status === 0, "Start Docker Desktop");
add("Supabase CLI", run("supabase", "--version").status === 0, "Install Supabase CLI");
add("Supabase API", await reachable("http://127.0.0.1:54321/rest/v1/"), "Run npm run db:start");
add("Supabase Studio", await reachable("http://127.0.0.1:54323/"), "Run npm run db:start");
add("Root .env", existsSync(rootEnvPath), "Create .env from .env.example");
add("Web .env.local", existsSync(webEnvPath), "Create apps/web/.env.local from apps/web/.env.example");

for (const key of ["SUPABASE_URL", "TELEGRAM_BOT_TOKEN", "TELEGRAM_MINI_APP_URL", "APP_SESSION_SECRET", "WEB_APP_ORIGIN"]) {
  add(`Server ${key}`, Boolean(env[key]), `Set ${key} in root .env`);
}
add("Server Supabase key", Boolean(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY), "Set server Supabase key in root .env");
for (const key of ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_API_BASE_URL"]) {
  add(`Frontend ${key}`, Boolean(frontendEnv[key]), `Set ${key} in apps/web/.env.local`);
}

add("API health", await reachable(`http://127.0.0.1:${apiPort(env)}/health`), "Run npm run dev:bot or npm run dev:all");
add("Frontend", await reachable("http://127.0.0.1:5173/"), "Run npm run dev:web or npm run dev:all");
add("Cloudflared", Boolean(resolveCloudflared()), "Install with winget or refresh PATH");
add("Bot token configured", Boolean(env.TELEGRAM_BOT_TOKEN), "Set TELEGRAM_BOT_TOKEN");
add("Mini App URL", Boolean(env.TELEGRAM_MINI_APP_URL), "Set TELEGRAM_MINI_APP_URL");
add("Product image bucket", await bucketExists("product-images"), "Run supabase db reset");
add("Product document bucket", await bucketExists("product-documents"), "Run supabase db reset");

printTable(rows);
console.log(`\nMasked frontend key: ${mask(frontendEnv.VITE_SUPABASE_PUBLISHABLE_KEY)}`);
process.exit(rows.some((row) => row.status === "fail") ? 1 : 0);

async function bucketExists(id) {
  const local = run("docker", "exec", "supabase_db_kkgt_telegram_bot", "psql", "-U", "postgres", "-d", "postgres", "-Atc", `select count(*) from storage.buckets where id='${id.replaceAll("'", "''")}'`);
  if (local.status === 0) return local.stdout.trim() === "1";
  const url = env.SUPABASE_URL || "http://127.0.0.1:54321";
  const key = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return false;
  try {
    const response = await fetch(`${url}/storage/v1/bucket/${id}`, { headers: { apikey: key, authorization: `Bearer ${key}` } });
    return response.ok;
  } catch {
    return false;
  }
}

function run(command, ...args) {
  const options = typeof args.at(-1) === "object" && !Array.isArray(args.at(-1)) ? args.pop() : {};
  if (process.platform === "win32" && ["npm", "supabase"].includes(command)) {
    return spawnSync("cmd.exe", ["/d", "/c", command, ...args], { encoding: "utf8", ...options });
  }
  return spawnSync(command, args, { encoding: "utf8", ...options });
}
