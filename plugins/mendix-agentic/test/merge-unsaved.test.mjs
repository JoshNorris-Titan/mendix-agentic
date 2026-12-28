// merge.mjs (the hands-off merge) passes on what sp-merge.ps1 refused with; one over unsaved changes also says what clears it, as
// vc.mjs and sp-commit.ps1 do. A copy of the suite with a stand-in for sp-merge.ps1, on a real repository; no Studio Pro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { removeTemp } from "./temp-helpers.mjs";

const PLUGIN = path.join(import.meta.dirname, ".."), AUTO = "skills/autonomous/scripts";
test("a merge step refused over unsaved changes gives the command that clears it; any other refusal is passed on as it is", { skip: process.platform !== "win32" }, (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "merge-unsaved-")), plugin = path.join(root, "plugin"), ws = path.join(root, "ws"), co = path.join(ws, "main"); t.after(() => removeTemp(root));
  for (const f of ["lib", "hooks", "skills", "rules", "lint"]) fs.cpSync(path.join(PLUGIN, f), path.join(plugin, f), { recursive: true });
  const g = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...a], { cwd, encoding: "utf8", stdio: "pipe" }).trim(), put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  g(root, "init", "-q", "--bare", "-b", "main", "server.git"); fs.mkdirSync(ws); g(root, "clone", "-q", path.join(root, "server.git"), co); g(co, "checkout", "-q", "-B", "main");
  put(path.join(co, "App.mpr"), "1"); put(path.join(co, ".gitignore"), "*.lock\n"); g(co, "add", "."); g(co, "commit", "-qm", "one"); g(co, "notes", "--ref=mx_metadata", "add", "-m", "n");
  g(co, "push", "-q", "-u", "origin", "main", "main:ticket/SPB-1", "refs/notes/mx_metadata"); put(path.join(co, "App.mpr.lock"), "{}");
  put(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "T", checkout: "main", mpr: "App.mpr", mcpPort: 7797, studioProVersion: "11.12.6", autonomous: { app: "t", modelPort: 8797, reviewPort: 8897 } }));
  put(path.join(ws, ".claude/state/autonomous/tickets/SPB-1-gates.json"), JSON.stringify({ version: 3, "code-reviewer": "green", "qa-tester": "green" }));
  const go = (said) => {
    put(path.join(plugin, AUTO, "sp-merge.ps1"), `param($Step, $App)\n[Console]::Error.WriteLine('FAILED: ${said.replaceAll("'", "''")}'); exit 1\n`);
    const env = { ...process.env, MENDIX_WORKSPACE: ws, MENDIX_MX: process.execPath }; delete env.MENDIX_AUTONOMOUS_RUN;
    const r = spawnSync(process.execPath, [path.join(plugin, AUTO, "merge.mjs"), "SPB-1"], { cwd: ws, encoding: "utf8", env, timeout: 60000, windowsHide: true }); assert.equal(r.status, 1, r.stdout + r.stderr); return r.stdout;
  };
  const refused = go("UNSAVED: Studio Pro has unsaved changes in Page 'M.P' and asked to save them before the pull. It was answered Cancel, so the pull didn't go ahead");
  assert.match(refused, /SPB-1: FAILED: Studio Pro pull: FAILED: UNSAVED: [^\n]*the pull didn't go ahead\. Save the app first: powershell -NoProfile -File "([^"]+)" -Mpr "([^"]+)" -ForCommit\. It saves every open document: [^\n]*ask him first\n/);
  const [, script, mpr] = refused.match(/-File "([^"]+)" -Mpr "([^"]+)"/); assert.ok(fs.existsSync(script) && /save-app\.ps1$/.test(script)); assert.ok(fs.existsSync(mpr));
  const open = go("UNSAVED: Studio Pro has unsaved changes and asked to save them before the pull. Its Question window is still open in Studio Pro: press Cancel there");
  assert.match(open, /still open in Studio Pro: press Cancel there/); assert.doesNotMatch(open, /Save the app/, "the window comes first");
  assert.doesNotMatch(go("the merge conflicts"), /Save the app/);
});
