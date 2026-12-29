// SPB-303: revive.mjs and locked-launch.mjs close a Studio Pro as close-app.ps1 does: its question about unsaved changes is
// answered Save and the documents named, the save gets time, and a forced stop happens only when it doesn't answer (or has no window
// left). Real windows, off the screen, in a stand-in process this test starts (fixtures/close-stand-in.ps1), under a test lock; never a Studio Pro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { removeTemp } from "./temp-helpers.mjs";

const HERE = import.meta.dirname, OSP = path.join(HERE, "..", "skills", "open-studio-pro", "scripts"), AUTO = path.join(HERE, "..", "skills", "autonomous", "scripts"), skip = process.platform !== "win32";
const at = (f) => import(pathToFileURL(path.join(OSP, f)).href), lockName = () => `Global\\agentic-input-test-${crypto.randomUUID().replace(/-/g, "")}`;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function standIn(t, mode, secs = 8, desktop = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "close-save-"));
  const f = path.join(HERE, "fixtures", "close-stand-in.ps1"), c = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", ...(desktop ? [path.join(HERE, "fixtures", "other-desktop.ps1"), "-Script", f] : [f, "-Secs", String(secs)]), "-Mode", mode, "-Dir", dir], { windowsHide: true, stdio: ["ignore", desktop ? "pipe" : "ignore", "pipe"] });
  let out = ""; c.stdout?.on("data", (d) => (out += d)); let err = ""; c.stderr.on("data", (d) => (err += d)); let gone = false; c.on("exit", () => (gone = true));
  t.after(async () => { const own = desktop && Number(out.match(/PID (\d+)/)?.[1]); if (own && alive(own)) process.kill(own); c.kill(); await wait(500); removeTemp(dir); });
  for (let i = 0; i < 1200 && !gone && !fs.existsSync(path.join(dir, "ready")); i++) await wait(100);
  assert.ok(fs.existsSync(path.join(dir, "ready")), `the stand-in never came up: ${err}`);
  return { pid: desktop ? Number(out.match(/PID (\d+)/)[1]) : c.pid, dir, log: () => { try { return fs.readFileSync(path.join(dir, "log"), "utf8").trim().split("\n"); } catch { return []; } } };
}
// both ways revive closes: [closed, what is said, seconds]
const ways = {
  revive: async (s, o) => { const { closeStudioPro } = await at("revive.mjs"), said = [], t0 = Date.now(); const ok = await closeStudioPro(s.pid, (m) => said.push(m), { lockName: lockName(), ...o }); return [ok, said.join("\n"), (Date.now() - t0) / 1000]; },
  locked: async (s, o) => {
    const { lockedLaunch, closeSaid } = await at("locked-launch.mjs"), f = path.join(s.dir, "launcher.ps1"), t0 = Date.now(); fs.writeFileSync(f, "param([string]$Workspace)\n'LAUNCHED'\nexit 0\n");
    const run = lockedLaunch(f, s.dir, { lockName: lockName(), closePid: s.pid, ...o });
    const r = spawnSync("powershell", run.args, { encoding: "utf8", windowsHide: true, timeout: 240000, env: { ...process.env, ...run.env } });
    assert.equal(r.status, /^LAUNCHED\r?$/m.test(r.stdout) ? 0 : 5, r.stdout + r.stderr);
    return [r.status === 0, r.stdout.split(/\r?\n/).map((l) => closeSaid(l, s.pid)).filter(Boolean).join("\n"), (Date.now() - t0) / 1000];
  },
};
const A = "asked whether to save SUB_A [M]; answered Save", LEFT = "nothing was force-stopped or reopened, so nothing in it is lost";
const LOST = "force-stopped it and its children; any unsaved edit in it is lost\nforce-stopped: ", held = (w) => `didn't close: it answers, but a window holds it open (${w}) that isn't answered here; ${LEFT}`;
// each: the stand-in, its seconds, the times given, whether it is closed, what is said in order, the stand-in's log
const cases = [
  ["each save question is answered Save, and a save longer than the wait is waited for", "ask", 0, {}, true, [A, "asked whether to save Home [M]; answered Save", "closed: "], ["SUB_A [M] Save", "SUB_A [M] on disk", "Home [M] Save", "Home [M] on disk", "ended"]],
  ["another question is named with its text and left", "other", 0, {}, false, [held('Question: "Close the app (é)?"')], []],
  ["a save question open before is a person's: named and left", "before", 0, {}, false, [held('Question: "Do you want to save the changes to SUB_A [M]?"')], ["ready"]],
  ["its Crash Report box is closed on the way, unsent, and that is said", "report", 0, { waitSeconds: 20 }, true, ["Crash Report box", "unsent"], ["box asked to close", "box closed, pressed ''", "ended"]],
  ["a Crash Report box that won't close is named", "reportstays", 0, {}, false, [held('Crash Report: "We detected that something went wrong"')], ["box asked to close"]],
  ["the debugger's error box is closed on the way, and that is said", "debugger", 0, { waitSeconds: 20 }, true, ["error box about its debugger; closed it", "closed: "], ["box closed, pressed 'Close'", "ended"]],
  ["the debugger's error box that won't close is named", "debuggerstays", 0, {}, false, [held('Error: "An error occurred while communicating with the debugger. Error message: An error occurred while processing the response from the Debugger."')], ["box asked to close"]],
  ["another Error box is named with its text, not closed", "errorbox", 0, {}, false, [held('Error: "An error occurred while saving."')], []],
  ["one that answers and stays open is left", "refuses", 0, {}, false, [`didn't close: it answers, and no window holds it (it may still be saving); ${LEFT}`], []],
  ["a save that fails with a box of its window's: the box is named with its text, not closed", "failowned", 0, { maxSeconds: 25 }, false, [A, held('Error: "The document could not be saved"')], ["SUB_A [M] Save"]],
  ["a save that fails with a box without an owner: the same", "failownerless", 0, { maxSeconds: 25 }, false, [A, held('Error: "The document could not be saved"')], ["SUB_A [M] Save"]],
  ["a second question about a document already answered Save is left", "again", 0, { maxSeconds: 25 }, false, [A, held('Question: "Do you want to save the changes to SUB_A [M]?"')], ["SUB_A [M] Save"]],
  ["a slow save that goes on answering is waited for", "slow", 12, { maxSeconds: 90 }, true, [A, "closed: "], ["SUB_A [M] Save", "on disk", "ended"]],
  ["a slow save that doesn't answer meanwhile is waited for", "busy", 15, { maxSeconds: 90 }, true, [A, "closed: "], ["SUB_A [M] Save", "on disk", "ended"]],
  ["a slow save still answering when the time is up is left", "slow", 90, { maxSeconds: 20 }, false, [A, "didn't close: it answers, and no window holds it (it may still be saving)"], ["SUB_A [M] Save"]],
  ["one that went silent just before the time is up is left, and that is said", "ending", 10, { waitSeconds: 15, maxSeconds: 24 }, false, [A, "too short a time to tell a hang from a long save"], ["SUB_A [M] Save"]],
  ["one that ends with an error code after the Save: the save is said not to be certain", "crash", 0, {}, true, [A, "ended with exit code 3, so whether everything in it was saved isn't certain", "closed: "], ["SUB_A [M] Save"]],
  ["a splash that goes: the main window that comes is asked", "splash", 0, { waitSeconds: 15 }, true, ["closed: "], ["ended"]],
  ["one that doesn't answer is force-stopped, and any unsaved edit is said to be lost", "frozen", 0, { waitSeconds: 8 }, true, [`doesn't answer and didn't close when asked; ${LOST}`], []],
  ["one with no window left is force-stopped, and that is said", "gone", 0, {}, true, [`is still running but has no window left, so nothing in it can be answered; ${LOST}`], ["ended"]],
  ["a look that blocks and comes back: the questions that come then are answered", "reads", 8, { waitSeconds: 20, maxSeconds: 120 }, true, [A, "asked whether to save Home [M]; answered Save", "closed: "], ["read", "read done", "SUB_A [M] Save", "SUB_A [M] on disk", "Home [M] Save", "Home [M] on disk", "ended"]],
  ["a look that never comes back holds nothing up: silent, it is force-stopped in time", "reads", 170, { waitSeconds: 10, maxSeconds: 60 }, true, [`doesn't answer and didn't close when asked; ${LOST}`], ["read"], 60],
  ["a look that never comes back holds nothing up: answering, it is left open in time", "pane", 170, { waitSeconds: 5, maxSeconds: 20 }, false, [`it answers, and no window holds it (it may still be saving); also open: Pane; ${LEFT}`], ["read"], 60],
];
// On a busy machine a short limit came before the question was answered (SPB-311). So how slow the machine is gets measured while such
// a case runs, by something that has nothing to do with the script: how long a PowerShell takes to start and load what the script
// loads. Only where that took over twice its usual time, and the case ran until its limit, does a failed one get a second go (never one that
// closed what had to stay open), its times longer by as much, up to
// 2.5 times. On a machine that isn't slow, a script that takes too long fails at once.
const SHORT = 25, USUAL_MS = 500, YARDSTICK = `const { spawnSync } = require("child_process"); for (;;) { const t = Date.now(); spawnSync("powershell", ["-NoProfile", "-Command", "Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; [void][Windows.Automation.AutomationElement]::RootElement"], { windowsHide: true }); console.log(Date.now() - t); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500); }`;
function yardstick() {
  const c = spawn(process.execPath, ["-e", YARDSTICK], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true }), took = []; c.stdout.on("data", (d) => took.push(...String(d).trim().split(/\s+/).map(Number)));
  // the middle one: a single slow start says little
  return async () => { await wait(100); c.kill(); return (took.sort((a, b) => a - b)[Math.floor(took.length / 2)] ?? 0) / USUAL_MS; };
}
for (const [way, close] of Object.entries(ways)) for (const [what, mode, secs, o, closed, want, log, within] of cases) test(`${way}: ${what}`, { skip, timeout: 300000 }, async (t) => {
  let ranOut = false; const slow = o.maxSeconds <= SHORT ? yardstick() : async () => 0;
  try { await go(1); } catch (e) {
    const by = await slow(); if (!(e instanceof assert.AssertionError) || !ranOut || by < 2) throw e;
    t.diagnostic(`the machine is ${by.toFixed(1)} times as slow as usual, so once more with longer times: ${e.message}`); await go(Math.min(2.5, by));
  } finally { await slow(); }
  async function go(times) {
  const s = await standIn(t, mode, Math.round(secs * times)), [ok, said, took] = await close(s, { waitSeconds: 3, maxSeconds: 60, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * times)])) });
  ranOut = took >= o.maxSeconds * times && !(ok && !closed);
  assert.equal(ok, closed, said); assert.equal(alive(s.pid), !closed, said);
  let i = 0; for (const w of want) { const j = said.indexOf(w, i); assert.ok(j >= 0, `not said (in order): ${w}\n${said}`); i = j + w.length; }
  assert.equal(said.split("\n").length, want.length + (want.at(-1).includes("\n") ? 1 : 0), said); assert.doesNotMatch(said, closed ? /Hand it to Josh/ : /force-stopped it/);
  assert.deepEqual(s.log().filter(Boolean), log); if (within) assert.ok(took < within * times, `${took} s`);
  }
});

