import { build } from "esbuild";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

await build({
  absWorkingDir: root,
  entryPoints: [resolve(root, "api-src/index.ts")],
  outfile: resolve(root, "api/index.js"),
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node22",
  define: { "import.meta.url": JSON.stringify("file:///var/task/apps/bot/src/config/env.ts") },
});
