import { spawnSync } from "node:child_process";
import { apiPort, spawnManaged, serverEnv } from "./lib/dev-utils.mjs";

const env = serverEnv();
if (spawnSync("docker", ["info"], { shell: true, stdio: "ignore" }).status !== 0) {
  console.error("Docker daemon is not running. Start Docker Desktop.");
  process.exit(1);
}

if (spawnSync("supabase", ["status"], { shell: true, stdio: "ignore" }).status !== 0) {
  spawnSync("supabase", ["start"], { shell: true, stdio: "inherit" });
}

const children = [
  spawnManaged("npm", ["--workspace", "@kkgt/bot", "run", "start"]),
  spawnManaged("npm", ["--workspace", "@kkgt/web", "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173"]),
];

console.log(`Frontend: http://127.0.0.1:5173`);
console.log(`API: http://127.0.0.1:${apiPort(env)}`);
console.log(`Health: http://127.0.0.1:${apiPort(env)}/health`);
console.log(`Supabase Studio: http://127.0.0.1:54323`);

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
function stop() {
  for (const child of children) child.kill("SIGINT");
  process.exit(0);
}
