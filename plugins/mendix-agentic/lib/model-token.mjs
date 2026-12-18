// Where every launcher writes an app's model-service token (launch-core.ps1 Get-ModelServiceArgs, and the plan's
// planning/tools/open-app.ps1 since SPB-044): %LOCALAPPDATA%\mendix-agentic\<app>.model-token, one file per app, named
// by the workspace's autonomous.app. The file holds "<port> <token>".
// Kept here, apart from model.mjs, so a script that isn't run in a workspace (the probes, the plan's prove scripts) can
// find the token without model.mjs loading a workspace's settings on import (SPB-090). There is no fallback to the
// plan's old %LOCALAPPDATA%\spb-box folder, whose token could belong to an earlier launch (SPB-044).
import fs from "node:fs";
import path from "node:path";

// An app name is one plain file-name part: letters, digits, "-", "_", "." and spaces, starting and ending with a
// letter, digit, "-" or "_" (Windows drops a trailing dot or space), and no "..": so no separator or ".." can put the
// file outside the mendix-agentic folder or in a folder of its own.
export const APP_NAME = /^[A-Za-z0-9_-](?:[A-Za-z0-9 _.-]*[A-Za-z0-9_-])?$/;
// A Windows device name (CON, PRN, AUX, NUL, COM0-9, LPT0-9, any case), alone or before a dot, isn't a file on Windows:
// "CON.model-token" would write to the console, "NUL.model-token" to nowhere (SPB-122). Spaces before the dot count
// too: older Windows reads "NUL .a" as NUL. launch-core.ps1 Get-ModelAppNameProblem keeps the same rule.
export const RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9]) *(?:\.|$)/i;
// Whether an app name can name its token file: APP_NAME, no "..", and no Windows device name
export const isAppName = (app) => typeof app === "string" && APP_NAME.test(app) && !app.includes("..") && !RESERVED_NAME.test(app);
export function checkAppName(app) {
  if (!isAppName(app)) {
    throw new Error(`${JSON.stringify(app)} can't name a model-service token: use letters, digits, "-", "_", "." and spaces only (no "/", "\\", ":" or ".."), and not a Windows device name such as CON, NUL or COM1, as in autonomous.app "titan-time"`);
  }
  return app;
}

// A full path on this system: on Windows a drive and a root (C:\x) or a share (\\server\share); "C:x" and "\x" are
// relative to the current drive or folder (review of SPB-090).
export const isFullPath = (p) => typeof p === "string" && (process.platform === "win32" ? /^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/]+[\\/][^\\/]+)/.test(p) : path.isAbsolute(p));

export function tokenFileFor(app, localAppData = process.env.LOCALAPPDATA) {
  checkAppName(app);
  // unset or relative, the file would land under whatever folder the script runs in
  if (!isFullPath(localAppData)) {
    throw new Error(`LOCALAPPDATA isn't set to a full path (${JSON.stringify(localAppData ?? null)}), so the model-service token's file can't be found; run from a normal Windows session, or set LOCALAPPDATA`);
  }
  return path.join(localAppData, "mendix-agentic", `${app}.model-token`);
}

// { file, port (a number), token } for an app, or a thrown error that says which file is missing or unreadable and what writes it.
export function readModelToken(app, localAppData) {
  const file = tokenFileFor(app, localAppData);
  const again = "open the app again through the suite (the open-studio-pro skill, or open-app.ps1) with a modelPort set, which writes a new one";
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch {
    throw new Error(`no model service token for ${app} at ${file}; ${again}`);
  }
  const [port, token] = text.replace(/^﻿/, "").trim().split(/\s+/);
  const n = Number(port);
  if (!token || !/^\d+$/.test(port ?? "") || !Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`${file} can't be read as "<port> <token>" with a port from 1 to 65535; ${again}`);
  }
  return { file, port: n, token };
}
