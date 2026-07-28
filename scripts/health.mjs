import { apiPort, reachable, serverEnv, webEnv } from "./lib/dev-utils.mjs";

const env = serverEnv();
const frontendEnv = webEnv();
const checks = [
  [`API health http://127.0.0.1:${apiPort(env)}/health`, await reachable(`http://127.0.0.1:${apiPort(env)}/health`)],
  [`Supabase REST ${env.SUPABASE_URL || "http://127.0.0.1:54321"}/rest/v1/`, await reachable(`${env.SUPABASE_URL || "http://127.0.0.1:54321"}/rest/v1/`)],
  [`Frontend ${frontendEnv.VITE_PUBLIC_WEB_ORIGIN || "http://127.0.0.1:5173"}`, await reachable(frontendEnv.VITE_PUBLIC_WEB_ORIGIN || "http://127.0.0.1:5173")],
];
for (const [label, ok] of checks) console.log(`${ok ? "ok" : "fail"} ${label}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
