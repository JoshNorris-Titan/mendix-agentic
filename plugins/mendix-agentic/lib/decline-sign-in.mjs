// Cancels Studio Pro's version-control Sign In box while a commit or push goes over its connection (SPB-306; decline-sign-in.ps1).
// Such a box holds the step until the connection gives up, though the step often gets there without it: cancelled, the step ends by
// itself, in success or in its own words. Nothing is ever entered; only Josh can sign in.
// startDecline(mpr) → { go(), end() }: started before the look for a box that is there already, since PowerShell takes seconds to
// start; go() just before the step, end() when it has ended or isn't sent: the number of boxes cancelled.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PS = path.join(path.dirname(fileURLToPath(import.meta.url)), "decline-sign-in.ps1");
export const declined = (n) => `Studio Pro's Sign In box came up${n > 1 ? ` ${n} times` : ""} and was cancelled, nothing entered. Only Josh can sign in: once in Studio Pro, with 'Keep me signed in'`;

// waits: it starts up but looks at nothing until goDecline(base).
// base: where its files go. Each one runs only while its own file, <base>.<id>, is there, so that a file or folder taken away ends it,
// and one still running from before never comes back when the next is started. alone: it goes on after this process ends, so one hook can start it and another end it.
// Windows PowerShell doesn't run with no console, and one that isn't detached ends with its parent, so then a node of its own runs it.
const its = (base) => { try { const b = `${path.basename(base)}.`; return fs.readdirSync(path.dirname(base)).filter((f) => f.startsWith(b)).map((f) => path.join(path.dirname(base), f)); } catch { return []; } };
const drop = (files) => { for (const f of files) try { fs.rmSync(f, { force: true, maxRetries: 3 }); } catch { /* it ends by its time */ } };
export function beginDecline(mpr, base, { seconds = 60, extra = [], alone = false, waits = false, platform = process.platform } = {}) {
  if (platform !== "win32" || !mpr || !fs.existsSync(`${mpr}.lock`)) return null;
  drop(its(base)); const mine = `${base}.${randomUUID().slice(0, 8)}`; fs.writeFileSync(mine, "");
  const args = ["-Mpr", mpr, "-While", mine, "-Seconds", String(seconds), ...(waits ? ["-Go", `${mine}.go`] : []), ...extra];
  const c = alone ? spawn(process.execPath, [fileURLToPath(import.meta.url), ...args], { stdio: "ignore", windowsHide: true, detached: true }) : run(args);
  c.on("error", () => {}); c.unref(); return c;
}
const run = (args) => spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", PS, ...args], { stdio: "ignore", windowsHide: true });
const own = (base) => its(base).filter((f) => !/\.(go|up|n)$/.test(f));
export const goDecline = (base) => { for (const f of own(base)) try { fs.writeFileSync(`${f}.go`, ""); } catch { /* it ends by itself */ } };
export const stopDecline = (base) => drop(own(base));
export function endDecline(base) {
  stopDecline(base); let n = 0;
  for (const f of its(base).filter((x) => x.endsWith(".n"))) try { n += Number(fs.readFileSync(f, "utf8")) || 0; } catch { /* none said */ }
  drop(its(base)); return n;
}
export function startDecline(mpr, opts = {}) {
  let c = null, dir = null;
  try { dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-sign-in-")); c = beginDecline(mpr, path.join(dir, "d"), { seconds: 330, waits: true, ...opts }); } catch { /* the step goes ahead without it */ }
  const end = async () => {
    if (!c) { if (dir) fs.rmSync(dir, { recursive: true, force: true }); return 0; }
    const base = path.join(dir, "d"), gone = c.exitCode !== null ? null : new Promise((r) => c.once("exit", r));
    stopDecline(base);
    // it may hold the input lock, which the caller's next look at Studio Pro's windows needs: waited for, a few seconds. One still
    // busy then presses nothing any more, and is stopped so that the lock is free
    let t; if (gone) { c.ref(); await Promise.race([gone, new Promise((r) => { t = setTimeout(r, 8000); })]); clearTimeout(t); c.unref(); if (c.exitCode === null) c.kill(); }
    const n = endDecline(base); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* its folder is in temp */ }
    return n;
  };
  return { go: () => { if (c) goDecline(path.join(dir, "d")); }, end };
}

// beginDecline's own node (alone)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run(process.argv.slice(2));
