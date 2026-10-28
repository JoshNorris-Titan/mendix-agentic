#!/usr/bin/env node
// deployment-summary: which build each Mendix Cloud environment runs. Read-only (GET only).
//
//   node builds.mjs [--app <Mendix Cloud project ID>] [--subdomain <v1 app id>] [--workspace <dir>]
//
// Prints one line per environment: Mode, Status, ModelVersion and the commit it was built from
// (the last part of ModelVersion). The token and the app are found exactly as check-logs finds
// them: MENDIX_PAT (only the mx:deployment:read scope), and .claude/mendix-project.json cloud.appId
// or cloud.subdomain. Exit codes: 0 ok, 1 error, 2 no token or no app.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const V1 = "https://deploy.mendix.com/api/1";
const V4 = "https://cloud.home.mendix.com/api/v4";
const API_HOSTS = new Set(["deploy.mendix.com", "cloud.home.mendix.com"]);

const argv = process.argv.slice(2);
const opts = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) opts[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
}
const fail = (msg, code = 1) => { console.log(msg); process.exit(code); };
const workspace = path.resolve(typeof opts.workspace === "string" ? opts.workspace : process.env.CLAUDE_PROJECT_DIR || process.cwd());
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
const cloud = (readJson(path.join(workspace, ".claude", "mendix-project.json")) || {}).cloud || {};

function token() {
  if (process.env.MENDIX_PAT) return process.env.MENDIX_PAT.trim();
  if (process.platform === "win32") {
    try {
      const out = execFileSync("reg", ["query", "HKCU\\Environment", "/v", "MENDIX_PAT"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      const m = out.match(/MENDIX_PAT\s+REG_\w+\s+(\S+)/);
      if (m) return m[1].trim();
    } catch { /* not set */ }
  }
  return null;
}
const TOKEN = token();
if (!TOKEN) fail("NO-TOKEN: MENDIX_PAT is not set (a personal access token with only the mx:deployment:read scope; see check-logs).", 2);

async function apiGet(url) {
  if (!API_HOSTS.has(new URL(url).hostname)) throw new Error("refused: not the Deploy API");
  const r = await fetch(url, { method: "GET", headers: { Authorization: `MxToken ${TOKEN}`, Accept: "application/json" }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function subdomain() {
  if (typeof opts.subdomain === "string") return opts.subdomain;
  if (cloud.subdomain) return cloud.subdomain;
  const id = typeof opts.app === "string" ? opts.app : cloud.appId;
  if (!id) fail("NO-APP: pass --subdomain or --app, or fill cloud.appId in .claude/mendix-project.json.", 2);
  const app = await apiGet(`${V4}/apps/${encodeURIComponent(id)}`);
  if (!app.subdomain) fail("NO-APP: the Deploy API returned no subdomain for that project ID.", 2);
  return app.subdomain;
}

try {
  const sub = await subdomain();
  const envs = await apiGet(`${V1}/apps/${encodeURIComponent(sub)}/environments`);
  console.log(`=== ${sub} ===`);
  for (const e of envs) {
    const commit = String(e.ModelVersion || "").split(".").pop();
    console.log(`${e.Mode.padEnd(12)} ${String(e.Status).padEnd(8)} ${String(e.ModelVersion).padEnd(20)} commit=${commit}`);
  }
} catch (err) {
  fail(`ERROR: ${err.message}`);
}
