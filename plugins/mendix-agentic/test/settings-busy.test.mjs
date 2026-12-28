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
import { pathToFileURL } from "node:url";
import { removeTemp, stopChild } from "./temp-helpers.mjs";

const PLUGIN = path.join(import.meta.dirname, ".."), AUTO = path.join(PLUGIN, "skills", "autonomous", "scripts"), TOOL = path.join(PLUGIN, "..", "..", "planning", "tools", "set-mcp-port.mjs");
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), V = "11.99.9";

function settings(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-busy-")), file = path.join(dir, "Mendix", "Settings.sqlite"), mpr = path.join(dir, "App.mpr"), others = [];
  t.after(() => { for (const d of others) try { d.close(); } catch { /* closed */ } removeTemp(dir); });
  // the other program: in the middle of a write until it commits; its COMMIT is tried again when it meets a reader
  const writer = () => {
    const d = new DatabaseSync(file); others.push(d); d.exec("BEGIN IMMEDIATE");
    return { d, commit: async () => { for (let i = 0; ; i++) try { d.exec("COMMIT"); break; } catch (e) { if (e.errcode !== 5 || i === 200) throw e; await wait(10); } d.close(); } };
  };
  fs.mkdirSync(path.dirname(file)); fs.writeFileSync(mpr, "");
  const db = new DatabaseSync(file); db.exec("create table ModelerSettings (Version text, Settings text)");
  db.prepare("insert into ModelerSettings values (?, ?)").run(V, JSON.stringify({ McpServerPort: 7700, Theme: "x", ProjectSpecificSettings: { [mpr]: { ActiveConfigurationID: "old" } } })); db.close();
  // node plays mx: `node dump-mpr ... --output-file <file> <mpr>` runs this
  fs.writeFileSync(path.join(dir, "dump-mpr"), `require("fs").writeFileSync(process.argv[process.argv.indexOf("--output-file") + 1], JSON.stringify({ configurations: [{ $Type: "Settings$Configuration", $ID: "new", name: "Tests" }] }));`);
  const row = () => { const d = new DatabaseSync(file, { readOnly: true }); try { return JSON.parse(d.prepare("select Settings from ModelerSettings").get().Settings); } finally { d.close(); } };
  const run = (script, ...args) => { const c = spawn(process.execPath, ["--no-warnings", script, ...args], { cwd: dir, env: { ...process.env, LOCALAPPDATA: dir, MENDIX_MX: process.execPath }, windowsHide: true }), from = Date.now(); let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); return new Promise((r) => c.on("close", (code) => r({ code, out, ms: Date.now() - from }))); };
  return { dir, file, mpr, row, run, writer, backups: () => { try { return fs.readdirSync(path.join(dir, "Mendix", "settings-backups")); } catch { return []; } } };
}
const scripts = {
  "set-mcp-port.mjs": (s) => [[path.join(AUTO, "set-mcp-port.mjs"), V, "7801"], (r) => assert.equal(r.McpServerPort, 7801)],
  "set-run-config.mjs": (s) => [[path.join(AUTO, "set-run-config.mjs"), V, s.mpr, "Tests"], (r) => assert.equal(r.ProjectSpecificSettings[s.mpr].ActiveConfigurationID, "new")],
};
if (fs.existsSync(TOOL)) scripts["planning/tools/set-mcp-port.mjs"] = () => [[TOOL, V, "7801"], (r) => assert.equal(r.McpServerPort, 7801)];

for (const [name, of] of Object.entries(scripts)) {
  test(`${name} waits for a settings file another program is writing, and what that wrote stays`, { timeout: 60000 }, async (t) => {
    const s = settings(t), [args, check] = of(s), { d: db, commit } = s.writer();
    const run = s.run(...args); await wait(3000);
    // the other program's own change, made while the script waits
    const theirs = JSON.parse(db.prepare("select Settings from ModelerSettings").get().Settings); theirs.Theme = "theirs"; db.prepare("update ModelerSettings set Settings = ?").run(JSON.stringify(theirs)); await commit();
    const r = await run; assert.equal(r.code, 0, r.out); assert.ok(r.ms >= 2900, `${r.ms} ms`); check(s.row()); assert.equal(s.row().Theme, "theirs");
    const { backup } = JSON.parse(r.out); const b = new DatabaseSync(backup, { readOnly: true }); assert.equal(JSON.parse(b.prepare("select Settings from ModelerSettings").get().Settings).Theme, "theirs", "the backup is the file as it was right before"); b.close();
  });
  test(`${name}: one that stays busy is named, with what holds it up, and nothing is changed`, { timeout: 60000 }, async (t) => {
    const s = settings(t), [args] = of(s), was = fs.readFileSync(s.file), { d: db } = s.writer();
    const r = await s.run(...args); db.exec("ROLLBACK"); db.close();
    assert.equal(r.code, 1, r.out); assert.match(r.out, /^ERROR: .*Settings\.sqlite stayed busy for 10 s: another program is using it \(a Studio Pro saving its settings, or another launch\), so nothing was changed\. .*run this again \(database is locked\)\r?\n$/);
    assert.ok(r.ms >= 9500 && r.ms < 30000, `${r.ms} ms`); assert.ok(fs.readFileSync(s.file).equals(was)); assert.deepEqual(s.backups(), []);
  });
}

