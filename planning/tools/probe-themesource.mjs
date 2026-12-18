// SPB-128: the planning proofs (prove-restructure.mjs, repro-module-hang.mjs) make and delete probe modules (ZZ_*) through
// the model service, which deletes a module but leaves its themesource/<module> folder on disk (SPB-098). These two
// calls clean up after a run, and only what the run made:
//   const before = themesourceBefore(mprDir, names)       at the start, before any probe module is made
//   removeProbeThemesource(mprDir, names, before, inModel) at the end: each name's folder that wasn't there before and
//                                                          whose module is no longer in the model (inModel: the
//                                                          model's module names now) is removed; returns what went
// A folder that was there before the run (a leftover of an older run, or the app's own) is never touched.
import fs from "node:fs";
import { themesourceDir } from "../../plugins/mendix-agentic/skills/autonomous/scripts/restructure.mjs";

export function themesourceBefore(mprDir, names) {
  return new Set(names.filter((n) => fs.existsSync(themesourceDir(mprDir, n))));
}

export function removeProbeThemesource(mprDir, names, before, inModel) {
  const still = new Set(inModel.map((n) => n.toLowerCase()));
  const removed = [];
  for (const n of names) {
    const dir = themesourceDir(mprDir, n);
    if (before.has(n) || still.has(n.toLowerCase()) || !fs.existsSync(dir)) continue;
    fs.rmSync(dir, { recursive: true, force: true });
    removed.push(dir);
  }
  return removed;
}
