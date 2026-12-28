// The tests that need the screen are the ones screen-helpers.mjs names, and they are skipped, saying why, while an agent has
// the mouse and keyboard (SPB-311). Shows no window itself, and asks about a lock of its own, never the machine's.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { OFF_SCREEN, SCREEN_TESTS, SHOWN, needsScreen, onScreen, screenInUse } from "./screen-helpers.mjs";
import { removeTemp, stopChild } from "./temp-helpers.mjs";

const HERE = import.meta.dirname, read = (f) => fs.readFileSync(path.join(HERE, f), "utf8");

test("every test file that shows a window is named, and every fixture that has one is sorted", () => {
  const WINDOW = /\.ShowDialog\(|\.Show\(|Application\]::Run\(/, FN = /(?:^|\n)(?:async )?function (\w+)\([^\n]*\{\n([\s\S]*?)\n\}/g;
  const fixtures = fs.readdirSync(path.join(HERE, "fixtures")).filter((f) => f.endsWith(".ps1") && WINDOW.test(read(path.join("fixtures", f))));
  assert.deepEqual(fixtures.sort(), [...SHOWN, ...OFF_SCREEN].sort(), "a new one goes into SHOWN or OFF_SCREEN (screen-helpers.mjs)");
  for (const f of OFF_SCREEN) assert.match(read(path.join("fixtures", f)), /-9000|-\d{4,}/, `${f} keeps its windows far off the screen`);
  // a window a test makes itself, in PowerShell inside it: a Windows Forms or a WPF one, unless each is placed far off the screen
  const inline = (t) => { const made = t.match(/New-Object (?:System\.)?Windows\.(?:Forms\.Form|Window)\b/g)?.length ?? 0; return made > (t.match(/\.Left = -\d{4,}/g)?.length ?? 0) && WINDOW.test(t); };
  const shows = (t) => SHOWN.some((f) => t.includes(`"${f}"`)) || inline(t);
  const wpf = "$w = New-Object Windows.Window; $w.Show()"; assert.ok(shows(wpf)); assert.ok(!shows(wpf.replace("; ", "; $w.Left = -9000; "))); assert.ok(shows("$f = New-Object System.Windows.Forms.Form; $null = $f.ShowDialog()"));
  const files = fs.readdirSync(HERE).filter((f) => f.endsWith(".test.mjs") && f !== path.basename(import.meta.filename) && shows(read(f)));
  assert.deepEqual(files.sort(), Object.keys(SCREEN_TESTS).sort());
  // whatever starts one asks for the screen first, so a test that isn't defined with onScreen fails at once
  for (const f of files) { const all = [...read(f).replace(/\r\n/g, "\n").matchAll(FN)].filter(([whole]) => shows(whole)); assert.ok(all.length, f); for (const [, name, body] of all) assert.match(body, /^\s*needsScreen\(\);/, `${f} ${name}`); }
});

test("in use: skipped with the reason and never run; free: run; a failure stays a failure, with a screen taken meanwhile said beside it", async () => {
  const go = async (uses, fn = () => "ran") => { const said = [], t = { skip: (why) => { said.push(`skip: ${why}`); }, diagnostic: (m) => said.push(m) }; let ran = false, threw = null;
    try { await onScreen("x", {}, () => { ran = true; needsScreen(); return fn(); }, { inUse: () => uses.shift() ?? null, define: (n, o, f) => f(t) }); } catch (e) { threw = e.message; } return { said, ran, threw }; };
  assert.deepEqual(await go(["an agent has it"]), { said: ["skip: an agent has it"], ran: false, threw: null });
  assert.deepEqual(await go([null]), { said: [], ran: true, threw: null });
  const bad = () => { throw new Error("wrong row"); };
  assert.deepEqual(await go([null, null], bad), { said: [], ran: true, threw: "wrong row" });
  assert.deepEqual(await go([null, "an agent has it"], bad), { said: ["while this ran, an agent has it"], ran: true, threw: "wrong row" });
  assert.throws(needsScreen, /define the test with onScreen/);
});

test("the machine's input lock is looked at, never taken: free, held (with who, from its record), free again when its holder has gone", { skip: process.platform !== "win32" && "Windows only", timeout: 300000 }, async () => {
  const name = `Global\\agentic-input-test-${crypto.randomUUID()}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), "screen-lock-")), record = path.join(dir, "input.lock"), lib = path.join(HERE, "..", "skills", "autonomous", "scripts", "input-lock.ps1");
  assert.equal(screenInUse({ name, record }), null, "free, looked at before the taker is started: on a busy machine it could have it already");
  // a real taker, holding it until its input ends
  const holder = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `. '${lib}'; $l = Enter-InputLock -Name '${name}' -RecordPath '${record}' -Suite 'mendix-agentic' -Purpose 'a stand-in' -MaxSeconds 600; 'held'; $null = [Console]::In.ReadLine(); Exit-InputLock $l; 'let go'; $null = [Console]::In.ReadLine()`], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
  let out = ""; holder.stdout.on("data", (d) => { out += d; });
  const until = async (re) => { while (!re.test(out)) { assert.equal(holder.exitCode, null, `the holder ended: ${out}`); await new Promise((r) => setTimeout(r, 50)); } };
  try {
    await until(/held/);
    assert.equal(screenInUse({ name, record }), `the screen is in use: an agent has the mouse and keyboard on this machine (mendix-agentic, a stand-in, pid ${holder.pid})`);
    fs.rmSync(record); assert.match(screenInUse({ name, record }), /on this machine$/);
    holder.stdin.write("\n"); await until(/let go/);
    assert.equal(screenInUse({ name, record }), null, "let go, its process still running");
  } finally { await stopChild(holder); removeTemp(dir); }
});
