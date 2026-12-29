#!/usr/bin/env node
// Park model documents the error check cannot clear right now, so an unattended run carries on
// instead of stopping. The stop hook (hooks/error-gate.mjs) does not block on a parked document;
// it reports parked documents to Josh instead, and a later clean ped_check_errors clears them.
//
//   node park.mjs <Module.Document> [more…] --reason "<why>"
//   node park.mjs --list
//
// Only documents the hooks already list as unchecked can be parked. The reason is required and
// should say what clears it: "checker stale (Check ID 23 repeated)", "waits on Sitting A6".
// Every parked document is re-checked in the final pass (new-mendix-project, Sitting B).
// Exit codes: 0 parked or listed; 2 nothing parked (unknown name, no reason, no workspace).
import fs from "node:fs";
import path from "node:path";

import { loadLedger, changeLedger, docKey } from "../../../hooks/lib.mjs";

function stop(code, msg) { console.log(msg); process.exit(code); }

function findWorkspace(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, ".claude", "mendix-project.json"))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

const args = process.argv.slice(2);
const ws = process.env.CLAUDE_PROJECT_DIR || findWorkspace(process.cwd());
if (!ws) stop(2, "NO WORKSPACE: run from a mendix-agentic workspace (no .claude/mendix-project.json found).");
const ledger = loadLedger(ws);
if (ledger.unread) stop(2, "CAN'T READ .claude/state/ledger.json: another program holds it. Nothing was parked; run this again.");
ledger.parked = ledger.parked || {};

if (args.includes("--list")) {
  const rows = Object.values(ledger.parked);
  if (!rows.length) stop(0, "PARKED    none");
  for (const p of rows) console.log(`PARKED    ${p.name} -- ${p.reason} (since ${p.at})`);
  process.exit(0);
}

const r = args.indexOf("--reason");
const reason = r >= 0 ? String(args[r + 1] || "").trim() : "";
const names = args.filter((a, i) => !a.startsWith("--") && i !== r + 1);
if (!names.length) stop(2, "USAGE: park.mjs <Module.Document> [more…] --reason \"<why>\" | --list");
if (!reason) stop(2, "NO REASON: --reason is required and should say what clears it.");

let parked, said;
try {
  changeLedger(ws, (l) => {
    parked = 0; said = []; l.parked ??= {};
    for (const n of names) {
      const k = docKey(n), p = l.pending[k];
      if (!p) { said.push(`NOT PENDING ${n} (only documents the hooks list as unchecked can be parked)`); continue; }
      l.parked[k] = { ...p, reason, at: new Date().toISOString() };
      delete l.pending[k];
      parked++;
      said.push(`PARKED    ${p.name} -- ${reason}`);
    }
    l.lastBlock = null;
  });
} catch (e) { stop(2, `CAN'T CHANGE .claude/state/ledger.json (${e.message}). Nothing was parked; run this again.`); }
console.log(said.join("\n"));
process.exit(parked ? 0 : 2);