test("one whose windows can't be seen from here isn't stopped, by either way; one in another Windows session isn't even asked", { skip, timeout: 240000 }, async (t) => {
  for (const [way, close] of Object.entries(ways)) {
    const s = await standIn(t, "ask", 0, true), [ok, said] = await close(s, { waitSeconds: 3, maxSeconds: 30 });
    assert.equal(ok, false, way); assert.match(said, /^studiopro pid \d+ didn't close: no window of it can be seen from here, [^\n]*nothing was force-stopped or reopened[^\n]*$/); assert.ok(alive(s.pid), way); assert.deepEqual(s.log().filter(Boolean), []);
  }
  const r = spawnSync("powershell", ["-NoProfile", "-Command", `. '${path.join(AUTO, "close-save.ps1").replaceAll("'", "''")}'; Get-OtherSession ([pscustomobject]@{ SessionId = 7777 }); "same:$(Get-OtherSession (Get-Process -Id $PID))"`], { encoding: "utf8", windowsHide: true });
  assert.match(r.stdout, /^it is open in another Windows session \(7777; this runs in \d+\)[^\n]*Run this in that session\r?\nsame:\r?\n$/);
  const { closeStep, closeSaid } = await at("locked-launch.mjs"), step = closeStep({ id: "1", seconds: "1", dir: "'x'", polite: true }).join("\n"); assert.ok(step.indexOf("OTHER-SESSION") > 0 && step.indexOf("OTHER-SESSION") < step.indexOf("Close-AnsweringSave $p"));
  assert.equal(closeSaid("OTHER-SESSION it is there", 5), "studiopro pid 5 wasn't closed: it is there");
});

for (const [name, close] of Object.entries(ways)) test(`--no-force (${name}): the debugger's error box is named and not pressed; another Error box isn't taken for it`, { skip, timeout: 240000 }, async (t) => {
  for (const [mode, named] of [["debugger", true], ["errorbox", false]]) {
    const s = await standIn(t, mode), [ok, said] = await close(s, { waitSeconds: 2, polite: true });
    assert.equal(ok, false); assert.equal(/shows an error box about its debugger, .*press Close on it there/.test(said), named, said); assert.match(said, /didn't close when asked/); assert.deepEqual(s.log(), []); assert.ok(alive(s.pid));
  }
});

test("--no-force: a save question is left for Josh, unanswered", { skip, timeout: 240000 }, async (t) => {
  const { closeStudioPro } = await at("revive.mjs"), s = await standIn(t, "ask"), said = [];
  assert.equal(await closeStudioPro(s.pid, (m) => said.push(m), { lockName: lockName(), waitSeconds: 2, polite: true }), false);
  assert.match(said.join("\n"), /^studiopro pid \d+ didn't close when asked \(a save prompt[^\n]*Hand it to Josh[^\n]*$/); assert.ok(alive(s.pid)); assert.deepEqual(s.log().filter(Boolean), []);
});
test("the open scripts close a Crash Report box unsent, say so, and leave Studio Pro open; one that stays is named with what to do (SPB-306)", { skip, timeout: 240000 }, async (t) => {
  const look = (pid) => spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `. '${path.join(OSP, "launch-core.ps1").replaceAll("'", "''")}'; Close-OpenCrashReport ${pid}`], { encoding: "utf8", windowsHide: true }).stdout.trim();
  const s = await standIn(t, "report"); assert.equal(look(s.pid), "closed Studio Pro's Crash Report box, unsent"); assert.deepEqual(s.log(), ["box asked to close", "box closed, pressed ''"]); assert.equal(look(s.pid), "", "none left: nothing said"); assert.ok(alive(s.pid));
  const n = await standIn(t, "reportstays"); assert.match(look(n.pid), /^Studio Pro's Crash Report box is still open: close it there with the X in its corner/); assert.ok(alive(n.pid));
});
test("the open scripts deal with that box however the open ends: no connection, a port that isn't its own or can't be told (SPB-306)", { skip, timeout: 240000 }, (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "open-ends-")); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  for (const f of [path.join(AUTO, "open-app.ps1"), path.join(OSP, "open-studio-pro.ps1")]) {
    // the script's own end, from the wait for the connection on
    const text = fs.readFileSync(f, "utf8"), at = text.search(/^\s*\$mcp = Wait-AppMcp/m); assert.ok(at > 0, f); const end = text.slice(at), outer = /^\} finally \{ Exit-UiInputLock/m.test(end);
    for (const [name, ok, mine, code] of [["no connection", "$false", "$true", 1], ["not its port", "$true", "$false", 1], ["port unknown", "$true", "$null", 1], ["open", "$true", "$true", 0]]) {
      const p = path.join(d, "x.ps1"); fs.writeFileSync(p, `$a = $p = [pscustomobject]@{ port = 1; sideBySide = $true; version = 'v' }; $cfg = [pscustomobject]@{ version = 'v' }; $App = $name = 'App'; $owner = [pscustomobject]@{ Id = 7 }; $others = @()
function Wait-AppMcp { [pscustomobject]@{ ok = ${ok}; line = 'mcp' } }; function Stop-PortGuard { }; function Get-McpFix { 'fix' }; function Test-PortServedBy { ${mine} }; function Get-VersionMcpPorts { @() }; function Compare-VersionMcpPorts { }
function Exit-VersionLaunch { }; function Exit-UiInputLock { }; function Close-OpenCrashReport([int]$Id) { "BOX $Id" }
${outer ? "try {\n" : ""}try {\n${end}`);
      const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", p], { encoding: "utf8", windowsHide: true }); assert.equal(r.status, code, `${f} ${name}: ${r.stderr}`); assert.equal(r.stdout.split("BOX 7").length, 2, `${f} ${name}: ${r.stdout}`);
    }
  }
});
test("a number that has gone to another process is not closed", { skip, timeout: 240000 }, async (t) => {
  for (const [way, close] of Object.entries(ways)) {
    const s = await standIn(t, "refuses"), [ok, said] = await close(s, { started: "133000000000000000" });
    assert.equal(ok, false, way); assert.match(said, /^not closing the Studio Pro that had the app: pid \d+ is another process now \(powershell, started [\d:]+\); nothing was closed or reopened\. Run this again$/); assert.ok(alive(s.pid));
  }
});

