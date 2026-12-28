// SPB-333: the scripts that change Studio Pro's settings file wait while another program is writing it, and say so when it
// stays busy, with nothing changed. On made-up settings files in a temp folder, never Studio Pro's own.
// Run with: node --test plugins/mendix-agentic/test/settings-busy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { removeTemp, stopChild } from "./temp-helpers.mjs";

const PLUGIN = path.join(import.meta.dirname, ".."), AUTO = path.join(PLUGIN, "skills", "autonomous", "scripts"), TOOL = path.join(PLUGIN, "..", "..", "planning", "tools", "set-mcp-port.mjs");
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), V = "11.99.9";

function settings(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-busy-")), file = path.join(dir, "Mendix", "Settings.sqlite"), mpr = path.join(dir, "App.mpr"); t.after(() => removeTemp(dir));
  fs.mkdirSync(path.dirname(file)); fs.writeFileSync(mpr, "");
  const db = new DatabaseSync(file); db.exec("create table ModelerSettings (Version text, Settings text)");
  db.prepare("insert into ModelerSettings values (?, ?)").run(V, JSON.stringify({ McpServerPort: 7700, Theme: "x", ProjectSpecificSettings: { [mpr]: { ActiveConfigurationID: "old" } } })); db.close();
  // node plays mx: `node dump-mpr ... --output-file <file> <mpr>` runs this
  fs.writeFileSync(path.join(dir, "dump-mpr"), `require("fs").writeFileSync(process.argv[process.argv.indexOf("--output-file") + 1], JSON.stringify({ configurations: [{ $Type: "Settings$Configuration", $ID: "new", name: "Tests" }] }));`);
  const row = () => { const d = new DatabaseSync(file, { readOnly: true }); try { return JSON.parse(d.prepare("select Settings from ModelerSettings").get().Settings); } finally { d.close(); } };
  const run = (script, ...args) => { const c = spawn(process.execPath, ["--no-warnings", script, ...args], { cwd: dir, env: { ...process.env, LOCALAPPDATA: dir, MENDIX_MX: process.execPath }, windowsHide: true }), from = Date.now(); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); return new Promise((r) => c.on("close", (code) => r({ code, out, ms: Date.now() - from }))); };
  return { dir, file, mpr, row, run, backups: () => { try { return fs.readdirSync(path.join(dir, "Mendix", "settings-backups")); } catch { return []; } } };
}
const scripts = {
  "set-mcp-port.mjs": (s) => [[path.join(AUTO, "set-mcp-port.mjs"), V, "7801"], (r) => assert.equal(r.McpServerPort, 7801)],
  "set-run-config.mjs": (s) => [[path.join(AUTO, "set-run-config.mjs"), V, s.mpr, "Tests"], (r) => assert.equal(r.ProjectSpecificSettings[s.mpr].ActiveConfigurationID, "new")],
};
if (fs.existsSync(TOOL)) scripts["planning/tools/set-mcp-port.mjs"] = () => [[TOOL, V, "7801"], (r) => assert.equal(r.McpServerPort, 7801)];

