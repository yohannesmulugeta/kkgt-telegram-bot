import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, normalize } from "node:path";

const root = process.cwd();
const forbiddenSecrets = ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "TELEGRAM_BOT_TOKEN", "APP_SESSION_SECRET"];
const failures = [];

for (const file of walk(join(root, "apps", "web", "src"))) {
  const content = readFileSync(file, "utf8");
  for (const name of forbiddenSecrets) {
    if (content.includes(name)) failures.push(`${file}: server-only env name ${name}`);
  }
  if (content.includes("window.Telegram") && !normalize(file).includes(normalize(join("lib", "telegram", "telegram.ts")))) {
    failures.push(`${file}: use Telegram adapter instead of window.Telegram`);
  }
}

const serverFile = join(root, "apps", "bot", "src", "server.ts");
if (existsSync(serverFile) && readFileSync(serverFile, "utf8").includes(".start(")) {
  failures.push(`${serverFile}: webhook server must not start long polling`);
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("lint ok");

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}
