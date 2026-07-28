import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";

export const root = process.cwd();
export const rootEnvPath = join(root, ".env");
export const webEnvPath = join(root, "apps", "web", ".env.local");

export function parseEnvFile(path) {
  if (!existsSync(path)) return {};
  const env = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index < 1) continue;
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    env[trimmed.slice(0, index).trim()] = value;
  }
  return env;
}

export function serverEnv(extra = {}) {
  return { ...parseEnvFile(rootEnvPath), ...process.env, ...extra };
}

export function webEnv(extra = {}) {
  return { ...parseEnvFile(webEnvPath), ...process.env, ...extra };
}

export function apiPort(env = serverEnv()) {
  return Number(env.PORT || 3000);
}

export async function reachable(url, timeoutMs = 2000) {
  return await new Promise((resolve) => {
    const client = url.startsWith("https:") ? https : http;
    const request = client.get(url, (response) => {
      response.resume();
      resolve(Boolean(response.statusCode && response.statusCode < 500));
    });
    request.setTimeout(timeoutMs, () => {
      request.destroy();
      resolve(false);
    });
    request.on("error", () => resolve(false));
  });
}

export function commandExists(command) {
  const result = spawnSync(process.platform === "win32" ? "where.exe" : "which", [command], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.split(/\r?\n/).find(Boolean) : "";
}

export function resolveCloudflared() {
  const fromPath = commandExists("cloudflared");
  if (fromPath) return fromPath.trim();
  const candidates = [
    join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Packages"),
    join(process.env.PROGRAMFILES || "C:\\Program Files", "cloudflared", "cloudflared.exe"),
    join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "cloudflared", "cloudflared.exe"),
  ];
  for (const candidate of candidates) {
    if (candidate.endsWith(".exe") && existsSync(candidate)) return candidate;
  }
  const wingetRoot = candidates[0];
  if (existsSync(wingetRoot)) {
    const found = findFile(wingetRoot, "cloudflared.exe", 4);
    if (found) return found;
  }
  return "";
}

function findFile(dir, name, depth) {
  if (depth < 0) return "";
  let entries = [];
  try {
    entries = spawnSync("cmd.exe", ["/c", "dir", "/b", dir], { encoding: "utf8" }).stdout.split(/\r?\n/).filter(Boolean);
  } catch {
    return "";
  }
  for (const entry of entries) {
    const path = resolve(dir, entry);
    if (entry.toLowerCase() === name) return path;
    if (!entry.includes(".")) {
      const found = findFile(path, name, depth - 1);
      if (found) return found;
    }
  }
  return "";
}

export function mask(value) {
  if (!value) return "no";
  if (value.length <= 8) return "yes";
  return `${value.slice(0, 4)}****${value.slice(-4)}`;
}

export function spawnManaged(command, args, options = {}) {
  if (process.platform === "win32" && command === "npm") {
    return spawn("cmd.exe", ["/d", "/c", command, ...args], { stdio: "inherit", ...options });
  }
  const child = spawn(command, args, { stdio: "inherit", ...options });
  return child;
}

export function printTable(rows) {
  const widths = [24, 10, 56];
  console.log(["Check", "Status", "Required action"].map((v, i) => v.padEnd(widths[i])).join(" "));
  console.log(widths.map((w) => "-".repeat(w)).join(" "));
  for (const row of rows) {
    console.log([row.check, row.status, row.action].map((v, i) => String(v).slice(0, widths[i]).padEnd(widths[i])).join(" "));
  }
}
