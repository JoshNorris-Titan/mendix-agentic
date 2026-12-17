// SPB-144: the studio boxes' 11.12.6 opener and its installer, in a temporary copy of the repository's layout with
// stand-in launchers and a stand-in process list. No Studio Pro is started, closed or asked anything.
//   node --test planning/tools/studio-box.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const tools = path.dirname(fileURLToPath(import.meta.url));
const here = path.join(tools, "studio-box");
const CORE = path.join(tools, "..", "..", "plugins", "mendix-agentic", "skills", "open-studio-pro", "scripts", "launch-core.ps1");
const opts = { skip: process.platform !== "win32", timeout: 120000 };

// a repository of its own: the real opener, installer and launch-core.ps1, and launchers that only say how they were called
function fixture({ git = "dir" } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb-144-"));
  const repo = path.join(root, "the repo");
  const box = path.join(repo, "planning", "tools", "studio-box");
  const osp = path.join(repo, "plugins", "mendix-agentic", "skills", "open-studio-pro", "scripts");
  fs.mkdirSync(box, { recursive: true }); fs.mkdirSync(osp, { recursive: true });
  if (git === "dir") fs.mkdirSync(path.join(repo, ".git")); else fs.writeFileSync(path.join(repo, ".git"), "gitdir: elsewhere");
  for (const f of ["open-1112.ps1", "install.ps1"]) fs.copyFileSync(path.join(here, f), path.join(box, f));
  fs.copyFileSync(CORE, path.join(osp, "launch-core.ps1"));
  const stand = (name) => `param([string]$Workspace, [string]$App)\n"LAUNCHER ${name} workspace=[$Workspace] app=[$App]"\nif ($env:STAND_IN_FAIL) { throw 'stand-in refusal' }\nexit 0\n`;
  fs.writeFileSync(path.join(osp, "open-studio-pro.ps1"), stand("open-studio-pro"));
  fs.writeFileSync(path.join(repo, "planning", "tools", "open-app.ps1"), stand("open-app"));
  const ws = path.join(root, "Titan Time");
  fs.mkdirSync(path.join(ws, "main"), { recursive: true });
  const mpr = path.join(ws, "main", "App.mpr").replaceAll("\\", "/");
  fs.writeFileSync(path.join(box, "open-1112.json"), JSON.stringify({ version: "11.12.6", apps: {
    tt: { mpr, workspace: ws }, throwaway: { mpr: "~/Mendix/t/T.mpr", openApp: "throwaway" } } }));
  return { root, repo, box, ws, mpr, opener: path.join(box, "open-1112.ps1"), installer: path.join(box, "install.ps1"), target: path.join(root, "open-1112.ps1") };
}
const ps = (command, env = {}) => {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", command], { encoding: "utf8", timeout: 100000, env: { ...process.env, ...env } });
  return { status: r.status, out: r.stdout + r.stderr };
};
const studio = (pid, cmd, v = "11.12.6") => `[pscustomobject]@{ ProcessId = ${pid}; Name = 'studiopro.exe'; ExecutablePath = 'C:\\Program Files\\Mendix\\${v}\\modeler\\studiopro.exe'; CommandLine = '${cmd}' }`;
// the opener with these Studio Pros running (a function named Get-CimInstance wins over the cmdlet)
const open = (f, app, studios = [], { pre = "", env, file = f.opener } = {}) =>
  ps(`function Get-CimInstance { @(${studios.join(", ")}) }\n${pre}\n& '${file}' -App ${app}\nexit $LASTEXITCODE`, env);
const withFixture = async (o, fn) => { const f = fixture(o); try { await fn(f); } finally { fs.rmSync(f.root, { recursive: true, force: true }); } };

test("with another 11.12.6 Studio Pro open, Titan Time is handed to the suite's launcher and the other one is left running", opts, () => withFixture({}, async (f) => {
  const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 90000)"], { windowsHide: true });
  try {
    const r = open(f, "tt", [studio(other.pid, 'studiopro.exe "C:\\x\\SPB Throwaway.mpr"')]);
    assert.equal(r.status, 0, r.out);
    assert.ok(r.out.includes(`LAUNCHER open-studio-pro workspace=[${f.ws}] app=[]`), r.out);
    assert.match(r.out, /open-1112 tt: open/);
    assert.equal(other.exitCode, null, "still running");
    assert.equal(other.signalCode, null, "not ended");
  } finally { other.kill(); }
  const t = open(f, "throwaway");
  assert.match(t.out, /LAUNCHER open-app workspace=\[\] app=\[throwaway\]/);
}));