// the loop with stand-ins for Windows and the clock: a look at the clock is 0.1 s, a sleep its time, a question Windows doesn't get an answer to 5 s
const timed = (stub, args = "") => {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `
$ErrorActionPreference = 'Stop'
. '${path.join(AUTO, "close-save.ps1").replaceAll("'", "''")}'
$script:t = $script:t0 = [datetime]'2026-01-01'; $script:requests = 0; $script:pings = 0; $script:last = $null
function Secs { ($script:t - $script:t0).TotalSeconds }
function Get-Date { $script:t = $script:t.AddSeconds(0.1); $script:t }
function Start-Sleep { param($Seconds) $script:t = $script:t.AddSeconds($Seconds) }
$wins = @([pscustomobject]@{ Handle = 5; Title = 'main' })
function Get-CloseWindows { $wins }
function Get-CloseMain { 5 }
function Send-CloseRequest { $script:requests++ }
function Test-CloseAnswers { $script:pings++; $ok = Answers; if (-not $ok) { $script:t = $script:t.AddSeconds(5) }; $script:last = $ok; $ok }
function Answers { $true }
function Test-CloseEnabled { $true }
function Start-CloseLook($w, $s) { Look $w $s; $null }
function Look { }
$p = [pscustomobject]@{ Id = 1; HasExited = $false }; $p | Add-Member ScriptMethod Refresh { }
${stub}
$r = @(Close-AnsweringSave $p ${args})
@{ secs = Secs; requests = $script:requests; last = $script:last; outcome = $r[-1].Outcome; said = @($r | Where-Object { $_ -is [string] }) } | ConvertTo-Json -Compress`], { encoding: "utf8", windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout);
};
test("the times: hung is 60 s without an answer up to the stop itself; a save has all there is; nothing passes the outer limit", { skip }, async () => {
  const { CLOSE_S, closeStep } = await at("locked-launch.mjs"), { REOPEN_STEPS_S } = await at("revive.mjs"); assert.equal(REOPEN_STEPS_S.close, CLOSE_S.limit);
  const near = (r, a, b) => assert.ok(r.secs >= a && r.secs <= b, `${r.secs} s, not ${a} to ${b}`), over = 10 + 5;   // a last round, and the last question
  const args = `-Seconds ${CLOSE_S.wait} -MaxSeconds ${CLOSE_S.max}`; assert.match(closeStep({ id: "1", seconds: String(CLOSE_S.wait), dir: "'x'" }).join("\n"), new RegExp(`Close-AnsweringSave \\$p ${args} -Since \\(Get-Process -Id \\$PID\\)\\.StartTime`));
  const idle = timed("", args); near(idle, 60, 65); assert.equal(idle.outcome, "Open"); assert.ok(idle.requests >= 4 && idle.requests <= 5, "asked again every 15 s");
  const hung = timed("function Answers { $false }", args); near(hung, 60, 80); assert.deepEqual([hung.outcome, hung.requests, hung.last], ["Silent", 1, false]);
  // busy for 50 s and then answering again isn't hung; nor is one that answers the last question
  assert.equal(timed("function Answers { (Secs) -gt 50 }", args).outcome, "Open");
  const last = timed("function Answers { (Secs) -gt 62 }", args); assert.equal(last.outcome, "Open");
  const SAVE = "$wins += [pscustomobject]@{ Handle = 6; Title = 'Question' }; $script:first = $true; function Look($w, $s) { if ($script:first) { $script:first = $false; $s.Answered.Enqueue('A [M]') } }";
  const saving = timed(SAVE, args); near(saving, CLOSE_S.max, CLOSE_S.max + over); assert.deepEqual([saving.outcome, saving.said, saving.requests], ["Open", ["A [M]"], 1]);
  const busy = timed(`${SAVE}; function Answers { (Secs) -lt 5 }`, args); near(busy, CLOSE_S.max, CLOSE_S.max + over); assert.equal(busy.outcome, "Silent");
  // loading that took long comes off the time, and what is left still ends inside the limit
  const late = timed(`${SAVE}; $since = $script:t0; $script:t = $script:t.AddSeconds(100); function Answers { (Secs) -lt 105 }`, `${args} -Since $since`); near(late, CLOSE_S.max, CLOSE_S.max + over);
  assert.ok(CLOSE_S.max + over + CLOSE_S.kill < CLOSE_S.limit);
});
