// Waits until a Mendix app's files on disk have not changed for `stillMs` (8 s by default): a model write made through Studio
// Pro reaches the disk a few seconds after the call returns, in the .mpr or in a unit file under mprcontents/. With `maxMs`,
// stops waiting after that long.
// A write can be slower than that: 11.16.0 took 12 s once (SPB-259). So when a session sent one in the last LATE_MS (the
// hooks' write log) and nothing on disk has changed since, it is waited for first, until it lands or it is LATE_MS old.
// Only such a write makes the wait longer: with none under way it ends when it always did (SPB-309). A version whose writes wait for a save
// (lib/studio-pro-versions.mjs) isn't waited for: they never land by themselves.
// Shared by autonomous/scripts/commit.mjs and merge.mjs, version-control/scripts/vc.mjs, mx-check.mjs, and the upgrade and
// Marketplace scripts. `workspace`: whose write log; the nearest one round the app, else the session's when the app is its checkout.
import fs from "node:fs";
import path from "node:path";
import { lastWrite, onDisk } from "./error-check.mjs";
import { findWorkspace, readSettings } from "./settings.mjs";
import { fact } from "./studio-pro-versions.mjs";

export const LATE_MS = 20000;
const samePath = (a, b) => path.resolve(String(a ?? "")).toLowerCase() === path.resolve(String(b ?? "")).toLowerCase();

// when the last write that lands by itself was sent, or 0
function sentAt(mprPath, workspace) {
  try {
    for (const ws of workspace ? [workspace] : [findWorkspace(path.dirname(mprPath)), findWorkspace()]) {
      const s = ws && readSettings(ws);
      if (s && !s.error && samePath(s.mprPath, mprPath)) return fact(s.studioProVersion, "savesWrites") === false ? 0 : lastWrite(path.join(ws, ".claude", "state"));
    }
  } catch {}
  return 0;
}

export async function settleMpr(mprPath, { stillMs = 8000, maxMs = Infinity, workspace = null, lateMs = LATE_MS } = {}) {
  fs.statSync(mprPath); // no such file: say so, rather than call it still
  const look = () => onDisk({ mprPath }, 0), sent = sentAt(mprPath, workspace), by = Date.now() + maxMs;
  const late = (d) => d.newest < sent && Date.now() - sent < lateMs;
  let last = look(), still = Date.now();
  while ((Date.now() - still < stillMs || late(last)) && Date.now() < by) {
    await new Promise((r) => setTimeout(r, 1000));
    const d = look();
    if (d.mark !== last.mark) { last = d; still = Date.now(); }
  }
}
