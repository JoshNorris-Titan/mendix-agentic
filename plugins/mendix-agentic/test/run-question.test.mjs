// Studio Pro's question about unsaved documents when the app is started: what is pressed, what is said, and that a
// question from another step is left alone. The real functions run on stand-in windows (fixtures/run-question-harness.ps1).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), SCRIPTS = path.join(HERE, "..", "skills", "autonomous", "scripts");
const harness = (...args) => spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(HERE, "fixtures", "run-question-harness.ps1"), "-Scripts", SCRIPTS, ...args], { encoding: "utf8" });
const skip = process.platform !== "win32";

test("run-question.ps1: Save and continue for a run's own question, nothing pressed on any other", { skip }, () => {
  const r = harness(); assert.equal(r.status, 0, r.stdout + r.stderr);
  const c = Object.fromEntries(JSON.parse(r.stdout).map((x) => [x.name, x])), SAVE = "Save and continue";
  assert.deepEqual([c.one.pressed, c.one.said], [SAVE, "SAVED: Studio Pro asked to save Microflow 'M.A' before it ran the app; answered Save and continue"]);
  assert.match(c.two.said, /save Microflow 'M\.A', Page 'M\.B' before/); assert.match(c.buttons.said, /save Microflow 'M\.A' before/);
  assert.equal(c.look.pressed, ""); assert.match(c.look.said, /^ASKED: Studio Pro already asks .*Nothing was pressed/);
  for (const n of ["look, none", "none"]) assert.deepEqual([c[n].pressed, c[n].said], ["", ""], n);
  assert.equal(c.other.pressed, ""); assert.match(c.other.said, /^ASKED: .*'Close the app\?'/);
  assert.equal(c["late words"].pressed, SAVE); assert.match(c["late words"].said, /^SAVED:/);
  assert.equal(c["no words"].pressed, ""); assert.match(c["no words"].said, /^ASKED:/);
  assert.equal(c.stuck.pressed, SAVE); assert.match(c.stuck.said, /^ASKED: .*still open 15 s after/);
  assert.match(c["no button"].said, /^ASKED: .*couldn't be answered: nothing to press/);
  assert.match(c["no button, a person closed it"].said, /^GONE: .*unknown/);
});

test("run-app.ps1 gives up the input lock for the answer, takes it back, and goes on or fails by what was said", { skip }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-runq-"));
  const loop = (kind, says, code = 0) => {
    fs.writeFileSync(path.join(dir, "run-question.ps1"), `param([string]$Mpr)\nif ($env:HARNESS_LOCK) { 'the lock was still held'; exit 1 }\n${says}\nexit ${code}\n`);
    const r = harness("-Loop", kind, "-Child", dir); return { status: r.status, out: r.stdout + r.stderr };
  };
  try {
    const saved = loop("saved", "\"SAVED: $Mpr\""); assert.equal(saved.status, 0, saved.out); assert.match(saved.out, /SAVED: C:\\a b\\My App\.mpr\r?\nstarted: /);
    const gone = loop("closed", ""); assert.equal(gone.status, 0, gone.out); assert.match(gone.out, /^started: /);
    const asked = loop("asked", "'ASKED: x'"); assert.equal(asked.status, 1); assert.match(asked.out, /^FAILED: ASKED: x/);
    const blind = loop("blind", "'no look'", 1); assert.equal(blind.status, 1); assert.match(blind.out, /^FAILED: no look/);
    const taken = loop("lock-taken", "'SAVED: y'"); assert.equal(taken.status, 1); assert.match(taken.out, /^SAVED: y\r?\nFAILED: .*may be starting.*another agent/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("run-app.ps1 looks for a question that is already open before it presses Run Locally", () => {
  const t = fs.readFileSync(path.join(SCRIPTS, "run-app.ps1"), "utf8"), look = t.indexOf("if ($first.Count) { Fail"), press = t.indexOf("Open-Menu $sp.Id 'Run' 'Run Locally'");
  assert.ok(look > 0 && look < press);
});
