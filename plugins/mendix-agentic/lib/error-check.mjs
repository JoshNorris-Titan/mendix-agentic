// What the error check's answers are worth just after Studio Pro opens (SPB-293), for hooks/after-tool.mjs and
// check-all.mjs, which share .claude/state/last-check.json:
//   - Until Studio Pro's checker has first run on the opened app, every check answers "no errors", whatever is wrong:
//     seconds as a rule, 23 to 36 s in some opens on a busy machine, past 85 s in one. checkerRan() tells. That first run can
//     also have been just before the last change, with the next one still seconds away. So the first clean answer since it
//     opened counts only when the checker is seen to have run (past its first run, or FIRST_RUN_MS after it) and the same
//     check, asked again SETTLE_MS later, is clean too.
//   - It numbers its checks from 1 again each time it opens. So a number is only compared within one Studio Pro.
import fs from "node:fs";
import path from "node:path";

export const SETTLE_MS = 5000;
export const FIRST_RUN_MS = 60000;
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

// Has the checker run since Studio Pro opened? "yes", "first" (its first run is the last one: a change since may still
// wait for the next), "no" (it answers for an app it hasn't looked at), or "unknown" (no way to tell: 11.12's check has neither severities nor numbers). kind: "script", "filters" or "documents".
// ask(tool, args) gives the answer's text, or throws. Two signs, either is enough: a list of problems of every severity
// (nearly every app has a warning somewhere, Atlas's own menus have), or check 1 not being the last one any more. The
// empty check that stands there before the first run is number 1, and its pages can be asked for until a real one comes.
export const BUSY = /checking is taking longer than usual/i;
export async function checkerRan(kind, ask) {
  if (kind !== "script" && kind !== "filters") return "unknown";
  const get = async (script, args) => { try { return String(kind === "script" ? await ask("lisp_run_script", { script }) : await ask("ped_check_errors", args)); } catch (e) { return String(e?.message ?? e); } };
  const listed = (t) => { const n = t.match(/(?:Check ID:|:check)\s+(\d+)/)?.[1]; return n && (n === "1" ? "first" : "yes"); }, empty = (t) => /No (errors|problems) found/.test(t);
  const notYet = (t) => BUSY.test(t) || /timeout|timed out|aborted|fetch failed/i.test(t);
  const all = await get("(check-errors :severities (error warning deprecation))", { filters: { severities: ["error", "warning", "deprecation"] } });
  if (listed(all)) return listed(all);
  if (!empty(all)) return notYet(all) ? "no" : "unknown";
  const one = await get("(check-errors :page (1 0 1))", { pagination: { checkId: 1, offset: 0, size: 1 } });
  if (/page window is stale|no longer the latest/i.test(one)) return "yes";
  if (listed(one)) return "first";
  return empty(one) || notYet(one) ? "no" : "unknown";
}

// checkerRan, with "first" taken as "no" until FIRST_RUN_MS after it was first seen, and as "yes" from then on: the
// number doesn't move while the model doesn't change, so it may never pass 1.
const ranAt = {};
export async function checkerReady(stateDir, studioPro, kind, ask) {
  const r = await checkerRan(kind, ask);
  if (r !== "first") return r;
  const at = readLastCheck(stateDir, studioPro)?.ranAt ?? ranAt[studioPro];
  if (!at) { ranAt[studioPro] = Date.now(); saveLastCheck(stateDir, studioPro, { ranAt: ranAt[studioPro] }); return "no"; }
  return Date.now() - at >= FIRST_RUN_MS ? "yes" : "no";
}

// When this Studio Pro first answered clean with its checker known to have run; null when it hasn't yet.
export const firstClean = (stateDir, studioPro) => readLastCheck(stateDir, studioPro)?.firstCleanAt ?? null;
// How long until a clean answer counts: 0 once SETTLE_MS have passed since then.
export const settleLeft = (firstCleanAt, now = Date.now()) => Math.max(0, Math.min(SETTLE_MS, firstCleanAt + SETTLE_MS - now));

export const readLastCheck = (stateDir, studioPro) => { const r = stateDir && read(checkFile(stateDir)); return sameStudioPro(r, studioPro) ? r : null; };
// adds to what is known of this Studio Pro
export function saveLastCheck(stateDir, studioPro, what) {
  if (!stateDir) return;
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    const f = checkFile(stateDir), tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ ...readLastCheck(stateDir, studioPro), ...what, studioPro, seenAt: Date.now() })); fs.renameSync(tmp, f);
  } catch {}
}
