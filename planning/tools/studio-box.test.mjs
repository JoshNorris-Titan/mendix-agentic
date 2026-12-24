// SPB-144: the studio boxes' 11.12.6 opener and its installer, with a stand-in home folder (an installed suite whose
// open-studio-pro.ps1 only says how it was called), a stand-in Settings.sqlite and a stand-in process list.
// No Studio Pro is started, closed or asked anything, and no real task is changed.
//   node --test planning/tools/studio-box.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const tools = path.dirname(fileURLToPath(import.meta.url));
const here = path.join(tools, "studio-box");
const OPENER = path.join(here, "open-1112.ps1"), INSTALLER = path.join(here, "install.ps1");
const CORE = path.join(tools, "..", "..", "plugins", "mendix-agentic", "skills", "open-studio-pro", "scripts", "launch-core.ps1");
const opts = { skip: process.platform !== "win32", timeout: 180000 };
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;

// a suite version in a config folder's plugin cache: the real launch-core.ps1 and a launcher that reports itself
function suiteAt(configDir, version) {
  const osp = path.join(configDir, "plugins", "cache", "mendix-agentic", "mendix-agentic", version, "skills", "open-studio-pro", "scripts");
  fs.mkdirSync(osp, { recursive: true });
  fs.copyFileSync(CORE, path.join(osp, "launch-core.ps1"));
  fs.writeFileSync(path.join(osp, "launch.mjs"), "// stand-in\n");
  fs.writeFileSync(path.join(osp, "open-studio-pro.ps1"), `param([string]$Workspace)\n"LAUNCHER ${version} workspace=[$Workspace]"\nif ($env:STAND_IN_FAIL) { throw 'stand-in refusal' }\nexit 0\n`);
  return path.dirname(path.dirname(path.dirname(osp)));
}
function fixture({ suite = "2.0.0", versions = ["2.0.0", "3.0.0"], mcp = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "spb-144-"));
  const home = path.join(root, "home"), local = path.join(root, "local"), ws = path.join(root, "Titan Time");
  for (const v of versions) suiteAt(path.join(home, ".claude"), v);
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true }); fs.mkdirSync(path.join(ws, "main"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: "main", mpr: "Titan Timee.mpr", studioProVersion: "11.12.6", suite }));
  const mpr = path.join(ws, "main", "Titan Timee.mpr"); fs.writeFileSync(mpr, "");
  fs.mkdirSync(path.join(local, "Mendix"), { recursive: true });
  const settings = path.join(local, "Mendix", "Settings.sqlite");
  const db = new DatabaseSync(settings);
  db.exec("create table ModelerSettings (Version text primary key, Settings text)");
  db.prepare("insert into ModelerSettings values (?, ?)").run("11.12.6", `{"A":1,"EnableMcpServer":${mcp},"McpServerPort":7782}`);
  db.close();
  return { root, home, local, ws, mpr, settings };
}
const withFixture = async (o, fn) => { const f = fixture(o); try { await fn(f); } finally { fs.rmSync(f.root, { recursive: true, force: true, maxRetries: 5 }); } };
// SPB-213: with the fixture's USERPROFILE (no AppData\Local in it) Windows PowerShell has no local folder and writes its module
// cache under the folder it was started in, so the cache is named a place in the fixture's own LOCALAPPDATA
const ps = (command, env = {}) => {
  const cache = env.LOCALAPPDATA ? { PSModuleAnalysisCachePath: path.join(env.LOCALAPPDATA, "ModuleAnalysisCache") } : {};
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", command], { encoding: "utf8", timeout: 150000, env: { ...process.env, ...cache, ...env } });
  return { status: r.status, out: r.stdout + r.stderr };
};
const studio = (pid, cmd, v = "11.12.6") => `[pscustomobject]@{ ProcessId = ${pid}; Name = 'studiopro.exe'; ExecutablePath = 'C:\\Program Files\\Mendix\\${v}\\modeler\\studiopro.exe'; CommandLine = ${q(cmd)} }`;
// the opener with these Studio Pros running (a function named Get-CimInstance wins over the cmdlet)
const open = (f, studios = [], { pre = "", env = {}, file = OPENER } = {}) =>
  ps(`function Get-CimInstance { @(${studios.join(", ")}) }\n${pre}\n& ${q(file)} -App tt -Workspace ${q(f.ws)} -RetrySeconds 0\nexit $LASTEXITCODE`, { USERPROFILE: f.home, LOCALAPPDATA: f.local, ...env });
