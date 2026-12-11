// The plan's apps.json, as its scripts (copy-client.mjs, prove-*.mjs, probe-*.mjs) read it.
//   loadApps()      apps.json with every entry's "mpr" and "workspace" resolved for this machine: a path that starts
//                   with "~/" (or "~\") is in the Windows user's own folder, so one entry fits the laptop (C:\Users\Josh)
//                   and studio-box (C:\Users\josh52) alike (SPB-100). open-app.ps1 resolves "~" the same way.
//   planToken(key)  the model-service token open-app.ps1 wrote for an apps.json entry: [port, token], read from
//                   %LOCALAPPDATA%\mendix-agentic\<name>.model-token through the suite's tokenFileFor (SPB-090). <name>
//                   is the one open-app.ps1 gives the token: the entry's workspace's autonomous.app when it has one
//                   (brookfield), else the apps.json key (every proof copy).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isFullPath, readModelToken } from "../../plugins/mendix-agentic/lib/model-token.mjs";

export const APPS_JSON = path.join(path.dirname(fileURLToPath(import.meta.url)), "apps.json");

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

// "~/x" or "~\x" in the user's own folder: USERPROFILE, as open-app.ps1 reads it. Unset, empty or not a full path, a
// "~" path is refused and the variable named; "C:x" (relative to C:'s current folder) and "\x" (no drive) aren't full
// paths either (lib/model-token.mjs isFullPath). No guessing at another home folder, which would blame apps.json.
const isHome = (p) => typeof p === "string" && /^~([\\/]|$)/.test(p);
export function homeDir() {
  const h = process.env.USERPROFILE;
  if (!isFullPath(h)) throw new Error(`USERPROFILE isn't set to a full path (${JSON.stringify(h ?? null)}), so apps.json's "~/" paths can't be resolved; run from a normal Windows session, or set USERPROFILE`);
  return h;
}
export function expandHome(p, home) {
  if (!isHome(p)) return p;
  if (home === undefined) home = homeDir();
  if (!isFullPath(home)) throw new Error(`can't resolve ${p}: the home folder ${JSON.stringify(home)} isn't a full path`);
  return path.join(home, p.slice(1));
}

// A "~" path that can't be resolved fails only when that entry's path is read, so one entry can't stop a script that
// uses another.
export function loadApps(config = APPS_JSON, home) {
  const cfg = readJson(config);
  for (const a of Object.values(cfg.apps ?? {})) {
    for (const k of ["mpr", "workspace"]) {
      if (a[k] === undefined) continue;
      try { a[k] = expandHome(a[k], home); } catch (e) {
        Object.defineProperty(a, k, { enumerable: true, get() { throw e; } });
      }
    }
  }
  return cfg;
}

// The token's name for an apps.json entry, as open-app.ps1 picks it: autonomous.app from the workspace's
// .claude/mendix-project.json when the entry names a workspace and that file sets it, else the key. A non-string
// autonomous.app (a number, a list) or a file that isn't valid JSON is refused, as open-app.ps1 refuses them; no file
// falls back to the key, as open-app.ps1 falls back to apps.json's values. The name itself is checked where the token is read (readModelToken).
export function tokenAppFor(key, entry) {
  if (!entry?.workspace) return key;
  const file = path.join(entry.workspace, ".claude", "mendix-project.json");
  let app;
  if (!fs.existsSync(file)) return key;
  try { app = readJson(file)?.autonomous?.app; } catch { throw new Error(`${file} isn't valid JSON; fix it or remove "workspace" from ${key} in apps.json`); }
  if (app === undefined || app === null || app === "") return key;
  if (typeof app !== "string") throw new Error(`${file} has autonomous.app ${JSON.stringify(app)}, not a name; give it a name such as "titan-time"`);
  return app;
}

export function planToken(key, { config = APPS_JSON, localAppData } = {}) {
  const entry = loadApps(config).apps?.[key];
  const { port, token } = readModelToken(tokenAppFor(key, entry), localAppData);
  return [port, token];
}
