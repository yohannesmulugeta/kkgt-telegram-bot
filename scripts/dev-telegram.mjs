import { spawn } from "node:child_process";
import { resolveCloudflared, serverEnv, spawnManaged } from "./lib/dev-utils.mjs";

const cloudflared = resolveCloudflared();
const env = serverEnv();
if (!cloudflared) {
  console.error("cloudflared not found. Install it with winget or restart PowerShell so PATH refreshes.");
  process.exit(1);
}
if (!env.TELEGRAM_BOT_TOKEN) {
  console.error("TELEGRAM_BOT_TOKEN is missing in root .env");
  process.exit(1);
}

const children = [];
const web = spawnManaged("npm", ["--workspace", "@kkgt/web", "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173"], {
  env: { ...process.env, VITE_API_BASE_URL: "" },
});
children.push(web);
const webUrl = await tunnel("http://127.0.0.1:5173");

children.push(spawnManaged("npm", ["--workspace", "@kkgt/bot", "run", "start"], {
  env: {
    ...process.env,
    TELEGRAM_MINI_APP_URL: webUrl,
    WEB_APP_ORIGIN: webUrl,
    ALLOWED_DEV_ORIGINS: `http://127.0.0.1:5173,http://localhost:5173,${webUrl}`,
  },
}));

children.push(spawnManaged("npm", ["--workspace", "@kkgt/bot", "run", "setup"], {
  env: { ...process.env, TELEGRAM_MINI_APP_URL: webUrl, WEB_APP_ORIGIN: webUrl },
}));

console.log(`Local frontend: http://127.0.0.1:5173`);
console.log(`Public Mini App URL: ${webUrl}`);
console.log(`Supabase Studio: http://127.0.0.1:54323`);

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
function stop() {
  for (const child of children) child.kill("SIGINT");
  process.exit(0);
}

async function tunnel(target) {
  const child = spawn(cloudflared, ["tunnel", "--url", target], { shell: false });
  children.push(child);
  return await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Tunnel failed for ${target}`)), 30000);
    child.stderr.on("data", onData);
    child.stdout.on("data", onData);
    child.on("exit", () => reject(new Error(`Tunnel exited for ${target}`)));
    function onData(chunk) {
      const text = chunk.toString();
      const match = text.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/i);
      if (match) {
        clearTimeout(timeout);
        resolve(match[0]);
      }
    }
  });
}
