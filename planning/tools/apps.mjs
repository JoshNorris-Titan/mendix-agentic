// The plan's apps.json, as its scripts (copy-client.mjs, prove-*.mjs, probe-*.mjs) read it.
//   planToken(key)  the model-service token open-app.ps1 wrote for an apps.json entry: [port, token], read from
//                   %LOCALAPPDATA%\mendix-agentic\<name>.model-token through the suite's tokenFileFor (SPB-090). <name>
//                   is the one open-app.ps1 gives the token: the entry's workspace's autonomous.app when it has one
//                   (brookfield), else the apps.json key (every proof copy).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readModelToken } from "../../plugins/mendix-agentic/lib/model-token.mjs";

export const APPS_JSON = path.join(path.dirname(fileURLToPath(import.meta.url)), "apps.json");

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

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
  const entry = readJson(config).apps?.[key];
  const { port, token } = readModelToken(tokenAppFor(key, entry), localAppData);
  return [port, token];
}
