// SPB-090: one place says where an app's model-service token is (lib/model-token.mjs tokenFileFor), every script that
// reads one goes through it, and none still builds the old %LOCALAPPDATA%\spb-box path.
// Run with: node --test plugins/mendix-agentic/test/model-token.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tokenFileFor, readModelToken, APP_NAME, isAppName } from "../lib/model-token.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("tokenFileFor names %LOCALAPPDATA%\\mendix-agentic\\<app>.model-token; readModelToken reads it or says what's missing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-token-"));
  try {
    assert.equal(tokenFileFor("app1", dir), path.join(dir, "mendix-agentic", "app1.model-token"));
    assert.throws(() => readModelToken("app1", dir), /no model service token for app1 at .*app1\.model-token/);
    fs.mkdirSync(path.join(dir, "mendix-agentic"));
    fs.writeFileSync(tokenFileFor("app1", dir), "8802 tok-123\r\n");
    assert.deepEqual(readModelToken("app1", dir), { file: tokenFileFor("app1", dir), port: 8802, token: "tok-123" });
    // review of SPB-090: a file that isn't "<port> <token>" with a real port is unreadable, said plainly
    for (const bad of ["8802", "", "   \r\n", "abc def", "0 tok", "65536 tok", "-1 tok", "88.5 tok", "8802x tok"]) {
      fs.writeFileSync(tokenFileFor("app1", dir), bad);
      assert.throws(() => readModelToken("app1", dir), /can't be read as "<port> <token>" with a port from 1 to 65535; open the app again/, JSON.stringify(bad));
    }
    fs.writeFileSync(tokenFileFor("app1", dir), "\uFEFF65535\ttok\n");
    assert.equal(readModelToken("app1", dir).port, 65535, "the port is a number");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("review of SPB-090: an app name that isn't one plain file-name part is refused, so the file stays in mendix-agentic", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-token-"));
  try {
    // SPB-122: a Windows device name, alone or before a dot, any case, isn't a file either ("CON.model-token" is the console)
    for (const bad of ["../escape", "..", "x/y", "x\\y", "a:b", "C:\\x", "a..b", "", " a", "a ", "a.", ".a", null, undefined, 5,
      "CON", "con", "PRN", "AUX", "NUL", "nul", "COM1", "com9", "COM0", "LPT1", "lpt9", "CON.x", "nul.app", "Aux.1", "NUL .a", "con  .x"]) {
      assert.throws(() => tokenFileFor(bad, dir), /can't name a model-service token/, JSON.stringify(bad));
      assert.throws(() => readModelToken(bad, dir), /can't name a model-service token/, JSON.stringify(bad));
    }
    for (const good of ["titan-time", "ameristar-orion-x", "app_1", "v1.2", "My App", "throwaway-1117", "console", "CON-app", "nul_2", "COM10", "LPT", "xCON", "con x"]) {
      assert.equal(path.dirname(tokenFileFor(good, dir)), path.join(dir, "mendix-agentic"), good);
    }
    assert.equal(fs.readdirSync(dir).length, 0, "nothing was written");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("review of SPB-090: LOCALAPPDATA unset, empty or relative is refused, not turned into a relative path", () => {
  const saved = process.env.LOCALAPPDATA;
  try {
    delete process.env.LOCALAPPDATA;
    assert.throws(() => tokenFileFor("app1"), /LOCALAPPDATA isn't set to a full path \(null\)/);
    assert.throws(() => readModelToken("app1"), /LOCALAPPDATA isn't set/);
    process.env.LOCALAPPDATA = "";
    assert.throws(() => tokenFileFor("app1"), /LOCALAPPDATA isn't set to a full path \(""\)/);
    assert.throws(() => tokenFileFor("app1", "rel\\dir"), /LOCALAPPDATA isn't set to a full path \("rel\\\\dir"\)/);
    if (process.platform === "win32") {
      // review round 3: relative to the current drive ("C:x") or the current drive's root ("\x") isn't a full path either
      for (const p of ["C:foo", "\\foo", "/foo"]) assert.throws(() => tokenFileFor("app1", p), /LOCALAPPDATA isn't set to a full path/, p);
      assert.ok(tokenFileFor("app1", "\\\\server\\share\\Local").startsWith("\\\\server\\share\\Local"));
    }
  } finally {
    if (saved === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = saved;
  }
});

test("model.mjs and probe-json-structures.mjs take the token's place from lib/model-token.mjs", () => {
  const model = fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "model.mjs"), "utf8");
  assert.match(model, /import \{ readModelToken, tokenFileFor \} from "\.\.\/\.\.\/\.\.\/lib\/model-token\.mjs";/);
  assert.match(model, /export \{ tokenFileFor \};/);
  const probe = fs.readFileSync(path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "probe-json-structures.mjs"), "utf8");
  assert.match(probe, /readModelToken\(app\)/);
});

test("no plugin script builds the old spb-box token path (comments may still name it)", () => {
  const hits = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name === "test") continue;
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (/\.(mjs|js|cjs|ps1)$/.test(e.name)) {
        fs.readFileSync(f, "utf8").split(/\r?\n/).forEach((line, i) => {
          if (!/^\s*(\/\/|#)/.test(line) && /spb-box/.test(line)) hits.push(`${path.relative(PLUGIN, f)}:${i + 1}`);
        });
      }
    }
  };
  walk(PLUGIN);
  assert.deepEqual(hits, []);
});

// review round 3: the writers (launch-core.ps1, which both suite launchers and the plan's open-app.ps1 use) keep the
// reader's name rule, so a token is never written under a name model.mjs then refuses to read
test("launch-core's Get-ModelAppNameProblem agrees with the reader's name rule, name by name", { skip: process.platform !== "win32", timeout: 60000 }, () => {
  const names = ["titan-time", "ameristar-orion-x", "app_1", "v1.2", "My App", "café", "näme", "../escape", "x/y", "x\\y", "a:b", "a..b", " a", "a ", "a.", "-", "5", "Ünïcode",
    "CON", "con", "NUL", "Com1", "LPT9", "AUX.x", "prn", "console", "COM10", "con x", "nul_2", "NUL .a", "com1  .b", "nul a.b"];
  const core = path.join(PLUGIN, "skills", "open-studio-pro", "scripts", "launch-core.ps1");
  const list = names.map((n) => `'${n.replace(/'/g, "''")}'`).join(", ");
  const script = `. '${core}'\nforeach ($n in @(${list})) { if (Get-ModelAppNameProblem $n) { 'BAD' } else { 'OK' } }`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-names-"));
  const file = path.join(dir, "t.ps1");
  fs.writeFileSync(file, "﻿" + script, "utf8"); // a BOM so Windows PowerShell reads the non-ASCII names as UTF-8
  try {
    const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const got = r.stdout.trim().split(/\r?\n/);
    const want = names.map((n) => (isAppName(n) ? "OK" : "BAD"));
    for (const n of ["CON", "con", "NUL", "Com1", "LPT9", "AUX.x", "prn", "NUL .a", "com1  .b"]) assert.equal(got[names.indexOf(n)], "BAD", `${n} is a Windows device name`);
    assert.deepEqual(got, want, names.map((n, i) => `${n}: ps ${got[i]} js ${want[i]}`).join("\n"));
    // and it refuses before anything is written: Get-OpenProblems lists it, Get-ModelServiceArgs throws
    const src = fs.readFileSync(core, "utf8");
    assert.match(src, /if \(\$ModelApp\) \{ \$bad = Get-ModelAppNameProblem \$ModelApp; if \(\$bad\) \{ \$out \+= \$bad \} \}/);
    assert.match(src, /function Get-ModelServiceArgs\([^)]*\) \{\r?\n\s+\$bad = Get-ModelAppNameProblem \$App\r?\n\s+if \(\$bad\) \{ throw \$bad \}/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("model.mjs reads its token through readModelToken, and an unset autonomous.app says the settings need one", () => {
  const src = fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "model.mjs"), "utf8");
  assert.match(src, /const \{ port, token \} = readModelToken\(app\);/);
  assert.doesNotMatch(src, /\.trim\(\)\.split\(" "\)/, "no second parser");
  // a workspace with the autonomous mode on but no app
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-noapp-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, "App.mpr"), "");
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: ".", mpr: "App.mpr", mcpPort: 7796, studioProVersion: "11.12.6", autonomous: {} }));
    const mjs = pathToFileURL(path.join(PLUGIN, "skills", "autonomous", "scripts", "model.mjs")).href;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(mjs)}); try { m.model(); } catch (e) { console.log(e.message); }`],
      { encoding: "utf8", cwd: ws, env: { ...process.env, MENDIX_WORKSPACE: ws } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /no app for the model service: the workspace's autonomous settings need an app \(autonomous\.app in \.claude\/mendix-project\.json\) and a modelPort/);
    assert.doesNotMatch(r.stdout, /undefined can't name/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});
