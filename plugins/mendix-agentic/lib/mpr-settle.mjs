// Waits until a Mendix app's files on disk have not changed for `stillMs` (8 s by default): a model write made through Studio
// Pro reaches the disk a few seconds after the call returns, in the .mpr or in a unit file under mprcontents/. It stops waiting after
// `maxMs` (MAX_MS by default), and then says so on stderr and in what it returns.
// A write can be slower than that: 11.16.0 took 12 s once (SPB-259). So every write a session sent in the last LATE_MS (the
// hooks' write log) is waited for first, until it lands or it is LATE_MS old, counted from its return (SPB-309). One that hasn't
// returned is still out, for up to the connection's own limit (CALL_MS), and gets LATE_MS after that. Which write a
// changed file is from isn't told, so one counts as landed when something on disk changed after it went out and before the
// next one did, and each one before it has landed too; otherwise all of them get their time. One the pre-write check still
// holds hasn't gone out, and is waited for as well, within `maxMs`.
// Known limit: each round reads the time of every unit file, 1.2 to 1.5 s on an app of Titan Time's size, so there a round is
// about 2.5 s and the wait can end that much late.
// With none under way it ends when it always did. A version whose writes wait for a save (lib/studio-pro-versions.mjs) isn't
// waited for: they never land by themselves.
// Shared by autonomous/scripts/commit.mjs and merge.mjs, version-control/scripts/vc.mjs, mx-check.mjs, and the upgrade and
// Marketplace scripts. `workspace`: whose write log; the nearest one round the app, else the session's when the app is its checkout.
import fs from "node:fs";
import path from "node:path";
import { liveWrites, loadLedger, loadSent } from "../hooks/lib.mjs";
import { onDisk } from "./error-check.mjs";
import { findWorkspace, readSettings } from "./settings.mjs";
import { fact } from "./studio-pro-versions.mjs";

export const LATE_MS = 20000;
const CALL_MS = 30000; // the connection's own limit on a call, after which it can still land
const HELD_MS = 90000; // pre-write.mjs's limit (hooks/hooks.json): a call it hasn't let go by then won't go out
// room for a write sent just now that never returns: CALL_MS, LATE_MS and the 8 s of stillness
export const MAX_MS = 60000;
const samePath = (a, b) => path.resolve(String(a ?? "")).toLowerCase() === path.resolve(String(b ?? "")).toLowerCase();

// The workspace whose sessions' writes are this app's and land by themselves, or null
function writesOf(mprPath, workspace) {
  try {
    for (const ws of workspace ? [workspace] : [findWorkspace(path.dirname(mprPath)), findWorkspace()]) {
      const s = ws && readSettings(ws);
      if (s && !s.error && samePath(s.mprPath, mprPath)) return fact(s.studioProVersion, "savesWrites") === false ? null : ws;
    }
  } catch {}
  return null;
}
// Until when to wait for the writes that were under way at `t0` or went out since, or 0
function lateUntil(ws, times, t0, lateMs, callMs) {
  const calls = new Map(), sent = loadSent(ws), { writes, unread } = loadLedger(ws);
  if (unread) return t0 + lateMs; // whether one is out can't be told
  for (const w of liveWrites(ws, { writes: Array.isArray(writes) ? writes : [] })) {
    if (!w || w.failed || !(w.at <= Date.now())) continue;
    const s = w.toolUseId ? sent.get(w.toolUseId) : null;
    calls.set(w.toolUseId || w.at, { sent: s?.sent ?? w.at, until: s ? (s.returned ?? s.sent + callMs) + lateMs : w.at + (w.toolUseId ? HELD_MS : lateMs) });
  }
  const out = [...calls.values()].filter((c) => c.until > t0).sort((a, b) => a.sent - b.sent);
  const first = out.findIndex((c, i) => !times.some((t) => t >= c.sent && t < (out[i + 1]?.sent ?? Infinity)));
  return first < 0 ? 0 : Math.max(...out.slice(first).map((c) => c.until));
}

// null once it is still, else what it stopped waiting for, which `say` is given too
export async function settleMpr(mprPath, { stillMs = 8000, maxMs = MAX_MS, workspace = null, lateMs = LATE_MS, callMs = CALL_MS, say = (m) => console.error(m) } = {}) {
  fs.statSync(mprPath); // no such file: say so, rather than call it still
  const look = () => onDisk({ mprPath }, 0), ws = writesOf(mprPath, workspace), t0 = Date.now(), by = t0 + maxMs;
  const late = (d) => { try { return !!ws && Date.now() < lateUntil(ws, d.times, t0, lateMs, callMs); } catch { return false; } };
  let last = look(), still = Date.now();
  const waitsFor = () => (late(last) ? "a write sent over the Studio Pro connection may not be on disk yet" : Date.now() - still < stillMs ? "the app's files are still changing" : null);
  let why;
  while ((why = waitsFor()) && Date.now() < by) {
    await new Promise((r) => setTimeout(r, 1000));
    const d = look();
    if (d.mark !== last.mark) { last = d; still = Date.now(); }
  }
  if (!why) return null;
  const said = `note: stopped waiting for ${path.basename(mprPath)} after ${Math.round((Date.now() - t0) / 1000)} s: ${why}. What reads the app's files now can miss it.`;
  say(said);
  return said;
}