test("the opener holds no way to close a Studio Pro or write the port itself", () => {
  const s = fs.readFileSync(path.join(here, "open-1112.ps1"), "utf8").split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.doesNotMatch(s, /CloseMainWindow|Stop-Process|taskkill|\.Kill\(|sp1112-port|set-mcp-port|Start-Process/i);
  assert.doesNotMatch(s, /plugins[\\/]cache|\d+\.\d+\.\d+/, "no plugin version's folder");
});

test("a launcher's refusal is in the output and the exit code", opts, () => withFixture({}, (f) => {
  const r = open(f, "tt", [], { env: { STAND_IN_FAIL: "1" } });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /stand-in refusal/);
  assert.match(r.out, /NOT opened as asked/);
}));

test("already open ends well; started on the app without its lock, or open in another version, doesn't count as open", opts, () => withFixture({}, (f) => {
  const held = (v) => `function Get-Process { [pscustomobject]@{ Id = 4242; ProcessName = 'studiopro'; Path = 'C:\\Program Files\\Mendix\\${v}\\modeler\\studiopro.exe' } }`;
  const started = studio(4242, `studiopro.exe "${f.mpr.replaceAll("/", "\\")}"`);
  const early = open(f, "tt", [started]);
  assert.equal(early.status, 1, early.out);
  assert.match(early.out, /pid 4242 was started on it and doesn't hold its lock/);
  assert.doesNotMatch(early.out, /LAUNCHER/);
  fs.writeFileSync(`${f.mpr}.lock`, JSON.stringify({ SessionId: "s", ProcessId: 4242 }));
  const mine = open(f, "tt", [started], { pre: held("11.12.6") });
  assert.equal(mine.status, 0, mine.out);
  assert.match(mine.out, /already open \(studiopro pid 4242\)/);
  assert.doesNotMatch(mine.out, /LAUNCHER/);
  // the launcher explains this one
  assert.match(open(f, "tt", [started], { pre: held("11.15.0") }).out, /LAUNCHER open-studio-pro/);
}));

test("install.ps1 backs up the old opener once, writes one that runs the checkout's, and changes nothing the second time", opts, () => withFixture({}, (f) => {
  fs.writeFileSync(f.target, "old opener");
  const install = (extra = "") => ps(`& '${f.installer}' -Target '${f.target}' ${extra}\nexit $LASTEXITCODE`);
  const backups = () => fs.readdirSync(f.root).filter((n) => /^open-1112\.ps1\.before-.*\.bak$/.test(n));
  const first = install();
  assert.equal(first.status, 0, first.out);
  assert.equal(backups().length, 1);
  assert.equal(fs.readFileSync(path.join(f.root, backups()[0]), "utf8"), "old opener");
  const written = fs.readFileSync(f.target, "utf8");
  const again = install();
  assert.equal(again.status, 0, again.out);
  assert.match(again.out, /already installed/);
  assert.equal(backups().length, 1, "no second backup");
  assert.equal(fs.readFileSync(f.target, "utf8"), written);
  // what the task runs: the same parameters, the output into a log, and the exit code passed on
  const log = path.join(f.root, "log.txt");
  const run = ps(`function Get-CimInstance { }\n& '${f.target}' -App tt *>> '${log}'\nexit $LASTEXITCODE`, { STAND_IN_FAIL: "1" });
  assert.equal(run.status, 1, run.out);
  const logged = fs.readFileSync(log, "utf16le");
  assert.match(logged, /LAUNCHER open-studio-pro/);
  assert.match(logged, /stand-in refusal/);
  // the checkout gone: one line and exit 1
  fs.rmSync(f.opener);
  const gone = ps(`& '${f.target}'\nexit $LASTEXITCODE`);
  assert.equal(gone.status, 1);
  assert.match(gone.out, /not opened, no opener at/);
}));

test("install.ps1 refuses to install a worktree's opener unless it is named", opts, () => withFixture({ git: "file" }, (f) => {
  const r = ps(`& '${f.installer}' -Target '${f.target}'\nexit $LASTEXITCODE`);
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /git worktree/);
  assert.equal(fs.existsSync(f.target), false);
  assert.equal(ps(`& '${f.installer}' -Target '${f.target}' -Repo '${f.repo}'\nexit $LASTEXITCODE`).status, 0);
}));
