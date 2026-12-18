// Which mx.exe the suite runs (SPB-113): the one in the project's Studio Pro install folder
// (C:/Program Files/Mendix/<version>/modeler/mx.exe), or the one the MENDIX_MX environment variable names, for a
// machine whose Studio Pro isn't installed there. MENDIX_MX wins whenever it is set (blank counts as unset; quotes
// around it, single or double, are dropped). It is a full path to the file, or a bare name ("mx.exe") found on PATH;
// a relative path ("tools\mx.exe") is refused, since it would mean a different file in every working folder. On
// Windows it must be a program Node can start without a shell (.exe or .com): a .cmd or .bat shim is refused, saying so.
// runMx(mx, args, opts) runs it and returns { status, out, error }: error is a plain sentence when it couldn't start.
//   mxPath({ env, installed }) -> { mx, from, missing }
// from is "MENDIX_MX" or "the Studio Pro install folder"; missing says why that mx can't run, or is null. Every script
// that runs mx goes through this (config.mjs's cfg.mx and cfg.mxMissing, gate-result, commit, merge, restructure,
// set-run-config, and run-app.ps1 through `config.mjs apps`).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
// what spawnSync can start without a shell; on Windows only .exe and .com (a .cmd or .bat fails with EINVAL)
const RUNNABLE = [".exe", ".com"];
const runnable = (p) => process.platform !== "win32" || RUNNABLE.includes(path.extname(p).toLowerCase());
const notRunnable = (given, found = given) => `MENDIX_MX is set to ${given}${found !== given ? ` (on PATH: ${found})` : ""}, which isn't something the suite can run (a ${path.extname(found).toLowerCase() || "file with no extension"}, not a program): give mx.exe`;

// a bare name on PATH, with PATHEXT's extensions on Windows when it has none
function onPath(name, env, exts = process.platform === "win32" && !path.extname(name) ? RUNNABLE : [""]) {
  // by default only the extensions spawnSync can start: PATHEXT's .cmd or .bat shim would be found and then fail to run
  for (const dir of String(env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean)) {
    for (const ext of exts) { const p = path.join(dir.replace(/^"(.*)"$/, "$1"), name + ext); if (isFile(p)) return p; }
  }
  return null;
}

export function mxPath({ env = process.env, installed } = {}) {
  const given = String(env.MENDIX_MX ?? "").trim().replace(/^"(.*)"$|^'(.*)'$/, "$1$2").trim();
  if (!given) {
    return { mx: installed, from: "the Studio Pro install folder", missing: installed && isFile(installed) ? null : `${installed} isn't there (is Studio Pro installed at this version? set MENDIX_MX to the full path of mx.exe)` };
  }
  if (!path.isAbsolute(given) || (process.platform === "win32" && !/^([a-z]:[\\/]|[\\/]{2})/i.test(given))) {
    // a bare name: look it up on PATH; anything else relative is refused
    if (!/[\\/]/.test(given) && !/^[a-z]:/i.test(given)) {
      if (!runnable(given) && path.extname(given)) return { mx: given, from: "MENDIX_MX", missing: notRunnable(given) };
      const found = onPath(given, env);
      if (found) return { mx: found, from: "MENDIX_MX", missing: null };
      // only a shim on PATH (mx.cmd): say that, not that there is nothing
      const shim = process.platform === "win32" && !path.extname(given) ? onPath(given, env, [".cmd", ".bat"]) : null;
      if (shim) return { mx: shim, from: "MENDIX_MX", missing: notRunnable(given, shim) };
      return { mx: given, from: "MENDIX_MX", missing: `MENDIX_MX is set to ${given}, which isn't on PATH; give the full path of mx.exe` };
    }
    return { mx: given, from: "MENDIX_MX", missing: `MENDIX_MX is set to ${given}, which isn't a full path; give the full path of mx.exe` };
  }
  const mx = path.resolve(given);
  if (!isFile(mx)) return { mx, from: "MENDIX_MX", missing: `MENDIX_MX is set to ${given}, which ${fs.existsSync(mx) ? "isn't a file" : "points at nothing"}` };
  return { mx, from: "MENDIX_MX", missing: runnable(mx) ? null : notRunnable(given) };
}

// runs mx; out is its stdout and stderr together (never "undefined"), error a plain sentence when it couldn't start
export function runMx(mx, args, opts = {}) {
  const r = spawnSync(mx, args, { encoding: "utf8", ...opts });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
  return { status: r.status, out, error: r.error ? `${mx} couldn't be run (${r.error.code ?? r.error.message})` : null };
}

