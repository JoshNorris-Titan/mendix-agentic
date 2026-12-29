// One run at a time on a version's test app, whichever command it is (prove-version.mjs, prove-hands-off.mjs), and what an
// earlier one that was killed left behind put right first. Both keep the same two files in the run's folder: "running" (the
// process that has the turn) and "baseline.json" (how the app was found, there until the app is back).
import fs from "node:fs";
import path from "node:path";
import { lookAt } from "./session.mjs";

// that process and no other that has its number since (after a restart they are all used again): it was there when the file was written
const alive = (pid, f) => { try { const wrote = fs.statSync(f).mtimeMs, p = lookAt(Number(pid)); return !!p && /^node\.exe$/i.test(p.name) && p.at <= wrote + 2000; } catch { return true; } };
// taken before anything is looked at, and only a file of a process that is gone is taken over; stop(message) ends the command
export function takeTurn(s, stop) {
  const mine = path.join(s.ws, "running");
  for (;;) {
    try { fs.writeFileSync(mine, String(process.pid), { flag: "wx" }); break; } catch (e) { if (e.code !== "EEXIST") throw e; }
    const pid = fs.readFileSync(mine, "utf8"); if (!pid || alive(pid, mine)) stop(`REFUSED: another run on ${s.version} is still going (process ${pid || "just starting"}; ${mine})`); fs.rmSync(mine, { force: true });
  }
  process.on("exit", () => fs.rmSync(mine, { force: true }));
}
export const handsOffFile = (s) => path.join(s.ws, "hands-off.json");   // there while a hands-off run is under way, or was left
export const baselineFile = (s) => path.join(s.ws, "baseline.json");
// The baseline is kept from before the first open until the app is back: a run that is killed leaves it, and the next one
// starts by putting the app back, so a half-done part is never taken for the app's own content. Says whether there was one.
export async function putBackLeft(s, { handsOff = false } = {}) {
  // its sessions may still be going, and only its own command knows which processes are its
  if (!handsOff && fs.existsSync(handsOffFile(s))) throw new Error(`REFUSED: a hands-off run on ${s.version} was left as it was; put it back first: node planning/tools/prove-hands-off.mjs ${s.version} --restore`);
  let left; try { left = JSON.parse(fs.readFileSync(baselineFile(s), "utf8")); } catch { return false; }
  s.close(); console.log(`put back after an earlier run: ${await s.restore(left)}`); s.portBack(); fs.rmSync(baselineFile(s)); return true;
}
