#!/usr/bin/env node
// Writes a release runbook page from a runbook data file (JSON) and the template next to this
// skill. The page is a local .html file; open it with Start-Process. Shape of the data file:
// reference/runbook-data.md.
//
//   node write-runbook.mjs <runbook.json> <out.html>
//
// Text fields are escaped. "detail", "callouts", "open" and "checked" may use only these tags,
// without attributes: code, strong, b, em, ul, li, br. Anything else is escaped.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [dataPath, outPath] = process.argv.slice(2);
if (!dataPath || !outPath) {
  console.error("Usage: node write-runbook.mjs <runbook.json> <out.html>");
  process.exit(1);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const template = fs.readFileSync(path.join(here, "..", "templates", "runbook.html"), "utf8");
const data = JSON.parse(fs.readFileSync(dataPath, "utf8"));

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ALLOWED = /&lt;(\/?)(code|strong|b|em|ul|li|br)\s*\/?&gt;/g;
const safe = (s) => esc(s).replace(ALLOWED, "<$1$2>");

const errors = [];
const need = (cond, msg) => { if (!cond) errors.push(msg); };
need(typeof data.app === "string" && data.app, "app: the app's name");
need(Array.isArray(data.envs) && data.envs.length >= 1 && data.envs.length <= 3, "envs: 1 to 3 environments, each {key, label}");
need(Array.isArray(data.phases) && data.phases.length, "phases: at least one phase");
const keys = new Set((data.envs || []).map((e) => e.key));
const ids = new Set();
for (const ph of data.phases || []) {
  need(ph.title && Array.isArray(ph.steps), `phase ${ph.n}: title and steps`);
  for (const s of ph.steps || []) {
    need(s.id && !ids.has(s.id), `step id missing or repeated: ${s.id}`);
    ids.add(s.id);
    need(typeof s.env === "string" && [...s.env].every((k) => keys.has(k)), `step ${s.id}: env must use only the keys ${[...keys].join("")}`);
    need(s.title, `step ${s.id}: title`);
  }
}
if (errors.length) {
  console.error("Runbook data is not valid:\n- " + errors.join("\n- "));
  process.exit(1);
}

const clean = {
  app: esc(data.app),
  eyebrow: esc(data.eyebrow || "Mendix Cloud release"),
  lede: safe(data.lede || "Everything to configure, migrate and check when shipping the work done since the last production deploy. Each step has its own tick per environment. Work through the first environment before production."),
  range: (data.range || []).map((r) => ({ k: esc(r.k), v: esc(r.v) })),
  envs: data.envs.map((e) => ({ key: esc(e.key), label: esc(e.label), name: esc(e.name || e.label) })),
  callouts: (data.callouts || []).map(safe),
  phases: data.phases.map((ph) => ({
    n: esc(ph.n), title: esc(ph.title), when: esc(ph.when || ""),
    steps: ph.steps.map((s) => ({
      id: esc(s.id), env: s.env, title: esc(s.title), detail: safe(s.detail || ""), ev: esc(s.ev || ""),
      tags: (s.tags || []).map(([k, t]) => [["crit", "warn", "ok", "where", ""].includes(k) ? k : "", esc(t)]),
    })),
  })),
  open: (data.open || []).map(safe),
  checked: (data.checked || []).map(safe),
  footer: safe(data.footer || ""),
  storageKey: esc(data.storageKey || `${data.app}-runbook-${(data.range || []).map((r) => r.v).join("-")}`).replace(/\s+/g, "-"),
};

const json = JSON.stringify(clean).replace(/</g, "\\u003c");
const out = template
  .replace("/*RUNBOOK_DATA*/null", json)
  .replace("<title>Release Runbook</title>", `<title>${clean.app} Release Runbook</title>`);
fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, out);
console.log(`runbook written: ${path.resolve(outPath)}`);
