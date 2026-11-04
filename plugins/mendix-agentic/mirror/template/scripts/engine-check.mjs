#!/usr/bin/env node
// Refuses when one of the mirror's engine files was changed in this project (SPB-110).
//
// The engine (the components, data and flow runtime, the translator, these scripts) is the
// mendix-agentic suite's: the suite installs it and records each file's fingerprint in
// .mendix-agentic/engine.json. This compares the files with that record. It runs before every
// `npm run sync` (Gate 3's first step), and as `npm run engine:check`.
//
// A mirror the suite has not installed its engine in yet (no record) passes with a note.
// Fingerprints ignore line endings; the suite's mirror/engine.mjs uses the same rule.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MIRROR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RECORD = path.join(MIRROR, ".mendix-agentic", "engine.json");

function fingerprint(file) {
  let buf;
  try { buf = fs.readFileSync(file); } catch { return null; }
  const data = buf.includes(0) ? buf : Buffer.from(buf.toString("utf8").replace(/\r\n/g, "\n"), "utf8");
  return crypto.createHash("sha256").update(data).digest("hex");
}

let record;
try { record = JSON.parse(fs.readFileSync(RECORD, "utf8")); } catch {
  console.log("engine-check: not managed by the suite yet (no .mendix-agentic/engine.json)");
  process.exit(0);
}
const changed = [];
for (const [p, fp] of Object.entries(record.files ?? {})) {
  const now = fingerprint(path.join(MIRROR, p));
  if (now !== fp) changed.push(`${p} (${now == null ? "deleted" : "edited"})`);
}
// The scripts that run this check (package.json is the app's own, but these belong to the suite).
let scripts = {};
try { scripts = JSON.parse(fs.readFileSync(path.join(MIRROR, "package.json"), "utf8")).scripts ?? {}; } catch { /* unreadable: every guard script then counts as deleted */ }
for (const [k, cmd] of Object.entries(record.scripts ?? {})) {
  if (scripts[k] !== cmd) changed.push(`package.json#scripts.${k} (${scripts[k] == null ? "deleted" : "edited"})`);
}
if (!changed.length) {
  console.log(`engine-check: OK, mendix-agentic ${record.version}, ${Object.keys(record.files ?? {}).length} engine files unchanged`);
  process.exit(0);
}
console.error(`engine-check: REFUSED, the mirror's engine was changed in this project:\n${changed.map((c) => `  ${c}`).join("\n")}`);
console.error(
  "These files are the mendix-agentic suite's. Send the change to the suite (mirror/template), where every project " +
    "gets it, or move it into the project's own files (a behaviour override in src/flows/overrides/, a proposed page, " +
    "DIVERGENCES.md). Then restore the suite's file: the suite's mirror/engine.mjs upgrade --take-suite <path>.",
);
process.exit(1);
