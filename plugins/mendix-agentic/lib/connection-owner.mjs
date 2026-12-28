// Is the Studio Pro that answers on this port the one that has this app open? Asked by the suite's own scripts before they read
// the app's errors for a commit and right before each commit and push over the connection (SPB-300): two Studio Pros can swap a
// port, and the other app's work would be committed and pushed. A call Claude makes itself is hooks/connection-app.mjs's
// (SPB-304), which keeps its answer for a while; here nothing is kept.
// The proof: the process Windows says serves the port is the one in the app's .mpr.lock.
// whoServes(port, mpr) → { is: "own", pid }
//   { is: "other", pid, text }  another Studio Pro serves it: refuse with text
//   { is: "unknown", why }      not proven: don't use the connection. Studio Pro's Commit window goes by the lock file, so it is safe
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { lockOwner, mcpPorts, portOwner, processName } from "../skills/studio-pro-authoring/scripts/lib/app-identity.mjs";

const running = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
// a Studio Pro's window title says which app it has open; "" when it can't be read
const titleOf = (pid) => String(spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${Number(pid)}).MainWindowTitle`], { encoding: "utf8", timeout: 10000, windowsHide: true }).stdout ?? "").trim();

// what is left when another app has the port, besides closing it: this app's own windows don't go by a port. The suite's scripts don't
// press that by themselves, since what was read over the connection may be the other app's
export const BY_HAND = "Without closing anything, Josh can still commit and push by hand in this app's own Studio Pro, whose Commit window doesn't go by the port";
// ms: how long it may take in all, for a hook. Out of time is unknown
export function whoServes(port, mpr, { ms = 60_000, table, listener, name = processName, alive = running, title = titleOf } = {}) {
  const until = Date.now() + ms, limit = (n) => Math.max(1000, Math.min(n, until - Date.now())), out = () => Date.now() >= until;
  table ??= () => mcpPorts(undefined, limit(25000)); listener ??= (p) => portOwner(p, undefined, limit(8000));
  const unknown = (why) => ({ is: "unknown", why });
  if (!port || !mpr) return unknown("the connection's port or the app's file isn't known");
  const lock = `${path.basename(mpr)}.lock`, own = fs.existsSync(`${mpr}.lock`) ? lockOwner(path.dirname(mpr), path.basename(mpr)) : null;
  if (!own || !alive(own)) return unknown(`${lock} names no running Studio Pro`);
  const ports = out() ? null : table(); if (!ports || out()) return unknown("Windows didn't say in time who serves the port");
  let serving = Object.keys(ports).filter((pid) => ports[pid].includes(port)).map(Number);
  if (!serving.length) serving = [listener(port)].filter(Boolean);   // one that listens by itself, not through Windows' own table
  if (serving.length === 1 && serving[0] === own) return { is: "own", pid: own };
  const others = serving.filter((pid) => pid !== own), other = others.find((pid) => /^studiopro(\.exe)?$/i.test(name(pid) || ""));
  if (!other) return unknown(others.length ? `port ${port} is served by pid ${others.join(", ")}, which isn't known to be a Studio Pro` : `nothing is seen to serve port ${port}`);
  const app = out() ? "" : title(other);
  return { is: "other", pid: other, text: `port ${port} is served by another Studio Pro (pid ${other}${app ? `, "${app}"` : ""}), not by the one that has ${path.basename(mpr)} open (pid ${own})${serving.includes(own) ? ", which is on that port too" : ""}. Close both, then open this app with the open-studio-pro skill, which refuses a port that is taken (the other app isn't yours to close unless you opened it: tell Josh)` };
}
