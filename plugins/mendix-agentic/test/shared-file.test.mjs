// lib/shared-file.mjs: how long it waits for a file another program holds, and what a stopped writer leaves (SPB-311)
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DEAD_PID, removeTemp } from "./temp-helpers.mjs";
import { STALE_LOCK_MS, waitsEndBy, withLock, writeShared } from "../lib/shared-file.mjs";

const LIB = pathToFileURL(path.join(import.meta.dirname, "..", "lib", "shared-file.mjs")).href, dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-shared-")); after(() => removeTemp(dir));

test("a file held for good: each wait gives up, all of a hook's together within a part of its 30 s; nothing is left beside it", { skip: process.platform !== "win32", timeout: 120000 }, async (t) => {
  const f = path.join(dir, "held.json"); fs.writeFileSync(f, "old");
  const h = spawn("powershell.exe", ["-NoProfile", "-Command", `$f = [IO.File]::Open('${f}', 'Open', 'ReadWrite', 'None'); 'held'; Start-Sleep 100`], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true }); t.after(() => h.kill());
  await new Promise((r) => h.stdout.once("data", r));
  // the waits after-tool.mjs has at most in one go: three reads and three writes. On its own clock, so the machine's speed isn't in it
  const code = `const { readShared, writeShared } = await import(${JSON.stringify(LIB)}); const f = ${JSON.stringify(f)}; const ms = []; for (const go of [() => readShared(f), () => writeShared(f, "new"), () => readShared(f), () => writeShared(f, "new"), () => readShared(f), () => writeShared(f, "new")]) { const t = Date.now(); try { go(); ms.push("went through"); } catch (e) { ms.push(e.code, Date.now() - t); } } console.log(JSON.stringify(ms));`;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", windowsHide: true }), said = JSON.parse(r.stdout), ms = said.filter(Number.isFinite);
  assert.equal(ms.length, 6, r.stdout); assert.ok(ms[0] >= 1900, `long enough for a busy machine: ${ms}`); assert.ok(ms.reduce((a, b) => a + b, 0) < 12000, `${ms}`);
  assert.deepEqual(fs.readdirSync(dir), ["held.json"]);
});
test("what a stopped writer left is removed by the next write; a running one's, and other files, stay", () => {
  const f = path.join(dir, "l.json"), left = [`l.json.${DEAD_PID}.tmp`, `l.json.${process.ppid}.tmp`, "l.json.keep.tmp", `other.json.${DEAD_PID}.tmp`]; for (const n of left) fs.writeFileSync(path.join(dir, n), "x");
  writeShared(f, "new"); assert.equal(fs.readFileSync(f, "utf8"), "new"); assert.deepEqual(fs.readdirSync(dir).filter((n) => n.endsWith(".tmp")).sort(), left.slice(1).sort());
});

// SPB-329
test("a lock lets one at a time change a file; one a stopped process left doesn't hold the next up", () => {
  const f = path.join(dir, "k.json"), lock = `${f}.lock`, took = (go) => { const t = Date.now(); try { return [go(), Date.now() - t]; } catch (e) { return [e.code, Date.now() - t]; } };
  const left = (text, ago = 0) => { fs.writeFileSync(lock, text); const at = new Date(Date.now() - ago); fs.utimesSync(lock, at, at); }, get = () => took(() => withLock(f, () => "had it"));
  assert.equal(get()[0], "had it"); assert.equal(fs.existsSync(lock), false);
  assert.throws(() => withLock(f, () => { throw new Error("mine"); }), /mine/); assert.equal(fs.existsSync(lock), false, "let go after a failure too");
  left(`${DEAD_PID} 1 x`); let r = get(); assert.equal(r[0], "had it"); assert.ok(r[1] < 1000, `${r}`);
  // its number went to another process; and one stopped before it wrote its number in it
  left(`${process.ppid} 1 x`, STALE_LOCK_MS + 1000); r = get(); assert.equal(r[0], "had it"); assert.ok(r[1] < 1000, `${r}`);
  left("", 2000); assert.equal(get()[0], "had it");
  // taken over all the same: the one that lost it doesn't write, and leaves the other's lock
  assert.throws(() => withLock(f, (still) => { still(); fs.writeFileSync(lock, "another's"); still(); }), /was taken over/); assert.equal(fs.readFileSync(lock, "utf8"), "another's");
  left(`${process.ppid} 1 x`); r = get(); assert.equal(r[0], "EBUSY"); assert.ok(r[1] < 4000, `${r}`); assert.equal(fs.readFileSync(lock, "utf8"), `${process.ppid} 1 x`);
  // a hook near its limit waits no further than its end
  for (const [at, most] of [[Date.now() + 200, 450], [Date.now() - 1000, 200]]) { waitsEndBy(at); r = get(); assert.equal(r[0], "EBUSY"); assert.ok(r[1] < most, `${r}`); } waitsEndBy(Infinity);
  fs.rmSync(lock); assert.deepEqual(fs.readdirSync(dir).filter((n) => /\.old$|^k\.json\./.test(n)), []);
});
