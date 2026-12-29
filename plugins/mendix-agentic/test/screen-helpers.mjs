// The tests that need the screen, named in one place (SPB-311). Not a test file itself. They show real windows at the
// screen's top left and read them through UI Automation: over a Studio Pro that another script is driving they take its
// clicks, and what that script does shows in what they read. So each asks first whether an agent has the mouse and keyboard,
// and is skipped, with the reason, when one does. A skipped one didn't pass: run these files again once the screen is free
// (README, *Tests*).
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const SCREEN_TESTS = {
  "convert-ui-search.test.mjs": "stand-ins for Studio Pro's App Explorer",
  "nested-sign-in.test.mjs": "a Sign In box inside a Rebase window inside a main window",
  "sign-in-box.test.mjs": "a Sign In box, and windows without one",
  "uia-hung.test.mjs": "a window that stops responding",
};
// the fixtures that put a window where it can be seen, and those that keep theirs far off the screen, never activated
export const SHOWN = ["app-explorer-standin.ps1", "app-explorer-web-standin.ps1", "blocked-wpf-window.ps1", "child-form-windows.ps1", "nested-wpf-windows.ps1"];
export const OFF_SCREEN = ["close-stand-in.ps1", "main-window-harness.ps1"];

const LOCK = "Global\\agentic-input", RECORD = path.join(process.env.ProgramData || "C:\\ProgramData", "agentic-input", "input.lock");
// Why the screen isn't free, or null. In use is: the machine's input lock (autonomous/scripts/input-lock.ps1) exists, which
// it does only while a script that took it, or is asking for it, runs. It is looked at, never taken: a real script that
// asked in that moment would be refused. Who has it comes from the lock's record, for the words only.
export function screenInUse({ name = LOCK, record = RECORD } = {}) {
  if (process.platform !== "win32") return null;
  const ps = `$m = $null; try { $o = [Threading.Mutex]::TryOpenExisting('${name}', [ref]$m) } catch { $o = $true }; if ($m) { $m.Dispose() }; "held=$o"`;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { encoding: "utf8", windowsHide: true, timeout: 120000 });
  const held = r.stdout?.match(/held=(True|False)/)?.[1];
  if (held === "False") return null;
  if (!held) return "couldn't tell whether the screen is in use";
  let who = ""; try { const x = JSON.parse(fs.readFileSync(record, "utf8").replace(/^\uFEFF/, "")); who = ` (${[x.suite, x.purpose, `pid ${x.pid}`].filter(Boolean).join(", ")})`; } catch { /* no record */ }
  return `the screen is in use: an agent has the mouse and keyboard on this machine${who}`;
}

let running = 0;
// A test that shows a window. One that fails fails, whatever the screen was doing; a screen taken meanwhile is said beside it.
export function onScreen(name, opts, fn, { inUse = screenInUse, define = test } = {}) {
  return define(name, opts, async (t) => {
    const why = inUse(); if (why) return t.skip(why);
    running++;
    try { return await fn(t); }
    catch (e) { const since = inUse(); if (since) t.diagnostic(`while this ran, ${since}`); throw e; }
    finally { running--; }
  });
}
// first thing in whatever shows a window, so that no test does it unasked
export function needsScreen() { if (!running) throw new Error("this shows a window on the screen: define the test with onScreen (screen-helpers.mjs)"); }
