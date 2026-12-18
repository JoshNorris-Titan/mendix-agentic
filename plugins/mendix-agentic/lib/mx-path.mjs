// Which mx.exe the suite runs (SPB-113): the one in the project's Studio Pro install folder
// (C:/Program Files/Mendix/<version>/modeler/mx.exe), or the one the MENDIX_MX environment variable names, for a
// machine whose Studio Pro isn't installed there. MENDIX_MX wins whenever it is set (blank counts as unset; quotes
// around it, single or double, are dropped). It is a full path to the file, or a bare name ("mx.exe") found on PATH;
// a relative path ("tools\mx.exe") is refused, since it would mean a different file in every working folder.
//   mxPath({ env, installed }) -> { mx, from, missing }
// from is "MENDIX_MX" or "the Studio Pro install folder"; missing says why that mx can't run, or is null. Every script
// that runs mx goes through this (config.mjs's cfg.mx and cfg.mxMissing, gate-result, commit, merge, restructure,
// set-run-config, and run-app.ps1 through `config.mjs apps`).
import fs from "node:fs";
import path from "node:path";

const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

// a bare name on PATH, with PATHEXT's extensions on Windows when it has none
function onPath(name, env) {
  const exts = process.platform === "win32" && !path.extname(name) ? (env.PATHEXT || ".EXE;.CMD;.BAT").split(";").filter(Boolean) : [""];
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
      const found = onPath(given, env);
      if (found) return { mx: found, from: "MENDIX_MX", missing: null };
      return { mx: given, from: "MENDIX_MX", missing: `MENDIX_MX is set to ${given}, which isn't on PATH; give the full path of mx.exe` };
    }
    return { mx: given, from: "MENDIX_MX", missing: `MENDIX_MX is set to ${given}, which isn't a full path; give the full path of mx.exe` };
  }
  const mx = path.resolve(given);
  return { mx, from: "MENDIX_MX", missing: isFile(mx) ? null : `MENDIX_MX is set to ${given}, which ${fs.existsSync(mx) ? "isn't a file" : "points at nothing"}` };
}

