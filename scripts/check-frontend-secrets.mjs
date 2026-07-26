import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const dist = join(process.cwd(), "apps", "web", "dist");
const forbidden = ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "TELEGRAM_BOT_TOKEN", "APP_SESSION_SECRET", "TELEGRAM_WEBHOOK_SECRET"];

if (!existsSync(dist)) {
  console.error("apps/web/dist does not exist. Run npm run build first.");
  process.exit(1);
}

for (const file of walk(dist)) {
  const content = readFileSync(file, "utf8");
  for (const name of forbidden) {
    if (content.includes(name)) {
      console.error(`Forbidden server-only variable name found in built frontend: ${name}`);
      process.exit(1);
    }
  }
}

console.log("frontend secret scan ok");

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}
