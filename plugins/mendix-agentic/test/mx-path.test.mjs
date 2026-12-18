// SPB-113 review: every script that runs mx.exe takes it from lib/mx-path.mjs: MENDIX_MX when set (a full path, or a
// bare name on PATH; quotes dropped), else the Studio Pro install folder's. Run with:
// node --test plugins/mendix-agentic/test/mx-path.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const libFile = path.join(PLUGIN, "lib", "mx-path.mjs");
const lib = () => import(pathToFileURL(libFile).href);

test("mxPath: unset is the install folder's; MENDIX_MX wins, full path or bare name on PATH, quotes dropped", async () => {
  assert.ok(fs.existsSync(libFile), "lib/mx-path.mjs exists");
  const { mxPath } = await lib();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-path-"));
  try {
    const fake = path.join(dir, "mx.exe");
    fs.writeFileSync(fake, "");
    const installed = path.join(dir, "install", "modeler", "mx.exe");
    // unset or blank: the install folder's, missing when it isn't there, pointing at MENDIX_MX
    for (const env of [{}, { MENDIX_MX: "  " }, { MENDIX_MX: "''" }]) {
      const r = mxPath({ env, installed });
      assert.equal(r.mx, installed);
      assert.equal(r.from, "the Studio Pro install folder");
      assert.match(r.missing, /isn't there \(is Studio Pro installed at this version\? set MENDIX_MX to the full path of mx\.exe\)/);
    }
    assert.equal(mxPath({ env: {}, installed: fake }).missing, null);
    // a full path, bare or quoted either way
    for (const v of [fake, `"${fake}"`, `'${fake}'`, `  ${fake}  `]) assert.deepEqual(mxPath({ env: { MENDIX_MX: v }, installed }), { mx: fake, from: "MENDIX_MX", missing: null }, v);
    // a bare name on PATH
    const onPath = mxPath({ env: { MENDIX_MX: "mx.exe", PATH: [path.join(dir, "nope"), dir].join(path.delimiter) }, installed });
    assert.deepEqual(onPath, { mx: fake, from: "MENDIX_MX", missing: null });
    if (process.platform === "win32") assert.equal(mxPath({ env: { MENDIX_MX: "mx", PATH: dir, PATHEXT: ".COM;.EXE" }, installed }).mx.toLowerCase(), fake.toLowerCase(), "PATHEXT");
    assert.match(mxPath({ env: { MENDIX_MX: "mx.exe", PATH: path.join(dir, "nope") }, installed }).missing, /^MENDIX_MX is set to mx\.exe, which isn't on PATH; give the full path of mx\.exe$/);
    // a relative path: refused, saying a full path is needed
    assert.match(mxPath({ env: { MENDIX_MX: path.join("tools", "mx.exe") }, installed }).missing, /which isn't a full path; give the full path of mx\.exe$/);
    // a full path to nothing, or to a folder
    assert.match(mxPath({ env: { MENDIX_MX: path.join(dir, "no", "mx.exe") }, installed }).missing, /which points at nothing$/);
    assert.match(mxPath({ env: { MENDIX_MX: dir }, installed }).missing, /which isn't a file$/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// a workspace with the autonomous mode on, at a version that isn't installed
function workspace() {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-path-ws-"));
  fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, "main", "App.mpr"), "");
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Run", checkout: "main", mcpPort: 7799, studioProVersion: "11.99.9", autonomous: { app: "run", reviewPort: 8898, modelPort: 8799 } }));
  return ws;
}
const envWith = (ws, extra) => { const env = { ...process.env, MENDIX_WORKSPACE: ws, ...extra }; if (!("MENDIX_MX" in extra)) delete env.MENDIX_MX; return env; };

test("config.mjs (cfg.mx, and `apps` for run-app.ps1) honours MENDIX_MX, and says when it can't run", () => {
  const ws = workspace();
  try {
    const apps = (extra) => JSON.parse(spawnSync(process.execPath, [path.join(SCRIPTS, "config.mjs"), "apps"], { encoding: "utf8", env: envWith(ws, extra) }).stdout);
    let a = apps({});
    assert.equal(a.mx, "C:/Program Files/Mendix/11.99.9/modeler/mx.exe");
    assert.match(a.mxMissing, /isn't there/);
    a = apps({ MENDIX_MX: process.execPath });
    assert.equal(a.mx, process.execPath);
    assert.equal(a.mxMissing, null);
    a = apps({ MENDIX_MX: path.join(ws, "nothing.exe") });
    assert.match(a.mxMissing, /^MENDIX_MX is set to .*nothing\.exe, which points at nothing$/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("set-run-config.mjs runs MENDIX_MX's mx, and names MENDIX_MX when it points at nothing", () => {
  const ws = workspace();
  try {
    const run = (extra) => spawnSync(process.execPath, [path.join(SCRIPTS, "set-run-config.mjs"), "11.99.9", path.join(ws, "main", "App.mpr"), "Default"], { encoding: "utf8", env: envWith(ws, extra) });
    let r = run({ MENDIX_MX: path.join(ws, "nothing.exe") });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /^ERROR: couldn't read .*App\.mpr's run configurations: mx dump-mpr can't run: MENDIX_MX is set to .*nothing\.exe, which points at nothing$/m);
    r = run({});
    assert.match(r.stdout, /^ERROR: .*11\.99\.9.*mx\.exe isn't there/m);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});

test("every script that runs mx takes it from config.mjs or lib/mx-path.mjs, never a path of its own", () => {
  const read = (...p) => fs.readFileSync(path.join(PLUGIN, ...p), "utf8");
  for (const f of ["commit.mjs", "merge.mjs", "restructure.mjs", "gate-result.mjs"]) {
    const s = read("skills", "autonomous", "scripts", f);
    assert.doesNotMatch(s, /modeler\/mx\.exe|Program Files/, f);
    assert.match(s, /cfg\.mxMissing/, `${f} says when mx can't run`);
  }
  assert.match(read("skills", "autonomous", "scripts", "set-run-config.mjs"), /mxPath\(/);
  const ps = read("skills", "autonomous", "scripts", "run-app.ps1");
  assert.match(ps, /\$mx = \$cfg\.mx/);
  assert.doesNotMatch(ps, /'mx\.exe'/);
  assert.doesNotMatch(read("skills", "autonomous", "reference", "run.md"), /doesn't read `MENDIX_MX` yet/);
  assert.match(read("skills", "lint-toolkit", "reference", "validate-project.md"), /MENDIX_MX/);
});

// SPB-113 review 2: a .cmd or .bat shim can't be started without a shell, so it is refused, saying so; runMx says
// plainly when mx couldn't start; merge.mjs refuses before Studio Pro merges anything when mx can't run
test("mxPath refuses a .cmd or .bat shim, bare or full; runMx says when mx couldn't start", async (t) => {
  const { mxPath, runMx } = await lib();
  assert.equal(typeof runMx, "function", "lib/mx-path.mjs exports runMx");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-path-shim-"));
  try {
    const installed = path.join(dir, "install", "mx.exe");
    const cmd = path.join(dir, "mx.cmd");
    fs.writeFileSync(cmd, "@echo off\r\necho hi\r\n");
    if (process.platform === "win32") {
      for (const v of ["mx", "mx.cmd", cmd, path.join(dir, "mx.bat")]) {
        if (v.endsWith(".bat")) fs.writeFileSync(v, "@echo off\r\n");
        const r = mxPath({ env: { MENDIX_MX: v, PATH: dir, PATHEXT: ".COM;.EXE;.BAT;.CMD" }, installed });
        assert.match(r.missing ?? "", /which isn't something the suite can run \(a \.(cmd|bat), not a program\): give mx\.exe$/i, v);
      }
    } else t.diagnostic("the .cmd rule is Windows-only");
    // an mx.exe that can't start (an empty file): a plain sentence, never "undefinedundefined"
    const bad = path.join(dir, "mx.exe");
    fs.writeFileSync(bad, "");
    assert.equal(mxPath({ env: { MENDIX_MX: bad }, installed }).missing, null);
    const r = runMx(bad, ["check", "x.mpr"]);
    assert.equal(r.status, null);
    assert.equal(r.out, "");
    assert.match(r.error, /mx\.exe couldn't be run \(\w+\)$/);
    assert.doesNotMatch(JSON.stringify(r), /undefined/);
    // a program that runs: its exit code and output
    const ok = runMx(process.execPath, ["-e", "console.log('Checking app for errors'); console.error('done'); process.exit(3)"]);
    assert.deepEqual(ok, { status: 3, out: "Checking app for errors\ndone", error: null });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("merge.mjs refuses before it starts when mx can't run; commit.mjs and merge.mjs run mx through runMx", () => {
  const ws = workspace();
  try {
    const r = spawnSync(process.execPath, [path.join(SCRIPTS, "merge.mjs"), "T-1"], { encoding: "utf8", env: envWith(ws, { MENDIX_MX: path.join(ws, "nothing.exe") }) });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^REFUSED: mx check can't run, so nothing was merged: MENDIX_MX is set to .*nothing\.exe, which points at nothing$/m);
    assert.doesNotMatch(r.stdout + r.stderr, /Studio Pro isn't open/);
    assert.equal(fs.existsSync(path.join(ws, ".claude", "state", "autonomous", "merge.lock")), false, "it never waited its turn");
    assert.equal(fs.existsSync(path.join(ws, ".claude", "state", "autonomous", "merges.log")), false);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
  for (const f of ["commit.mjs", "merge.mjs"]) {
    const s = fs.readFileSync(path.join(SCRIPTS, f), "utf8");
    assert.match(s, /runMx\(MX, \["check"/, f);
    assert.doesNotMatch(s, /stdout \+ [a-z]+\.stderr/, `${f} never adds undefined output`);
  }
});
