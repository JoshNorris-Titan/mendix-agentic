#!/usr/bin/env node
// Pull recent Mendix Cloud runtime logs for one environment and print a digest. Read-only.
// Ported from Titan Time's check-logs/fetch-logs.ps1, moved from the Deploy API key (support ends
// 2027-02-01) to a personal access token with only the mx:deployment:read scope.
//
//   node fetch-logs.mjs --out <dir> [--env Production] [--days 2]
//                       [--app <Mendix Cloud project ID>] [--subdomain <v1 app id>] [--workspace <dir>]
//   node fetch-logs.mjs --out <dir> --offline     re-digest the .log files already in <dir>; no network
//
// Token and Deploy API calls: the suite's shared Mendix Cloud client (lib/mendix-cloud.mjs): MENDIX_PAT,
// sent only to Mendix's Deploy API hosts; never printed; never
// sent to the log download URL.
// The only HTTP verb this file sends is GET. It never deploys, restarts or changes anything, and
// it does not use Mendix's hosted deploy MCP server (that needs write scope).
//
// App: --subdomain (the v1 AppId), else --app / .claude/mendix-project.json cloud.appId /
// docs/environments.md "project ID" row (the v4 project ID), looked up to its subdomain.
// Exit codes: 0 ok, 1 error, 2 no token or no app.

import fs from "node:fs";
import path from "node:path";
import { projectSettings } from "../../../lib/settings.mjs";
import { createClient, readToken, resolveSubdomain, NO_TOKEN_MESSAGE } from "../../../lib/mendix-cloud.mjs";

const argv = process.argv.slice(2);
const opts = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) opts[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : true;
}
const fail = (msg, code = 1) => { console.log(msg); process.exit(code); };
if (typeof opts.out !== "string") fail("usage: fetch-logs.mjs --out <dir> [--env Production] [--days 2]", 1);
const workspace = path.resolve(typeof opts.workspace === "string" ? opts.workspace : process.env.CLAUDE_PROJECT_DIR || process.cwd());
const project = projectSettings(workspace);
const cloud = project.cloud;
const env = typeof opts.env === "string" ? opts.env : cloud.logEnvironment || cloud.environments.production || "Production";
const days = Math.max(1, Number(opts.days || 2));

const offline = opts.offline === true;
const TOKEN = offline ? null : readToken();
if (!offline && !TOKEN) fail(NO_TOKEN_MESSAGE, 2);

let client;
async function apiGet(url) {
  return client.get(url);
}

async function subdomain() {
  try {
    return await resolveSubdomain(client, workspace, project, { subdomain: opts.subdomain, app: opts.app });
  } catch (e) {
    if (e.code === "NO-APP") fail(e.message, 2);
    throw e;
  }
}

async function download() {
  client = createClient({ token: TOKEN });
  const sub = await subdomain();
  const base = `${V1}/apps/${encodeURIComponent(sub)}/environments/${encodeURIComponent(env)}`;
  fs.mkdirSync(opts.out, { recursive: true });

  console.log(`=== ${sub} / ${env} ===`);
  try {
    const e = await apiGet(base);
    console.log(`status=${e.Status} url=${e.Url} model=${e.ModelVersion} mendix=${e.MendixVersion}`);
    const p = await apiGet(`${base}/package`);
    console.log(`package=${p.Name}`);
  } catch (err) {
    console.log(`STATUS-ERR: ${err.message}`);
  }

  const files = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const f = path.join(opts.out, `${env}-${d}.log`);
    try {
      const { DownloadUrl } = await apiGet(`${base}/logs/${d}`);
      // The download URL is a pre-signed link on another host: no token goes with it.
      const r = await fetch(DownloadUrl, { method: "GET", signal: AbortSignal.timeout(300000) });
      if (!r.ok) throw new Error(`download HTTP ${r.status}`);
      fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
      files.push(f);
    } catch (err) {
      console.log(`LOG-ERR ${d} : ${err.message}`);
    }
  }
  return files;
}

let files = [];
if (offline) {
  if (!fs.existsSync(opts.out)) fail(`NO-FILES: ${path.resolve(opts.out)} does not exist.`, 1);
  files = fs.readdirSync(opts.out).filter((n) => n.endsWith(".log")).sort().map((n) => path.join(opts.out, n));
  console.log(`=== offline: ${files.length} file(s) in ${path.resolve(opts.out)} ===`);
} else {
  files = await download();
}

const lineRx = /^(?<ts>\d{4}-\d\d-\d\dT[\d:.]+) \[(?<src>[^\]]+)\]\s+(?<lvl>TRACE|DEBUG|INFO|WARNING|ERROR|CRITICAL) - (?<msg>.*)$/;
const groups = new Map();
for (const f of files) {
  const lines = fs.readFileSync(f, "utf8").split(/\r?\n/);
  const counts = {};
  console.log(`\n--- ${path.basename(f)}: ${lines.length} lines`);
  for (let n = 0; n < lines.length; n++) {
    const l = lines[n];
    if (/Mendix Runtime successfully started|M2EE: Runtime shutdown requested|java\.lang\.OutOfMemoryError/.test(l)) {
      console.log(`  LIFECYCLE ${l.slice(0, 170)}`);
    }
    const m = l.match(lineRx);
    if (!m) continue;
    const { ts, lvl } = m.groups;
    counts[lvl] = (counts[lvl] || 0) + 1;
    if (!["WARNING", "ERROR", "CRITICAL"].includes(lvl)) continue;
    // The line after an error is usually the exception message; keep it with the group.
    let detail = "";
    const next = lines[n + 1];
    if (next !== undefined && !/^\d{4}-\d\d-\d\dT/.test(next) && !/^\s+at |^--/.test(next)) detail = next.trim();
    let msg = m.groups.msg
      .replace(/session id '[^']+'/g, "session id '...'")
      .replace(/Anonymous_[0-9a-f-]+/g, "Anonymous_...")
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g, "<guid>");
    if (msg.length > 300) msg = msg.slice(0, 300) + "...";
    const k = `${lvl}|${msg}`;
    if (!groups.has(k)) groups.set(k, { lvl, msg, detail, count: 0, first: ts, last: ts });
    const g = groups.get(k);
    g.count++; g.last = ts;
    if (!g.detail && detail) g.detail = detail;
  }
  console.log(`  levels: ${Object.keys(counts).sort().map((k) => `${k}=${counts[k]}`).join(" ")}`);
}

const order = { CRITICAL: 0, ERROR: 1, WARNING: 2 };
console.log(`\n=== grouped WARNING / ERROR / CRITICAL (${env}, last ${days} day(s), UTC) ===`);
for (const g of [...groups.values()].sort((a, b) => order[a.lvl] - order[b.lvl] || b.count - a.count)) {
  console.log(`[${g.lvl}] x${g.count}  first=${g.first}  last=${g.last}`);
  console.log(`    ${g.msg}`);
  if (g.detail) console.log(`    > ${g.detail.slice(0, 300)}`);
}
console.log(`\nfiles: ${path.resolve(opts.out)}`);
