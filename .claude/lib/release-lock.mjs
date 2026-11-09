#!/usr/bin/env node
// The release lock (studio-agentic SAG-087; mendix-agentic SPB-262, copied from studio-agentic's .claude/lib/release-lock.mjs): while .claude/state/release.lock exists, the auto-push Stop hook commits nothing under
// plugins/, so a release in progress is never pushed as an "Auto-update".
//
//   node .claude/lib/release-lock.mjs start <X.Y.Z> [--minutes 120] [--pid <n>]   take it before bumping the version
//   node .claude/lib/release-lock.mjs end                                          remove it once the tag is pushed
//   node .claude/lib/release-lock.mjs show                                         print it
//
// The pid is the process that must stay alive for the lock to count: --pid, else the nearest ancestor that is Claude
// Code (claude.exe, or a node running claude), else none (then only the expiry counts). A stale lock (expired, or its
// pid gone) still holds plugins/; the hook reports it, and `end` removes it.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const LOCK = path.join(ROOT, ".claude", "state", "release.lock");

function claudeAncestor() {
  if (process.platform !== "win32") return null;
  const ps = "Get-CimInstance Win32_Process | ForEach-Object { [pscustomobject]@{ p = $_.ProcessId; pp = $_.ParentProcessId; n = $_.Name; c = $_.CommandLine } } | ConvertTo-Json -Compress";
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", timeout: 60000, windowsHide: true });
  let rows;
  try { rows = JSON.parse(r.stdout || "[]"); } catch { return null; }
  const byPid = new Map((Array.isArray(rows) ? rows : [rows]).map((x) => [x.p, x]));
  let cur = byPid.get(process.pid);
  for (let i = 0; cur && i < 30; i++) {
    cur = byPid.get(cur.pp);
    if (cur && (/^claude(\.exe)?$/i.test(cur.n || "") || (/^node(\.exe)?$/i.test(cur.n || "") && /claude/i.test(cur.c || "")))) return cur.p;
  }
  return null;
}

const [cmd, ...rest] = process.argv.slice(2);
const opt = (name) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
if (cmd === "start") {
  const version = rest[0];
  if (!/^\d+\.\d+\.\d+$/.test(version || "")) { console.error("usage: release-lock.mjs start <X.Y.Z> [--minutes 120] [--pid <n>]"); process.exit(2); }
  const minArg = opt("--minutes") ?? "120";
  if (!/^\d+$/.test(minArg) || Number(minArg) < 1 || Number(minArg) > 24 * 60) { console.error("--minutes must be a whole number from 1 to 1440"); process.exit(2); }
  const minutes = Number(minArg);
  const pidArg = opt("--pid");
  if (pidArg !== undefined && !/^[1-9]\d*$/.test(pidArg)) { console.error("--pid must be a process id"); process.exit(2); }
  if (fs.existsSync(LOCK)) { console.error(`a release lock already exists: ${fs.readFileSync(LOCK, "utf8").trim()}\nRun "end" first if that release is over.`); process.exit(1); }
  const pid = pidArg !== undefined ? Number(pidArg) : claudeAncestor();
  const now = Date.now();
  const lock = { version, ...(Number.isInteger(pid) && pid > 0 ? { pid } : {}), started: new Date(now).toISOString(), expires: new Date(now + minutes * 60000).toISOString() };
  fs.mkdirSync(path.dirname(LOCK), { recursive: true });
  fs.writeFileSync(LOCK, JSON.stringify(lock, null, 2) + "\n", { flag: "wx" });
  console.log(`release lock taken: ${JSON.stringify(lock)}${lock.pid ? "" : " (no pid found: only the expiry counts)"}`);
} else if (cmd === "end") {
  fs.rmSync(LOCK, { force: true });
  console.log("release lock removed");
} else if (cmd === "show") {
  console.log(fs.existsSync(LOCK) ? fs.readFileSync(LOCK, "utf8").trim() : "no release lock");
} else {
  console.error("usage: release-lock.mjs start <X.Y.Z> [--minutes 120] [--pid <n>] | end | show");
  process.exit(2);
}