const rowMcp = (f) => { const db = new DatabaseSync(f.settings); try { return JSON.parse(db.prepare("select Settings from ModelerSettings").get().Settings).EnableMcpServer; } finally { db.close(); } };

test("with another 11.12.6 Studio Pro open, Titan Time is handed to the installed suite's launcher and the other one is left running", opts, () => withFixture({}, async (f) => {
  const other = spawn(process.execPath, ["-e", "setTimeout(() => {}, 90000)"], { windowsHide: true });
  try {
    const r = open(f, [studio(other.pid, 'studiopro.exe "C:\\x\\SPB Throwaway.mpr"')]);
    assert.equal(r.status, 0, r.out);
    assert.ok(r.out.includes(`LAUNCHER 2.0.0 workspace=[${f.ws}]`), r.out);
    assert.match(r.out, /open-1112 tt: open/);
    assert.equal(other.exitCode, null, "still running");
    assert.equal(other.signalCode, null, "not ended");
  } finally { other.kill(); }
}));

test("the opener holds no way to close a Studio Pro or write the port, and nothing of this repository", () => {
  const s = fs.readFileSync(OPENER, "utf8").split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.doesNotMatch(s, /CloseMainWindow|Stop-Process|taskkill|\.Kill\(|sp1112-port|set-mcp-port|McpServerPort|Start-Process/i);
  assert.doesNotMatch(s, /PSScriptRoot|planning\\tools|\.\.\\\.\./, "it runs from %USERPROFILE%, not the checkout");
});

test("the suite is the one installed for the workspace, else the version its project file names, else the newest; it says which", opts, () => withFixture({}, (f) => {
  assert.match(open(f).out, /suite: mendix-agentic 2\.0\.0 at .*2\.0\.0 \(the version .*mendix-project\.json names\)/);
  const cfg = path.join(f.home, ".claude");
  fs.writeFileSync(path.join(cfg, "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "mendix-agentic@mendix-agentic": [
    { scope: "project", projectPath: path.join(f.root, "elsewhere"), installPath: path.join(cfg, "plugins", "cache", "mendix-agentic", "mendix-agentic", "2.0.0"), version: "2.0.0" },
    { scope: "project", projectPath: f.ws.toUpperCase(), installPath: path.join(cfg, "plugins", "cache", "mendix-agentic", "mendix-agentic", "3.0.0"), version: "3.0.0" }] } }));
  const installed = open(f);
  assert.match(installed.out, /suite: mendix-agentic 3\.0\.0 at .* \(installed for /);
  assert.match(installed.out, /LAUNCHER 3\.0\.0/);
  fs.rmSync(path.join(cfg, "plugins", "installed_plugins.json"));
  // the version named isn't installed: the newest, across every account's config folder
  fs.writeFileSync(path.join(f.ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: "main", mpr: "Titan Timee.mpr", studioProVersion: "11.12.6", suite: "9.9.9" }));
  assert.match(open(f).out, /suite: mendix-agentic 3\.0\.0 .*\(the newest installed; 9\.9\.9, the version .* names, isn't installed\)/);
  const other = path.join(f.root, "other-account");
  suiteAt(other, "10.0.0");
  fs.mkdirSync(path.join(f.home, ".claude-accounts"));
  fs.writeFileSync(path.join(f.home, ".claude-accounts", "accounts.json"), "\uFEFF" + JSON.stringify({ accounts: [{ id: "a", configDir: path.join(f.home, ".claude") }, { id: "b", configDir: other }] }));
  assert.match(open(f).out, /LAUNCHER 10\.0\.0/, "10.0.0 sorts above 3.0.0 as a version, not as text");
  fs.rmSync(path.join(f.home, ".claude"), { recursive: true }); fs.rmSync(other, { recursive: true });
  const none = open(f);
  assert.equal(none.status, 1, none.out);
  assert.match(none.out, /not opening tt: no complete mendix-agentic plugin installed/);
}));