for (const [name, of] of Object.entries(scripts)) {
  test(`${name} waits for a settings file another program is writing, and what that wrote stays`, { timeout: 60000 }, async (t) => {
    const s = settings(t), [args, check] = of(s), db = new DatabaseSync(s.file); db.exec("BEGIN IMMEDIATE");
    const run = s.run(...args); await wait(3000);
    // the other program's own change, made while the script waits
    const theirs = JSON.parse(db.prepare("select Settings from ModelerSettings").get().Settings); theirs.Theme = "theirs"; db.prepare("update ModelerSettings set Settings = ?").run(JSON.stringify(theirs)); db.exec("COMMIT"); db.close();
    const r = await run; assert.equal(r.code, 0, r.out); assert.ok(r.ms >= 2900, `${r.ms} ms`); check(s.row()); assert.equal(s.row().Theme, "theirs");
    const { backup } = JSON.parse(r.out); const b = new DatabaseSync(backup, { readOnly: true }); assert.equal(JSON.parse(b.prepare("select Settings from ModelerSettings").get().Settings).Theme, "theirs", "the backup is the file as it was right before"); b.close();
  });
  test(`${name}: one that stays busy is named, with what holds it up, and nothing is changed`, { timeout: 60000 }, async (t) => {
    const s = settings(t), [args] = of(s), was = fs.readFileSync(s.file), db = new DatabaseSync(s.file); db.exec("BEGIN IMMEDIATE");
    const r = await s.run(...args); db.exec("ROLLBACK"); db.close();
    assert.equal(r.code, 1, r.out); assert.match(r.out, /^ERROR: .*Settings\.sqlite stayed busy for 10 s: another program is using it \(a Studio Pro saving its settings, or another launch\), so nothing was changed\. .*run this again \(database is locked\)\r?\n$/);
    assert.ok(r.ms >= 9500 && r.ms < 30000, `${r.ms} ms`); assert.ok(fs.readFileSync(s.file).equals(was)); assert.deepEqual(s.backups(), []);
  });
}

test("a program that has the file to itself is waited for too", { skip: process.platform !== "win32", timeout: 60000 }, async (t) => {
  const s = settings(t), [args, check] = scripts["set-mcp-port.mjs"](s);
  const c = spawn("powershell", ["-NoProfile", "-Command", `$f = [IO.File]::Open('${s.file.replaceAll("'", "''")}', 'Open', 'ReadWrite', 'None'); 'held'; Start-Sleep 3; $f.Close()`], { windowsHide: true }); t.after(() => stopChild(c));
  await new Promise((r) => c.stdout.once("data", r)); const r = await s.run(...args); assert.equal(r.code, 0, r.out); assert.ok(r.ms >= 2000, `${r.ms} ms`); check(s.row());
});

test("a file that can't be written: said, and nothing is changed", { skip: process.platform !== "win32", timeout: 60000 }, async (t) => {
  const s = settings(t); fs.chmodSync(s.file, 0o444); const r = await s.run(...scripts["set-mcp-port.mjs"](s)[0]); fs.chmodSync(s.file, 0o666);
  assert.equal(r.code, 1); assert.match(r.out, /^ERROR: .*Settings\.sqlite couldn't be written for 10 s: .*or it is read-only\. Nothing was changed/); assert.equal(s.row().McpServerPort, 7700);
});

test("no settings file: said, and none is made", async (t) => {
  const s = settings(t); fs.rmSync(s.file); const r = await s.run(...scripts["set-mcp-port.mjs"](s)[0]);
  assert.equal(r.code, 1); assert.match(r.out, /^ERROR: no .*Settings\.sqlite: /); assert.equal(fs.existsSync(s.file), false);
});

test("what set-run-config.mjs refuses or can't set yet leaves the file as it was", async (t) => {
  const s = settings(t), script = path.join(AUTO, "set-run-config.mjs"), was = fs.readFileSync(s.file), other = path.join(s.dir, "Other.mpr"), moved = path.join(s.dir, "x", "App.mpr"); fs.writeFileSync(other, ""); fs.mkdirSync(path.dirname(moved)); fs.writeFileSync(moved, "");
  const never = await s.run(script, V, other, "Tests"); assert.equal(never.code, 3, never.out); assert.match(never.out, /^NOT SET: .*has never opened/);
  const alike = await s.run(script, V, moved, "Tests"); assert.equal(alike.code, 1); assert.match(alike.out, /^ERROR: .*has some for .*App\.mpr; if that's this app under another path/);
  const row = await s.run(script, "11.1.1", s.mpr, "Tests"); assert.equal(row.code, 1); assert.match(row.out, /^ERROR: no settings row for Studio Pro 11\.1\.1/);
  assert.ok(fs.readFileSync(s.file).equals(was));
});
