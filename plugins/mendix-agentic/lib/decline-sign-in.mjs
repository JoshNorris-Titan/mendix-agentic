// Cancels Studio Pro's version-control Sign In box while a commit or push goes over its connection (SPB-306; decline-sign-in.ps1).
// Such a box holds the step until the connection gives up, though the step often gets there without it: cancelled, the step ends by
// itself, in success or in its own words. Nothing is ever entered; only Josh can sign in.
// startDecline(mpr) → { go(), end() }: started before the look for a box that is there already, since PowerShell takes seconds to
// start; go() just before the step, end() when it has ended or isn't sent: the number of boxes cancelled.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PS = path.join(path.dirname(fileURLToPath(import.meta.url)), "decline-sign-in.ps1");
export const declined = (n) => `Studio Pro's Sign In box came up${n > 1 ? ` ${n} times` : ""} and was cancelled, nothing entered. Only Josh can sign in: once in Studio Pro, with 'Keep me signed in'`;

// waits: it starts up but looks at nothing until goDecline(stop).
// stop: the file that ends it (endDecline). alone: it goes on after this process ends, so one hook can start it and another end it.
// Windows PowerShell doesn't run with no console, and one that isn't detached ends with its parent, so then a node of its own runs it.
export function beginDecline(mpr, stop, { seconds = 60, extra = [], alone = false, waits = false, platform = process.platform } = {}) {
  if (platform !== "win32" || !mpr || !fs.existsSync(`${mpr}.lock`)) return null;
  for (const f of [stop, `${stop}.n`, `${stop}.go`, `${stop}.up`]) fs.rmSync(f, { force: true });
  const args = ["-Mpr", mpr, "-Stop", stop, "-Seconds", String(seconds), ...(waits ? ["-Go", `${stop}.go`] : []), ...extra];
  const c = alone ? spawn(process.execPath, [fileURLToPath(import.meta.url), ...args], { stdio: "ignore", windowsHide: true, detached: true }) : run(args);
  c.on("error", () => {}); c.unref(); return c;
}
const run = (args) => spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", PS, ...args], { stdio: "ignore", windowsHide: true });
export const goDecline = (stop) => { try { fs.writeFileSync(`${stop}.go`, ""); } catch { /* it ends by itself */ } };
export function endDecline(stop) {
  try { fs.writeFileSync(stop, ""); } catch { return 0; }
  try { return Number(fs.readFileSync(`${stop}.n`, "utf8")) || 0; } catch { return 0; }
}
export function startDecline(mpr, opts = {}) {
  let c = null, dir = null;
  try { dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-sign-in-")); c = beginDecline(mpr, path.join(dir, "stop"), { seconds: 330, waits: true, ...opts }); } catch { /* the step goes ahead without it */ }
  const end = async () => {
    if (!c) { if (dir) fs.rmSync(dir, { recursive: true, force: true }); return 0; }
    const stop = path.join(dir, "stop"), gone = c.exitCode !== null ? null : new Promise((r) => c.once("exit", r));
    endDecline(stop);
    // it may hold the input lock, which the caller's next look at Studio Pro's windows needs: waited for, a few seconds
    let t; if (gone) { c.ref(); await Promise.race([gone, new Promise((r) => { t = setTimeout(r, 8000); })]); clearTimeout(t); c.unref(); }
    const n = endDecline(stop); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* its folder is in temp */ }
    return n;
  };
  return { go: () => { if (c) goDecline(path.join(dir, "stop")); }, end };
}

// beginDecline's own node (alone)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run(process.argv.slice(2));