test("a suite folder named with its commit (3.10.0-<12 characters>) is read as its plain version", opts, () => withFixture({ versions: ["3.9.0", "3.10.0-c8a6225ef04e", "3.11.0-beta.1"] }, (f) => {
  const names = (suite) => fs.writeFileSync(path.join(f.ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: "main", mpr: "Titan Timee.mpr", studioProVersion: "11.12.6", suite }));
  names("9.9.9"); assert.match(open(f).out, /suite: mendix-agentic 3\.10\.0-c8a6225ef04e at .*\(the newest installed;/);
  names("3.10.0"); assert.match(open(f).out, /suite: mendix-agentic 3\.10\.0-c8a6225ef04e at .*\(the version .* names\)/);
  names("3.11.0"); assert.match(open(f).out, /3\.10\.0-c8a6225ef04e at .*3\.11\.0, the version .* names, isn't installed/);
}));

test("a launcher's refusal is in the output and the exit code", opts, () => withFixture({}, (f) => {
  const r = open(f, [], { env: { STAND_IN_FAIL: "1" } });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, /stand-in refusal/);
  assert.match(r.out, /NOT opened as asked/);
}));

test("already open only when the lock's Studio Pro 11.12.6 names this app or no app; another app's Studio Pro on the lock's pid goes to the launcher", opts, () => withFixture({}, (f) => {
  const held = (v) => `function Get-Process { [pscustomobject]@{ Id = 4242; ProcessName = 'studiopro'; Path = 'C:\\Program Files\\Mendix\\${v}\\modeler\\studiopro.exe' } }`;
  const mine = studio(4242, `studiopro.exe "${f.mpr}"`);
  const early = open(f, [mine]);
  assert.equal(early.status, 1, early.out);
  assert.match(early.out, /pid 4242 was started on it and doesn't hold its lock/);
  assert.doesNotMatch(early.out, /LAUNCHER/);
  fs.writeFileSync(`${f.mpr}.lock`, JSON.stringify({ SessionId: "s", ProcessId: 4242 }));
  for (const s of [mine, studio(4242, "studiopro.exe"), studio(4242, `studiopro.exe --enable-automation-mode '${f.mpr}'`), studio(4242, `studiopro.exe "file:///${f.mpr.replaceAll("\\", "/")}"`)]) {
    const r = open(f, [s], { pre: held("11.12.6") });
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /already open \(studiopro pid 4242\)/);
    assert.doesNotMatch(r.out, /LAUNCHER/);
  }
  // the review's probe Q1: a lock left by Titan Time whose pid is now the throwaway's Studio Pro
  const reused = open(f, [studio(4242, 'studiopro.exe --enable-automation-mode "C:\\Users\\josh52\\Mendix\\spb-throwaway\\SPB Throwaway.mpr"')], { pre: held("11.12.6") });
  assert.doesNotMatch(reused.out, /already open/);
  assert.match(reused.out, /isn't shown to be tt's own Studio Pro 11\.12\.6 \(its command line: other\); the suite's launcher decides/);
  // the review's Q1c: another app whose file name is the same, or ends the same; and a relative path, which can't be told
  for (const [cmd, on] of [[`studiopro.exe "${path.join(f.root, "Copy of Titan Timee.mpr")}"`, "other"], [`studiopro.exe "${path.join(f.root, "elsewhere", "Titan Timee.mpr")}"`, "other"], ['studiopro.exe "main\\Titan Timee.mpr"', "unsure"]]) {
    const r = open(f, [studio(4242, cmd)], { pre: held("11.12.6") });
    assert.doesNotMatch(r.out, /already open/, cmd);
    assert.match(r.out, new RegExp(`its command line: ${on}\\); the suite's launcher decides`), cmd);
    assert.match(r.out, /LAUNCHER 2\.0\.0/, cmd);
  }
  assert.match(reused.out, /LAUNCHER 2\.0\.0/);
  assert.match(open(f, [studio(4242, `studiopro.exe "${f.mpr}"`, "11.15.0")], { pre: held("11.15.0") }).out, /LAUNCHER 2\.0\.0/);
}));

test("the process list is asked again before refusing: failing twice still opens, failing every time refuses", opts, () => withFixture({}, (f) => {
  const flaky = (n) => `$global:calls = 0\nfunction Get-CimInstance { $global:calls++; if ($global:calls -le ${n}) { throw 'Invalid class / WMI not ready' } }`;
  const late = ps(`${flaky(2)}\n& ${q(OPENER)} -App tt -Workspace ${q(f.ws)} -RetrySeconds 0\nexit $LASTEXITCODE`, { USERPROFILE: f.home, LOCALAPPDATA: f.local });
  assert.equal(late.status, 0, late.out);
  assert.match(late.out, /LAUNCHER/);
  const down = ps(`${flaky(99)}\n& ${q(OPENER)} -App tt -Workspace ${q(f.ws)} -RetrySeconds 0\nexit $LASTEXITCODE`, { USERPROFILE: f.home, LOCALAPPDATA: f.local });
  assert.equal(down.status, 1, down.out);
  assert.match(down.out, /process list couldn't be read \(7 tries\): Invalid class/);
  assert.match(fs.readFileSync(OPENER, "utf8"), /\[int\]\$RetrySeconds = 5\b/, "7 tries, 5 s apart: about 30 s");
}));

test("11.12.6's MCP server is switched on when it is off, with a backup, under the launch lock, and left alone when on", opts, () => withFixture({ mcp: false }, (f) => {
  const first = open(f);
  assert.equal(first.status, 0, first.out);
  assert.match(first.out, /MCP server: switched ON for Studio Pro 11\.12\.6 \(it was off; backup .*settings-backups/);
  assert.equal(rowMcp(f), true);
  assert.equal(fs.readdirSync(path.join(f.local, "Mendix", "settings-backups")).length, 1);
  assert.ok(fs.existsSync(path.join(f.local, "Mendix", "launch-11.12.6.lock")), "the version's launch lock was taken");
  const again = open(f);
  assert.match(again.out, /MCP server: already on for Studio Pro 11\.12\.6/);
  assert.equal(fs.readdirSync(path.join(f.local, "Mendix", "settings-backups")).length, 1, "no write, no backup");
  assert.ok(again.out.indexOf("MCP server") < again.out.indexOf("LAUNCHER"), "before the launcher");
}));

// stand-in scheduled tasks: a hashtable of name -> time limit, read and written by Get-/Set-ScheduledTask stand-ins
const tasks = (limits, { failSet = false } = {}) => [
  `$global:lim = @{ ${Object.entries(limits).map(([k, v]) => `${q(k)} = ${q(v)}`).join("; ")} }`,
  "function Get-ScheduledTask { param($TaskName) if ($global:lim.ContainsKey($TaskName)) { [pscustomobject]@{ TaskName = $TaskName; Settings = [pscustomobject]@{ ExecutionTimeLimit = $global:lim[$TaskName] } } } else { throw 'No MSFT_ScheduledTask objects found' } }",
  `function Set-ScheduledTask { param($InputObject) ${failSet ? "throw 'Access is denied'" : "$global:lim[$InputObject.TaskName] = $InputObject.Settings.ExecutionTimeLimit; $InputObject"} }`,
].join("\n");

test("install.ps1 copies the opener (backing up a different one once), sets both tasks' time limit to an hour, and changes nothing the second time", opts, () => withFixture({}, (f) => {
  const target = path.join(f.root, "open-1112.ps1");
  fs.writeFileSync(target, "old opener");
  const run = (pre) => ps(`${pre}\nSet-Location ${q(f.root)}\n& ${q(INSTALLER)} -Target '.\\open-1112.ps1'\n"LIMITS $($global:lim['Open Studio Pro (Titan Time)']) $($global:lim['Open Studio Pro (throwaway)'])"\n& ${q(INSTALLER)} -Target '.\\open-1112.ps1'\n"LIMITS $($global:lim['Open Studio Pro (Titan Time)']) $($global:lim['Open Studio Pro (throwaway)'])"\nexit $LASTEXITCODE`);
  const r = run(tasks({ "Open Studio Pro (Titan Time)": "PT15M", "Open Studio Pro (throwaway)": "PT15M" }));
  assert.equal(r.status, 0, r.out);
  const backups = fs.readdirSync(f.root).filter((n) => /^open-1112\.ps1\.before-.*\.bak$/.test(n));
  assert.equal(backups.length, 1, r.out);
  assert.equal(fs.readFileSync(path.join(f.root, backups[0]), "utf8"), "old opener");
  assert.equal(fs.readFileSync(target, "utf8"), fs.readFileSync(OPENER, "utf8"), "the relative -Target went where PowerShell was");
  assert.match(r.out, /task 'Open Studio Pro \(Titan Time\)': time limit PT15M -> PT1H/);
  assert.match(r.out, /task 'Open Studio Pro \(throwaway\)': time limit PT15M -> PT1H/);
  assert.match(r.out, /LIMITS PT1H PT1H\r?\nalready installed: .*\r?\ntask 'Open Studio Pro \(Titan Time\)': time limit already PT1H\r?\ntask 'Open Studio Pro \(throwaway\)': time limit already PT1H/);
  // a task missing is a note; a limit that can't be set fails the install and says how to set it by hand
  const missing = ps(`${tasks({ "Open Studio Pro (Titan Time)": "PT15M" })}\n& ${q(INSTALLER)} -Target ${q(target)}\nexit $LASTEXITCODE`);
  assert.equal(missing.status, 0, missing.out);
  assert.match(missing.out, /NOTE no task 'Open Studio Pro \(throwaway\)'/);
  const denied = ps(`${tasks({ "Open Studio Pro (Titan Time)": "PT15M" }, { failSet: true })}\n& ${q(INSTALLER)} -Target ${q(target)}\nexit $LASTEXITCODE`);
  assert.equal(denied.status, 1, denied.out);
  assert.match(denied.out, /FAILED task 'Open Studio Pro \(Titan Time\)': its time limit is still PT15M \(Access is denied\)/);
}));

test("the installed opener is a copy that works with the checkout gone, and the task's output reaches its log", opts, () => withFixture({}, (f) => {
  const target = path.join(f.root, "open-1112.ps1");
  assert.equal(ps(`${tasks({})}\n& ${q(INSTALLER)} -Target ${q(target)}\nexit $LASTEXITCODE`).status, 0);
  const log = path.join(f.root, "log.txt");
  const run = ps(`function Get-CimInstance { }\n& ${q(target)} -App tt -Workspace ${q(f.ws)} -RetrySeconds 0 *>> ${q(log)}\nexit $LASTEXITCODE`, { USERPROFILE: f.home, LOCALAPPDATA: f.local, STAND_IN_FAIL: "1" });
  assert.equal(run.status, 1, run.out);
  const logged = fs.readFileSync(log, "utf16le");
  assert.match(logged, /suite: mendix-agentic 2\.0\.0/);
  assert.match(logged, /stand-in refusal/);
}));

// ---- review round 2
test("the throwaway's real project file, which names no mpr, opens its checkout's .mpr through the suite's launcher, with no extra arguments", opts, () => withFixture({}, (f) => {
  const real = fs.readFileSync(path.join(tools, "fixtures", "throwaway-mendix-project.json"), "utf8");
  assert.equal(JSON.parse(real).mpr, undefined, "the copy of the real file has no mpr");
  const ws = path.join(f.root, "spb-throwaway");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), real);
  fs.writeFileSync(path.join(ws, "SPB Throwaway.mpr"), "");
  const started = ps(`function Get-CimInstance { ${studio(77, `studiopro.exe "${path.join(ws, "SPB Throwaway.mpr")}"`)} }\n& ${q(OPENER)} -App throwaway -Workspace ${q(ws)} -RetrySeconds 0\nexit $LASTEXITCODE`, { USERPROFILE: f.home, LOCALAPPDATA: f.local });
  assert.equal(started.status, 1, started.out);
  assert.match(started.out, /pid 77 was started on it/, "the .mpr found is the checkout's SPB Throwaway.mpr");
  const r = ps(`function Get-CimInstance { }\n& ${q(OPENER)} -App throwaway -Workspace ${q(ws)} -RetrySeconds 0\nexit $LASTEXITCODE`, { USERPROFILE: f.home, LOCALAPPDATA: f.local });
  assert.equal(r.status, 0, r.out);
  assert.ok(r.out.includes(`LAUNCHER 3.0.0 workspace=[${ws}]`), r.out);
  assert.doesNotMatch(r.out, /names no mpr/);
  // nothing but the workspace is passed: the launcher Josh uses, no automation mode, as the old opener's bare start
  assert.match(fs.readFileSync(OPENER, "utf8"), /-File \(Join-Path \$core 'open-studio-pro\.ps1'\) -Workspace \$Workspace 2>&1/);
}));

test("a corrupt Settings.sqlite only warns, and the launcher still runs", opts, () => withFixture({}, (f) => {
  fs.writeFileSync(f.settings, "this is not a database ".repeat(200));
  const r = open(f);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /WARN the MCP switch for Studio Pro 11\.12\.6 couldn't be checked \(node exit 2: ERROR .*\); going on/);
  assert.match(r.out, /LAUNCHER 2\.0\.0/);
  assert.doesNotMatch(r.out, /NativeCommandError/);
}));

test("of the suites installed for the workspace across accounts the newest complete one; half-written or missing folders are skipped and named", opts, () => withFixture({ versions: ["2.9.0", "2.11.0"] }, (f) => {
  const cfg = path.join(f.home, ".claude"), acct2 = path.join(f.root, "acct2");
  const at = (dir, v) => path.join(dir, "plugins", "cache", "mendix-agentic", "mendix-agentic", v);
  suiteAt(acct2, "2.50.0"); suiteAt(acct2, "2.60.0");
  const entries = (list) => JSON.stringify({ version: 2, plugins: { "mendix-agentic@mendix-agentic": list.map(([dir, v]) => ({ scope: "project", projectPath: f.ws, installPath: at(dir, v), version: v })) } });
  fs.writeFileSync(path.join(cfg, "plugins", "installed_plugins.json"), entries([[cfg, "2.9.0"], [cfg, "2.40.0"]]));
  fs.writeFileSync(path.join(acct2, "plugins", "installed_plugins.json"), entries([[acct2, "2.50.0"], [acct2, "2.60.0"]]));
  fs.mkdirSync(path.join(f.home, ".claude-accounts"));
  fs.writeFileSync(path.join(f.home, ".claude-accounts", "accounts.json"), JSON.stringify({ accounts: [{ configDir: cfg }, { configDir: acct2 }] }));
  fs.rmSync(path.join(at(acct2, "2.60.0"), "skills", "open-studio-pro", "scripts", "launch-core.ps1"));
  const r = open(f);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /suite: mendix-agentic 2\.50\.0 at .*acct2.* \(installed for /);
  assert.match(r.out, /skipped: .*2\.60\.0, installed for this workspace in .*acct2, is missing part of the suite/);
  assert.match(r.out, /skipped: .* installed 2\.40\.0 for this workspace at .*2\.40\.0, which isn't there/);
  // with no entries, a half-written newest folder in the cache is skipped too
  fs.rmSync(path.join(cfg, "plugins", "installed_plugins.json")); fs.rmSync(path.join(acct2, "plugins", "installed_plugins.json"));
  fs.rmSync(path.join(f.home, ".claude-accounts"), { recursive: true });
  fs.writeFileSync(path.join(f.ws, ".claude", "mendix-project.json"), JSON.stringify({ checkout: "main", mpr: "Titan Timee.mpr", studioProVersion: "11.12.6", suite: "9.9.9" }));
  fs.rmSync(path.join(at(cfg, "2.11.0"), "skills", "open-studio-pro", "scripts", "launch-core.ps1"));
  const cache = open(f);
  assert.match(cache.out, /skipped: .*2\.11\.0 is missing part of the suite/);
  assert.match(cache.out, /LAUNCHER 2\.9\.0/);
}));

test("an error nobody foresaw ends in a NOT opened line in the task's log, and exit 1", opts, () => withFixture({}, (f) => {
  fs.appendFileSync(path.join(f.home, ".claude", "plugins", "cache", "mendix-agentic", "mendix-agentic", "2.0.0", "skills", "open-studio-pro", "scripts", "launch-core.ps1"), "\nthrow 'half-written launch-core'\n");
  const log = path.join(f.root, "log.txt");
  const r = ps(`function Get-CimInstance { }\n& ${q(OPENER)} -App tt -Workspace ${q(f.ws)} -RetrySeconds 0 *>> ${q(log)}\nexit $LASTEXITCODE`, { USERPROFILE: f.home, LOCALAPPDATA: f.local });
  assert.equal(r.status, 1, r.out);
  const logged = fs.readFileSync(log, "utf16le");
  assert.match(logged, /not opening tt: half-written launch-core/);
  assert.match(logged, /open-1112 tt: NOT opened/);
}));
