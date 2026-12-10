// Where every launcher writes an app's model-service token (launch-core.ps1 Get-ModelServiceArgs, and the plan's
// planning/tools/open-app.ps1 since SPB-044): %LOCALAPPDATA%\mendix-agentic\<app>.model-token, one file per app, named
// by the workspace's autonomous.app. The file holds "<port> <token>".
// Kept here, apart from model.mjs, so a script that isn't run in a workspace (the probes, the plan's prove scripts) can
// find the token without model.mjs loading a workspace's settings on import (SPB-090). There is no fallback to the
// plan's old %LOCALAPPDATA%\spb-box folder, whose token could belong to an earlier launch (SPB-044).
import fs from "node:fs";
import path from "node:path";

export const tokenFileFor = (app, localAppData = process.env.LOCALAPPDATA ?? "") => path.join(localAppData, "mendix-agentic", `${app}.model-token`);

// { file, port, token } for an app, or a thrown error that says which file is missing and what writes it.
export function readModelToken(app, localAppData) {
  const file = tokenFileFor(app, localAppData);
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch {
    throw new Error(`no model service token for ${app} at ${file}; open the app through the suite (the open-studio-pro skill, or open-app.ps1) with a modelPort set, which writes it`);
  }
  const [port, token] = text.trim().split(/\s+/);
  if (!port || !token) throw new Error(`${file} isn't "<port> <token>"; open the app again through the suite to write a new one`);
  return { file, port, token };
}