test("while another program is in the middle of a save, the file isn't touched, so a save under way isn't refused", { timeout: 60000 }, async (t) => {
  const s = settings(t), [args, check] = scripts["set-mcp-port.mjs"](s), opened = path.join(s.dir, "opened"), count = path.join(s.dir, "count.mjs");
  fs.writeFileSync(count, `import fs from "node:fs"; import { DatabaseSync } from "node:sqlite"; const exec = DatabaseSync.prototype.exec;
    DatabaseSync.prototype.exec = function (q) { fs.appendFileSync(${JSON.stringify(opened)}, q); return exec.call(this, q); };`);
  const { d, commit } = s.writer(); d.prepare("update ModelerSettings set Settings = ?").run(JSON.stringify({ McpServerPort: 7755 })); assert.ok(fs.existsSync(`${s.file}-journal`));
  const run = s.run("--import", pathToFileURL(count).href, ...args); await wait(2000); assert.equal(fs.existsSync(opened), false); await commit();
  const r = await run; assert.equal(r.code, 0, r.out); check(s.row()); assert.ok(fs.existsSync(opened));
});

for (const mode of ["delete", "wal"]) test(`the backup is made while others can write; what is written meanwhile stays and is in the backup (journal mode ${mode})`, async (t) => {
  const s = settings(t), old = process.env.LOCALAPPDATA, d = new DatabaseSync(s.file, { timeout: 0 }), write = fs.writeFileSync, prepare = DatabaseSync.prototype.prepare; let saves = 0, asked = 0;
  t.after(() => { process.env.LOCALAPPDATA = old; fs.writeFileSync = write; DatabaseSync.prototype.prepare = prepare; try { d.close(); } catch { /* closed */ } });
  d.exec(`PRAGMA journal_mode = ${mode}`); const { changeSettings } = await import(pathToFileURL(path.join(PLUGIN, "lib", "settings-db.mjs")).href);
  // the other program saves, without waiting, while the first backup is made
  const save = () => { if (saves++) return; const r = JSON.parse(d.prepare("select Settings from ModelerSettings").get().Settings); d.prepare("update ModelerSettings set Settings = ?").run(JSON.stringify({ ...r, Theme: "theirs" })); };
  fs.writeFileSync = (f, ...a) => { if (String(f).endsWith(".bak")) save(); return write(f, ...a); };
  DatabaseSync.prototype.prepare = function (q) { if (q.startsWith("VACUUM")) save(); return prepare.call(this, q); };
  process.env.LOCALAPPDATA = s.dir; const { backup } = changeSettings(V, (x) => { asked++; return x.replace("7700", "7801"); });
  assert.deepEqual([asked, saves], [2, 2]); assert.deepEqual([s.row().McpServerPort, s.row().Theme], [7801, "theirs"]); assert.deepEqual(s.backups(), [path.basename(backup)]);
  const b = new DatabaseSync(backup, { readOnly: true }); try { const r = JSON.parse(b.prepare("select Settings from ModelerSettings").get().Settings); assert.deepEqual([r.McpServerPort, r.Theme], [7700, "theirs"]); } finally { b.close(); }
});

test("a backup that can't be written: said at once, naming the folder, and nothing is changed", async (t) => {
  const s = settings(t); fs.writeFileSync(path.join(s.dir, "Mendix", "settings-backups"), "a file"); const r = await s.run(...scripts["set-mcp-port.mjs"](s)[0]);
  assert.equal(r.code, 1); assert.match(r.out, /^ERROR: the backup couldn't be written in .*settings-backups, so nothing was changed: /); assert.ok(r.ms < 8000, `${r.ms} ms`); assert.equal(s.row().McpServerPort, 7700);
});

test("the backup is whole when the file is in WAL mode, its last changes still beside it", async (t) => {
  const s = settings(t), db = new DatabaseSync(s.file); t.after(() => { try { db.close(); } catch { /* closed */ } });
  db.exec("PRAGMA journal_mode = WAL"); db.exec("PRAGMA wal_autocheckpoint = 0"); db.prepare("update ModelerSettings set Settings = ?").run(JSON.stringify({ McpServerPort: 7755 })); assert.ok(fs.statSync(`${s.file}-wal`).size > 0);
  const r = await s.run(...scripts["set-mcp-port.mjs"](s)[0]); assert.equal(r.code, 0, r.out); db.close(); assert.equal(s.row().McpServerPort, 7801);
  const b = new DatabaseSync(JSON.parse(r.out).backup, { readOnly: true }); try { assert.equal(JSON.parse(b.prepare("select Settings from ModelerSettings").get().Settings).McpServerPort, 7755); } finally { b.close(); }
});

test("a journal a crash left doesn't stop it", async (t) => {
  const s = settings(t), [args, check] = scripts["set-mcp-port.mjs"](s); fs.writeFileSync(`${s.file}-journal`, "");
  const r = await s.run(...args); assert.equal(r.code, 0, r.out); check(s.row());
});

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
