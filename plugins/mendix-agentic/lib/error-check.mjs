// What the error check's answers are worth just after Studio Pro opens (SPB-293). hooks/after-tool.mjs and check-all.mjs
// each keep a record of what they saw (the ledger; .claude/state/last-check.json), and both read the two:
//   - Studio Pro can answer "no errors" before its checker has run on what was just changed. So the first clean answer
//     since it opened is asked again, at least SETTLE_MS later, before anything counts as clean.
//   - It numbers its checks from 1 again each time it opens. So a number is only compared within one Studio Pro.
import fs from "node:fs";
import path from "node:path";

export const SETTLE_MS = 5000;
const UNKNOWN_MS = 10 * 60 * 1000;

// Which Studio Pro has the project's app open, as "<pid>@<when it opened the app>": the .mpr.lock's process and the
// file's time (Studio Pro writes it once, as it opens the app). "unknown" when there is no lock, or its process is gone.
// `port`: the connection really asked; on another port than the project's, the lock says nothing about it.
export function studioProNow(project, port = null) {
  const unknown = port && port !== project?.mcpPort ? `unknown:${port}` : "unknown";
  if (!project?.mprPath || unknown !== "unknown") return unknown;
  try {
    const lock = `${project.mprPath}.lock`;
    const pid = Number(JSON.parse(fs.readFileSync(lock, "utf8").replace(/^\uFEFF/, "")).ProcessId);
    if (!pid) return unknown;
    try { process.kill(pid, 0); } catch (e) { if (e.code !== "EPERM") return unknown; }
    return `${pid}@${Math.round(fs.statSync(lock).mtimeMs)}`;
  } catch { return unknown; }
}

// Is `record` ({ studioPro, seenAt }) about this Studio Pro? One that can't be told apart from the next is only believed
// for ten minutes.
export const sameStudioPro = (record, studioPro, now = Date.now()) =>
  !!record && record.studioPro === studioPro && (!studioPro.startsWith("unknown") || now - (record.seenAt ?? 0) < UNKNOWN_MS);

const read = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
export const checkFile = (stateDir) => path.join(stateDir, "last-check.json");

// When this Studio Pro first answered clean, by either record; null when it hasn't yet.
export function firstClean(stateDir, studioPro) {
  const seen = stateDir ? [read(checkFile(stateDir)), read(path.join(stateDir, "ledger.json"))] : [];
  const at = seen.filter((r) => sameStudioPro(r, studioPro) && r.firstCleanAt).map((r) => r.firstCleanAt);
  return at.length ? Math.min(...at) : null;
}
// How long until a clean answer counts: 0 once SETTLE_MS have passed since the first one.
export const settleLeft = (firstCleanAt, now = Date.now()) => Math.max(0, Math.min(SETTLE_MS, firstCleanAt + SETTLE_MS - now));

export const readLastCheck = (stateDir, studioPro) => { const r = stateDir && read(checkFile(stateDir)); return sameStudioPro(r, studioPro) ? r : null; };
export function saveLastCheck(stateDir, record) {
  if (!stateDir) return;
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    const f = checkFile(stateDir), tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ ...record, seenAt: Date.now() })); fs.renameSync(tmp, f);
  } catch {}
}
