// The plan's apps.json, as its scripts (copy-client.mjs, prove-*.mjs, probe-*.mjs) read it.
//   loadApps()      apps.json with every entry's "mpr" and "workspace" resolved for this machine: a path that starts
//                   with "~/" (or "~\") is in the Windows user's own folder, so one entry fits the laptop (C:\Users\Josh)
//                   and studio-box (C:\Users\josh52) alike (SPB-100). open-app.ps1 resolves "~" the same way.
//   planToken(key)  the model-service token open-app.ps1 wrote for an apps.json entry: [port, token], read from
//                   %LOCALAPPDATA%\mendix-agentic\<name>.model-token through the suite's tokenFileFor (SPB-090). <name>
//                   is the one open-app.ps1 gives the token: the entry's workspace's autonomous.app when it has one
//                   (brookfield), else the apps.json key (every proof copy).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readModelToken } from "../../plugins/mendix-agentic/lib/model-token.mjs";

export const APPS_JSON = path.join(path.dirname(fileURLToPath(import.meta.url)), "apps.json");

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

// "~/x" or "~\x" in the user's own folder (USERPROFILE, as open-app.ps1 reads it; os.homedir() where that's unset)
export const homeDir = () => process.env.USERPROFILE || os.homedir();
export function expandHome(p, home = homeDir()) {
  return typeof p === "string" && /^~([\\/]|$)/.test(p) ? path.join(home, p.slice(1)) : p;
}

export function loadApps(config = APPS_JSON, home = homeDir()) {
  const cfg = readJson(config);
  for (const a of Object.values(cfg.apps ?? {})) {
    for (const k of ["mpr", "workspace"]) if (a[k] !== undefined) a[k] = expandHome(a[k], home);
  }
  return cfg;
}

// The token's name for an apps.json entry, as open-app.ps1 picks it: autonomous.app from the workspace's
// .claude/mendix-project.json when the entry names a workspace and that file sets it, else the key.
export function tokenAppFor(key, entry) {
  if (entry?.workspace) {
    try {
      const app = readJson(path.join(entry.workspace, ".claude", "mendix-project.json"))?.autonomous?.app;
      if (typeof app === "string" && app) return app;
    } catch {}
  }
  return key;
}

export function planToken(key, { config = APPS_JSON, localAppData } = {}) {
  const entry = loadApps(config).apps?.[key];
  const { port, token } = readModelToken(tokenAppFor(key, entry), localAppData);
  return [port, token];
}
