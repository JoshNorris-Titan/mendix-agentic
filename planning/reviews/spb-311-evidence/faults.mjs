// SPB-311: each test made robust still fails for the fault it was written for. node faults.mjs <a COPY of plugins/mendix-agentic> [name]
// Puts one fault at a time into the copy, runs the one test, puts the file back. "CAUGHT" is a failing test.
import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process";
const [root, only = ""] = process.argv.slice(2), demo = "skills/screen-demo/scripts/demo-lib.mjs", runs = "test/other-runs-helpers.mjs";
const FAULTS = [
  ["dead-pid", "hooks/auto-push.mjs", `try { process.kill(pid, 0); return true; }`, `return true; try { process.kill(pid, 0); return true; }`, "auto-push-release", "dead-pid"],
  ["wait-listing-not-bounded", runs, `await list(Math.min(left, 60000))`, `await list(60000)`, "screen-demo-present", "waitForOtherRuns ends"],
  ["wait-pause-not-bounded", runs, `sleep(Math.max(0, Math.min(pause, until - now())))`, `sleep(pause)`, "screen-demo-present", "waitForOtherRuns ends"],
  ["wait-never-gives-up", runs, `++failures >= 3`, `++failures >= 1e9`, "screen-demo-present", "waitForOtherRuns ends"],
  ["listing-holds-the-loop", runs, `const run = (cmd, args) => new Promise((done) => {`, `const run = (cmd, args) => new Promise((done) => { try { return done(execFileSync(cmd, args, { encoding: "utf8", windowsHide: true, maxBuffer: 1 << 26 })); } catch { return done(null); }`, "screen-demo-present", "nodeProcesses: a real", [`import { execFile } from`, `import { execFile, execFileSync } from`]],
  ["git-wait-does-not-wait", "lib/after-sign-in.mjs", `now() - since >= quietMs)`, `true)`, "after-sign-in", "LANDED by rebase"],
  ["old-library-suffix", demo, `[0-9a-f]{12}`, `[0-9a-f]{99}`, "screen-demo-present", "old copy of the library"],
  ["hook-does-not-ask-again", "hooks/after-tool.mjs", `  if (!left) return text;`, `  return text;`, "error-check", "after-tool 11.15.0"],
  ["ok-waits-for-a-box", demo, `    if (!(await box.count())) return false;`, `    if (!(await box.count())) { await sleep(8000); return false; }`, "screen-demo-live", "^helpers on a Mendix-like page"],
  ["step-limit-ignored", demo, `await el.waitFor({ state: "visible", timeout: opts.timeout ?? timeout });`, `await el.waitFor({ state: "visible", timeout: 8000 });`, "screen-demo-live", "^helpers on a Mendix-like page"],
  ["title-card-delay-adds-up", demo, `sleepMs: Math.max(0, holdMs - late), shiftMs: Math.max(0, late - holdMs)`, `sleepMs: holdMs, shiftMs: 0`, "screen-demo-live", "title card stays its old length"],
  ["stop-is-slow", demo, `            stop(why);\n            reject(new Error(why));`, `            setTimeout(() => { stop(why); reject(new Error(why)); }, 30000);`, "screen-demo-live", "steps that run too long"],
  ["cut-not-corrected", demo, `cutFrom = Math.max(0, fromClock - lag);`, `cutFrom = Math.max(0, fromClock);`, "screen-demo-live", "the cut video lines up"],
  // shows windows: through the queue
  ["dialogs-read-the-whole-tree", "skills/autonomous/scripts/ui.ps1", `$inner += @(Get-InnerWindows $d)`, `$inner += @(Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Window) 'the whole tree')`, "nested-sign-in", "3000|elements|time"],
];
for (const [name, file, a, b, test, pattern, also] of FAULTS.filter(([n]) => n.includes(only))) {
  const f = path.join(root, file), was = fs.readFileSync(f, "utf8"); let t = was.replace(/\r\n/g, "\n");
  for (const [x, y] of [[a, b], ...(also ? [also] : [])]) { if (!t.includes(x)) { console.log(`${name}: NOT PUT IN (text not found)`); t = null; break; } t = t.replace(x, () => y); }
  if (!t) continue;
  try {
    fs.writeFileSync(f, t);
    const r = spawnSync(process.execPath, ["--test", "--test-name-pattern", pattern, path.join(root, "test", `${test}.test.mjs`)], { encoding: "utf8", windowsHide: true, maxBuffer: 1 << 27 });
    const n = (k) => +(r.stdout.match(new RegExp(`^. ${k} (\\d+)`, "m"))?.[1] ?? -1), why = r.stdout.split("failing tests:")[1]?.match(/^\s+((?:Assertion)?Error.*|\w*Error \[.*)$/m)?.[1] ?? "";
    console.log(`${name}: ${n("fail") > 0 ? "CAUGHT" : "NOT CAUGHT"} (${n("pass")} passed, ${n("fail")} failed) ${why.trim().slice(0, 260)}`);
  } finally { fs.writeFileSync(f, was); }
}
