// SPB-049: two apps open on the same Studio Pro version at once, on the versions proven for it (launch.mjs
// SIDE_BY_SIDE_VERSIONS). The launchers stop refusing another Studio Pro of such a version, every launch
// of a version holds its launch lock (launch-core.ps1 Enter-VersionLaunch) from the port write until its MCP answers,
// and a launch proves its port is its own Studio Pro's and that the version's others still serve theirs.
// Nothing here opens or closes a Studio Pro: Get-OpenProblems runs on a stand-in process list, the lock in a temp folder.
// Run with: node --test plugins/mendix-agentic/test/side-by-side.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { removeTemp, stopChild } from "./temp-helpers.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OSP = path.join(ROOT, "skills", "open-studio-pro", "scripts");
const CORE = path.join(OSP, "launch-core.ps1");
const load = (f) => import(pathToFileURL(f).href);
const win = process.platform === "win32";
const read = (f) => fs.readFileSync(f, "utf8");

test("side by side is on only where two Studio Pros of the version were shown open together; every other version keeps the refusal", async () => {
  const { SIDE_BY_SIDE_VERSIONS, sideBySide, launchSettings } = await load(path.join(OSP, "launch.mjs"));
  // 11.17.0: SPB-049; 11.15.0 and 11.12.6: SPB-093 (two copies each, own ports, close either, joint launch).
  // All 16 (2026-12-25): the suite's own launcher opened a second test app and refused a third on a taken port, and either was closed
  // with the other still answering as itself (planning/reviews/version-runs/).
  // 11.18.0: SPB-258; 11.12.3 to 11.12.5, 11.12.7 to 11.12.9: SPB-257; 11.13.0 and 11.14.0: SPB-260; 11.16.0, 11.16.1 and 11.17.1: SPB-259
  const proven = ["11.12.2", "11.12.3", "11.12.4", "11.12.5", "11.12.6", "11.12.7", "11.12.8", "11.12.9", "11.13.0", "11.14.0", "11.15.0", "11.16.0", "11.16.1", "11.17.0", "11.17.1", "11.18.0"];
  assert.deepEqual(SIDE_BY_SIDE_VERSIONS, proven);
  for (const v of proven) assert.equal(sideBySide(v), true, v);
  for (const v of ["11.12.99", "11.12", "11.15", "11.15.99", "11.17", "11.17.99", "11.18.99", "", undefined, null]) assert.equal(sideBySide(v), false, String(v));
  const project = (v) => ({ studioProVersion: v, mcpPort: 7801, mprPath: "C:/x/App.mpr", checkoutDir: "C:/x", workspace: "C:/w" });
  assert.equal(launchSettings(project("11.17.0")).settings.sideBySide, true);
  assert.equal(launchSettings(project("11.15.0")).settings.sideBySide, true);
  assert.equal(launchSettings(project("11.12.6")).settings.sideBySide, true);
  assert.equal(launchSettings(project("11.12.99")).settings.sideBySide, false);
});

// Get-OpenProblems over a stand-in process list (a function named Get-CimInstance wins over the cmdlet) and a stand-in
// lock reader, so no real Studio Pro is looked at.
function openProblems({ version, sideBySide, procs, holder = null, modelApp = "", localAppData = null }) {
  const list = procs.map((p) => `[pscustomobject]@{ ProcessId = ${p.pid}; ExecutablePath = ${p.exe ? `'${p.exe}'` : "$null"}; CommandLine = ${p.cmd ? `'${p.cmd}'` : "$null"} }`).join(", ");
  const script = [
    localAppData ? `$env:LOCALAPPDATA = '${localAppData}'` : "",
    `. '${CORE}'`,
    `function Get-CimInstance { @(${list}) }`,
    `function Get-LockHolder([string]$Mpr) { ${holder ? `[pscustomobject]@{ Id = ${holder} }` : "$null"} }`,
    `@(Get-OpenProblems '${version}' 'C:\\apps\\b\\App.mpr' 'B' $${sideBySide ? "true" : "false"} '${modelApp}') | ForEach-Object { "P: $_" }`,
  ].filter(Boolean).join("\n");
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.split(/\r?\n/).filter((l) => l.startsWith("P: ")).map((l) => l.slice(3));
}
const sp = (pid, v) => ({ pid, exe: `C:\\Program Files\\Mendix\\${v}\\modeler\\studiopro.exe` });

test("Get-OpenProblems: another 11.17.0 open is no refusal when side by side; the other refusals still fire", { skip: !win, timeout: 120000 }, () => {
  // another Studio Pro of the version open
  assert.deepEqual(openProblems({ version: "11.17.0", sideBySide: true, procs: [sp(10, "11.17.0")] }), []);
  assert.match(openProblems({ version: "11.17.0", sideBySide: false, procs: [sp(10, "11.17.0")] })[0], /A Studio Pro 11\.17\.0 is already open \(pid 10\)/);
  assert.match(openProblems({ version: "11.12.2", sideBySide: false, procs: [sp(10, "11.12.2")] })[0], /share one MCP port setting/);
  // 11.15.0 (SPB-093): another one open is no refusal side by side, and the app already open still is
  assert.deepEqual(openProblems({ version: "11.15.0", sideBySide: true, procs: [sp(10, "11.15.0"), sp(20, "11.12.6")] }), []);
  assert.match(openProblems({ version: "11.15.0", sideBySide: true, procs: [sp(10, "11.15.0")], holder: 10 })[0], /B is already open \(studiopro pid 10\)/);
  // this app already open, in this version and in another
  assert.match(openProblems({ version: "11.17.0", sideBySide: true, procs: [sp(10, "11.17.0")], holder: 10 })[0], /B is already open \(studiopro pid 10\)/);
  assert.match(openProblems({ version: "11.17.0", sideBySide: true, procs: [sp(11, "11.15.0")], holder: 11 })[0], /open in Studio Pro 11\.15\.0 .*WITHOUT saving/);
  // a Studio Pro whose version can't be read
  assert.match(openProblems({ version: "11.17.0", sideBySide: true, procs: [{ pid: 12, exe: null }] })[0], /version can't be read/);
});

// One process that takes the version's launch lock, says when it has it, holds it, and says when it lets go.
function holder(dir, version, { hold = 0, wait = 600 } = {}) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    `$env:LOCALAPPDATA = '${dir}'`,
    `. '${CORE}'`,
    `try { $h = Enter-VersionLaunch '${version}' ${wait} } catch { "REFUSED $($_.Exception.Message)"; exit 2 }`,
    "\"GOT $([DateTime]::UtcNow.ToString('o'))\"",
    `Start-Sleep -Milliseconds ${hold}`,
    "\"LET $([DateTime]::UtcNow.ToString('o'))\"",
    "Exit-VersionLaunch $h",
  ].join("\n");
  return spawn("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { windowsHide: true });
}
const finished = (child) => new Promise((resolve) => {
  let out = "";
  child.stdout.on("data", (c) => { out += c; });
  child.stderr.on("data", (c) => { out += c; });
  child.on("close", (code) => resolve({ code, out }));
});
const stamp = (out, word) => new Date((out.match(new RegExp(`^${word} (\\S+)`, "m")) || [])[1]).getTime();

test("two launches on one version started together run one after the other; another version doesn't wait", { skip: !win, timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-launch-lock-"));
  try {
    const [a, b, other] = await Promise.all([
      finished(holder(dir, "11.17.0", { hold: 4000 })),
      finished(holder(dir, "11.17.0", { hold: 4000 })),
      finished(holder(dir, "11.12.6", { hold: 0 })),
    ]);
    for (const r of [a, b, other]) assert.equal(r.code, 0, r.out);
    // whichever got it first, the second got it only after the first let go
    const [first, second] = stamp(a.out, "GOT") <= stamp(b.out, "GOT") ? [a, b] : [b, a];
    assert.ok(stamp(second.out, "GOT") >= stamp(first.out, "LET"), `overlap:\n${first.out}\n${second.out}`);
    assert.match(second.out, /waiting: another launch of Studio Pro 11\.17\.0/);
    // the other version's lock is its own: it never waited for 11.17.0's
    assert.doesNotMatch(other.out, /waiting/);
    assert.ok(fs.existsSync(path.join(dir, "Mendix", "launch-11.17.0.lock")));
  } finally { removeTemp(dir); }
});

test("a launch that can't get the lock in time refuses and names it; a holder that dies frees it", { skip: !win, timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-launch-lock-"));
  const kids = [];   // every holder started here; whatever is still running is stopped before the folder goes
  const start = (opts) => { const c = holder(dir, "11.17.0", opts); kids.push(c); return c; };
  try {
    const long = start({ hold: 60000 });
    let said = "";
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`the holder didn't take the lock within 30 s:\n${said}`)), 30000);
      long.stdout.on("data", (c) => { said += c; if (/GOT/.test(said)) { clearTimeout(t); resolve(); } });
      long.stderr.on("data", (c) => { said += c; });
      long.on("exit", (code) => { clearTimeout(t); reject(new Error(`the holder ended (exit ${code}) before it took the lock:\n${said}`)); });
    });
    const late = await finished(start({ wait: 3 }));
    assert.equal(late.code, 2, late.out);
    assert.match(late.out, /REFUSED Another launch of Studio Pro 11\.17\.0 held its launch lock/);
    // killed without Exit-VersionLaunch: Windows closes its handle, and the next launch gets the lock at once
    const ended = finished(long);
    spawnSync("taskkill", ["/PID", String(long.pid), "/T", "/F"]);
    await ended;
    const next = await finished(start({ wait: 10 }));
    assert.equal(next.code, 0, next.out);
    assert.doesNotMatch(next.out, /REFUSED/);
  } finally {
    for (const c of kids) await stopChild(c);
    removeTemp(dir);
  }
});

test("side by side, a launch refuses while another open Studio Pro serves the same app's model-service token", { skip: !win, timeout: 120000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-model-token-"));
  try {
    fs.mkdirSync(path.join(dir, "mendix-agentic"));
    fs.writeFileSync(path.join(dir, "mendix-agentic", "app1.model-token"), "8802 tok-123");
    const other = (token) => ({ ...sp(10, "11.17.0"), cmd: `studiopro.exe --web-server-port=8802 --web-server-access-token=${token} C:\\apps\\a\\App.mpr` });
    const refused = openProblems({ version: "11.17.0", sideBySide: true, procs: [other("tok-123")], modelApp: "app1", localAppData: dir });
    assert.equal(refused.length, 1, refused.join("\n"));
    assert.match(refused[0], /Studio Pro pid 10 serves app1's model service .*Close that Studio Pro first/);
    // another token (another app's service, or an old one), no model service for this launch, or no token file yet: no refusal
    assert.deepEqual(openProblems({ version: "11.17.0", sideBySide: true, procs: [other("tok-999")], modelApp: "app1", localAppData: dir }), []);
    assert.deepEqual(openProblems({ version: "11.17.0", sideBySide: true, procs: [other("tok-123")], modelApp: "", localAppData: dir }), []);
    assert.deepEqual(openProblems({ version: "11.17.0", sideBySide: true, procs: [other("tok-123")], modelApp: "app2", localAppData: dir }), []);
    // the app itself open in that Studio Pro: only the "already open" refusal, not this one as well
    const own = openProblems({ version: "11.17.0", sideBySide: true, procs: [other("tok-123")], holder: 10, modelApp: "app1", localAppData: dir });
    assert.equal(own.length, 1, own.join("\n"));
    assert.match(own[0], /B is already open/);
  } finally { removeTemp(dir); }
});

test("both launchers hold the launch lock from before the port write until after the MCP check, and pass sideBySide", () => {
  for (const f of [path.join(OSP, "open-studio-pro.ps1"), path.join(ROOT, "skills", "autonomous", "scripts", "open-app.ps1")]) {
    const s = read(f);
    const at = (re) => { const m = re.exec(s); assert.ok(m, `${path.basename(f)}: ${re}`); return m.index; };
    const enter = at(/\$launch = Enter-VersionLaunch /), port = at(/\n\s*Set-VersionPort /), start = at(/Start-AppInStudioPro /);
    const mcp = at(/Wait-AppMcp /), mine = at(/Test-PortServedBy /), moved = at(/Compare-VersionMcpPorts /), exit = at(/finally \{ \$null = Stop-PortGuard \$guard 0; Exit-VersionLaunch \$launch(?:; if \(\$owner\) \{ Close-OpenCrashReport \$owner\.Id \})? \}/);
    assert.ok(enter < port && port < start && start < mcp && mcp < mine && mine < moved && moved < exit, path.basename(f));
    // the checks run again inside the lock, before the port write: the open apps and launch.mjs's (the port, memory)
    const again = at(/\$again = @\(Get-OpenProblems /), recheck = at(/\$recheck = try \{ "\$\((& )?node /);
    assert.ok(enter < again && again < recheck && recheck < port, `${path.basename(f)}: re-check inside the lock`);
    assert.match(s, /\$again \+= @\(\$recheck\.refuse /, `${path.basename(f)}: launch.mjs's refusals count`);
    // the wait for the lock comes from Get-LaunchWaitSeconds (short under the input lock)
    assert.match(s, /\$launch = Enter-VersionLaunch \S+ \(Get-LaunchWaitSeconds( -UnderInputLock)?\)/);
    // side by side, a listener table that can't be read stops the launch too, not only a wrong owner
    assert.match(s, /if \(\$null -eq \$mine\)/, `${path.basename(f)}: unknown owner refused`);
    // the guard is stopped in the finally, however the launch ends
    assert.match(s, /\} finally \{ \$null = Stop-PortGuard \$guard 0; Exit-VersionLaunch \$launch(?:; if \(\$owner\) \{ Close-OpenCrashReport \$owner\.Id \})? \}/, `${path.basename(f)}: guard stopped in finally`);
    assert.equal((s.match(/Get-OpenProblems [^\n]*\[bool\]\$p\.sideBySide/g) || []).length, 2, `${path.basename(f)}: both checks pass sideBySide`);
    // side by side, the port guard runs from just after the port write until after the MCP wait
    const guard = at(/\$guard = if \(\$p\.sideBySide\) \{ Start-PortGuard /), stopGuard = at(/Stop-PortGuard \$guard\)/);
    assert.ok(port < guard && guard < start && mcp < stopGuard && stopGuard < exit, `${path.basename(f)}: guard order`);
    assert.match(s, /\$launch = Enter-VersionLaunch [^\n]*\r?\n\$guard = \$null\r?\ntry \{/, `${path.basename(f)}: guard set before the try`);
    // the run configuration (same Settings.sqlite row) is written before the port and the guard, never while it runs
    const rc = s.search(/\$rc = node [^\n]*set-run-config\.mjs/);
    if (rc >= 0) assert.ok(again < rc && rc < port && rc < guard, `${path.basename(f)}: run configuration before the port write`);
  }
});

// SPB-122: the plan's own opener (planning/tools/open-app.ps1, in this repository only, not in an installed plugin) takes
// the same steps in the same order, in its own words (set-mcp-port.mjs, Start-Process, mcp-ping.mjs)
const PLAN_OPEN_APP = path.join(ROOT, "..", "..", "planning", "tools", "open-app.ps1");
test("the plan's open-app.ps1 holds the launch lock from before the port write until after the MCP check, with the guard, as the suite's launchers do", { skip: !fs.existsSync(PLAN_OPEN_APP) && "no planning/tools here (an installed plugin)" }, () => {
  const s = read(PLAN_OPEN_APP);
  const at = (re) => { const m = re.exec(s); assert.ok(m, `open-app.ps1: ${re}`); return m.index; };
  const enter = at(/\$launch = Enter-VersionLaunch \$version \(Get-LaunchWaitSeconds\)/);
  const again = at(/\$again = @\(Get-OpenProblems \$version \$a\.mpr \$App \$sideBySide \$modelApp\) \+ @\(Get-MachineProblems\)/);
  const stale = at(/\nRemove-StaleLock \$a\.mpr \$App/), others = at(/\$others = Get-VersionMcpPorts \$version/);
  const port = at(/set-mcp-port\.mjs'\) \$version \$a\.port/), guard = at(/\$guard = if \(\$sideBySide\) \{ Start-PortGuard \$version \$a\.port \}/);
  const start = at(/Start-StudioProProcess \$studioPro /), lock = at(/-Holder \{ param\(\$m\) Get-LockHolder \$m \}/), mcp = at(/node \(Join-Path \$here 'mcp-ping\.mjs'\) \$a\.port/);
  const stopGuard = at(/foreach \(\$g in @\(Stop-PortGuard \$guard\)\)/), mine = at(/\$mine = Test-PortServedBy \$a\.port \$owner\.Id/);
  const moved = at(/Compare-VersionMcpPorts \$others \$after/), exit = at(/\} finally \{ \$null = Stop-PortGuard \$guard 0; Exit-VersionLaunch \$launch \}/);
  // moved before mine: a lost port is told before a failed open can stop here (SPB-256)
  const order = { enter, again, stale, others, port, guard, start, lock, mcp, stopGuard, moved, mine, exit };
  const names = Object.keys(order);
  for (let i = 1; i < names.length; i++) assert.ok(order[names[i - 1]] < order[names[i]], `open-app.ps1: ${names[i - 1]} before ${names[i]}`);
  // the guard is set before the try, so the finally can always stop it
  assert.match(s, /\$launch = Enter-VersionLaunch [^\n]*\r?\n\$guard = \$null\r?\ntry \{/);
  // both open checks pass sideBySide; a port that isn't the new Studio Pro's, or can't be told, stops the launch
  assert.equal((s.match(/Get-OpenProblems \$version \$a\.mpr \$App \$sideBySide \$modelApp/g) || []).length, 2);
  assert.match(s, /if \(\$mine -eq \$false\) \{ Remove-TokenFiles; throw /);
  assert.match(s, /if \(\$null -eq \$mine\) \{ Remove-TokenFiles; throw /);
});

test("the port guard puts back only the one port text, and leaves a row that already says it alone", async () => {
  const { withPort } = await load(path.join(OSP, "hold-mcp-port.mjs"));
  const row = '{"A":1,"McpServerPort":7800,"ProjectSpecificSettings":{"x":{"ActiveConfigurationID":"c"}},"Z":"7800"}';
  assert.equal(withPort(row, 7801), row.replace('"McpServerPort":7800', '"McpServerPort":7801'));
  assert.equal(withPort(row, 7800), null);
  assert.equal(withPort('{"A":1}', 7801), null, "no port: nothing written");
  assert.equal(withPort('{"McpServerPort":1,"b":{"McpServerPort":2}}', 7801), null, "two ports: nothing written");
});

test("the MCP ports per process are read from the listener table, in the 11.15 and 11.17 forms", async () => {
  const { parseMcpPorts } = await load(path.join(ROOT, "skills", "studio-pro-authoring", "scripts", "lib", "app-identity.mjs"));
  const q = (pid, image, ...urls) => `Request queue name: Request queue is unnamed.\n    Processes:\n        ID: ${pid}, image: ${image}\n    URL groups:\n            Registered URLs:\n${urls.map((u) => `                ${u}\n`).join("")}`;
  const text = [
    "Snapshot of HTTP service state (Request Queue View): \n",
    q(3728, "C:\\Windows\\System32\\svchost.exe", "HTTP://*:5357/080E7D8A-9976-4CBF-893B-5D07E19A9AAA/"),
    q(11332, "C:\\Program Files\\Mendix\\11.15.0\\modeler\\studiopro.exe", "HTTP://LOCALHOST:63252/"),
    q(11332, "C:\\Program Files\\Mendix\\11.15.0\\modeler\\studiopro.exe", "HTTP://LOCALHOST:7790/MCP/"),
    q(8280, "C:\\Program Files\\Mendix\\11.17.0\\modeler\\studiopro.exe", "HTTP://127.0.0.1:7800:127.0.0.1/MCP/", "HTTP://[::1]:7800:[::1]/MCP/"),
    q(9001, "C:\\Program Files\\Mendix\\11.17.0\\modeler\\studiopro.exe", "HTTP://127.0.0.1:7801:127.0.0.1/MCP/"),
  ].join("");
  assert.deepEqual(parseMcpPorts(text), { 11332: [7790], 8280: [7800], 9001: [7801] });
  // a table with no MCP port is {}; text that isn't the table at all (an error, nothing) is unknown
  assert.deepEqual(parseMcpPorts(q(3728, "svchost.exe", "HTTP://*:5357/X/")), {});
  assert.equal(parseMcpPorts(""), null);
  assert.equal(parseMcpPorts("The requested operation requires elevation."), null);
});

test("the listener table read fails as unknown (null), never as a partial table", async () => {
  const { mcpPorts } = await load(path.join(ROOT, "skills", "studio-pro-authoring", "scripts", "lib", "app-identity.mjs"));
  if (!win) return;
  const partial = "Request queue name: Request queue is unnamed.\n    Processes:\n        ID: 5, image: x\n    URL groups:\n";
  // a timeout or a non-zero exit, with part of the table printed by then: null, not { } or a partial map
  assert.equal(mcpPorts(() => { const e = new Error("ETIMEDOUT"); e.stdout = partial; throw e; }), null);
  assert.equal(mcpPorts(() => { const e = new Error("exit 1"); e.stdout = "Error: 5"; throw e; }), null);
  assert.deepEqual(mcpPorts(() => `${partial}            Registered URLs:\n                HTTP://127.0.0.1:7800:127.0.0.1/MCP/\n`), { 5: [7800] });
});

// launch-core.ps1 over a stand-in `node` (a function wins over the program): what mcp-ports.mjs printed, and the answer.
// `json` is what the stand-in prints; `{ expr: true }` takes it as a PowerShell expression instead (to use $PID).
function withTable(json, lines, { expr = false } = {}) {
  const script = [`. '${CORE}'`, "$script:PortTableRetryPauseSeconds = 0", `function node { ${expr ? json : `'${json}'`} }`, ...lines].join("\n");
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

test("Test-PortServedBy: $true and $false from a table, $null when it can't be read or is empty", { skip: !win, timeout: 120000 }, () => {
  const ask = "$r = Test-PortServedBy 7800 5; if ($null -eq $r) { 'NULL' } elseif ($r) { 'TRUE' } else { 'FALSE' }";
  assert.equal(withTable('{\"5\":[7800]}', [ask]), "TRUE");
  assert.equal(withTable('{\"6\":[7800],\"5\":[7801]}', [ask]), "FALSE");
  assert.equal(withTable("null", [ask]), "NULL");
  assert.equal(withTable("{}", [ask]), "NULL", "an empty table after a port answered is a bad read");
  assert.equal(withTable("netsh failed", [ask]), "NULL");
  // Get-VersionMcpPorts: $null when the table is unknown, so Compare-VersionMcpPorts reports nothing (no false MOVED)
  const versionPorts = [
    "function Get-CimInstance { @([pscustomobject]@{ ProcessId = [int]$PID; ExecutablePath = 'C:\\Program Files\\Mendix\\11.17.0\\modeler\\studiopro.exe' }) }",
    "$v = Get-VersionMcpPorts '11.17.0'",
    "if ($null -eq $v) { 'NULL' } else { 'PORTS ' + (@($v[[int]$PID]) -join ',') }",
    "$before = @{ [int]$PID = @(7800) }",
    "'COMPARE ' + @(Compare-VersionMcpPorts $before $v).Count",
  ];
  assert.equal(withTable("null", versionPorts), "NULL\r\nCOMPARE 0".replace(/\r/g, process.platform === "win32" ? "\r" : ""));
  // the stand-in Studio Pro is this PowerShell ($PID): still on 7800 is nothing to report; moved to 7801 is one line
  assert.match(withTable(`'{"' + $PID + '":[7800]}'`, versionPorts, { expr: true }), /^PORTS 7800\r?\nCOMPARE 0$/);
  assert.match(withTable(`'{"' + $PID + '":[7801]}'`, versionPorts, { expr: true }), /^PORTS 7801\r?\nCOMPARE 1$/);
  // gone from the table (another pid serves): it served before and doesn't now
  assert.match(withTable(`'{"' + ($PID + 1) + '":[7800]}'`, versionPorts, { expr: true }), /^PORTS \r?\nCOMPARE 1$/);
});

test("Test-PortServedBy reads the listener table again before giving up: one failed read doesn't refuse a good launch", { skip: !win, timeout: 120000 }, () => {
  const counted = (answers) => [
    `$script:answers = @(${answers.map((a) => `'${a}'`).join(", ")}); $script:reads = 0`,
    "function node { $a = $script:answers[[Math]::Min($script:reads, $script:answers.Count - 1)]; $script:reads++; $a }",
  ];
  const ask = "$r = Test-PortServedBy 7800 5; \"$(if ($null -eq $r) { 'NULL' } elseif ($r) { 'TRUE' } else { 'FALSE' }) after $script:reads\"";
  const run = (answers) => {
    const script = [`. '${CORE}'`, "$script:PortTableRetryPauseSeconds = 0", ...counted(answers), ask].join("\n");
    const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { encoding: "utf8", timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  assert.equal(run(["null", '{"5":[7800]}']), "TRUE after 2");
  assert.equal(run(["netsh failed", "{}", '{"6":[7800]}']), "FALSE after 3");
  assert.equal(run(["null"]), "NULL after 3", "three bad reads: unknown");
  assert.equal(run(['{"5":[7800]}']), "TRUE after 1");
  // the budget: 3 reads of up to 60 s, 5 s apart
  const core = read(CORE);
  assert.match(core, /\$script:PortTableTries = 3\b/);
  assert.match(core, /\$script:PortTableRetryPauseSeconds = 5\b/);
});

test("Stop-PortGuard stops a guard that is still running, and a second call does nothing", { skip: !win, timeout: 60000 }, () => {
  const script = [
    `. '${CORE}'`,
    "$p = Start-Process node -ArgumentList '-e','setTimeout(()=>{},60000)' -PassThru -WindowStyle Hidden",
    "$out = Join-Path $env:TEMP \"guard-test-$PID.txt\"; Set-Content -LiteralPath $out 'guard: put back 7801 (was 7800)'",
    "$g = @{ proc = $p; out = $out }",
    "@(Stop-PortGuard $g 300) | ForEach-Object { \"LINE $_\" }",
    "\"EXITED $($p.HasExited)\"",
    "\"AGAIN $(@(Stop-PortGuard $g 0).Count)\"",
    "\"FILE $(Test-Path -LiteralPath $out)\"",
  ].join("\n");
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { encoding: "utf8", timeout: 50000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /LINE guard: put back 7801/);
  assert.match(r.stdout, /EXITED True/);
  assert.match(r.stdout, /AGAIN 0/);
  assert.match(r.stdout, /FILE False/);
});

// The port guard as a program, on a stand-in Settings.sqlite in a temp LOCALAPPDATA.
const GUARD = path.join(OSP, "hold-mcp-port.mjs");
async function settingsDb(port) {
  const { DatabaseSync } = await import("node:sqlite");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-guard-"));
  fs.mkdirSync(path.join(dir, "Mendix"));
  const file = path.join(dir, "Mendix", "Settings.sqlite");
  const db = new DatabaseSync(file);
  db.exec("create table ModelerSettings (Version text primary key, Settings text)");
  db.prepare("insert into ModelerSettings values (?, ?)").run("11.17.0", JSON.stringify({ McpServerPort: port, ProjectSpecificSettings: {} }));
  db.close();
  return { dir, file, DatabaseSync };
}
// Waits its turn: the guard may be writing at that moment.
const rowPort = (DatabaseSync, file) => { const db = new DatabaseSync(file); try { db.exec("PRAGMA busy_timeout = 5000"); return JSON.parse(db.prepare("select Settings from ModelerSettings").get().Settings).McpServerPort; } finally { db.close(); } };
const freePort = () => new Promise((resolve) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolve(p)); }); });
function guard(dir, args) {
  const child = spawn(process.execPath, ["--no-warnings", GUARD, ...args.map(String)], { env: { ...process.env, LOCALAPPDATA: dir }, windowsHide: true });
  return { child, done: finished(child) };
}

test("the port guard puts the port back, through a busy database, and stops once the port listens", { timeout: 60000 }, async () => {
  const port = await freePort();
  const { dir, file, DatabaseSync } = await settingsDb(port + 1);
  const busy = new DatabaseSync(file);
  let server, g;
  try {
    busy.exec("BEGIN EXCLUSIVE");
    g = guard(dir, ["11.17.0", port, 30]);
    await new Promise((r) => setTimeout(r, 3000));
    const released = Date.now();
    busy.exec("COMMIT");
    const deadline = Date.now() + 15000;
    while (rowPort(DatabaseSync, file) !== port && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
    assert.equal(rowPort(DatabaseSync, file), port, "put back after the database was free again");
    server = await new Promise((resolve) => { const s = net.createServer().listen(port, "127.0.0.1", () => resolve(s)); });
    const r = await g.done;
    assert.equal(r.code, 0, r.out);
    const at = new Date((r.out.match(/put back \d+ \(was \d+\) at (\S+)/) || [])[1]).getTime();
    assert.ok(at >= released - 50, `written only once the lock was gone:\n${r.out}`);
    assert.match(r.out, new RegExp(`guard: put back ${port} \\(was ${port + 1}\\)`));
    assert.match(r.out, new RegExp(`port ${port} is listening; stopped after 1 rewrite`));
  } finally {
    try { busy.close(); } catch {}
    server?.close();
    await stopChild(g?.child);
    removeTemp(dir);
  }
});

test("the port guard stops when its launcher is gone, and gives up at its limit", { timeout: 60000 }, async () => {
  const port = await freePort();
  const { dir } = await settingsDb(port);
  let launcher, g, lim;
  try {
    launcher = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { windowsHide: true });
    g = guard(dir, ["11.17.0", port, 30, launcher.pid]);
    await new Promise((r) => setTimeout(r, 1500));
    const killed = Date.now();
    launcher.kill();
    const r = await g.done;
    assert.equal(r.code, 3, r.out);
    assert.match(r.out, new RegExp(`the launch \\(pid ${launcher.pid}\\) is gone`));
    assert.ok(Date.now() - killed < 8000, "stopped within a few ticks");
    lim = guard(dir, ["11.17.0", port, 2]);
    const limit = await lim.done;
    assert.equal(limit.code, 1, limit.out);
    assert.match(limit.out, /gave up after 2 s and 0 rewrite/);
  } finally {
    for (const c of [g?.child, lim?.child, launcher]) await stopChild(c);
    removeTemp(dir);
  }
});

test("the port guard never creates a missing Settings.sqlite", { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-guard-none-"));
  try {
    const r = await guard(dir, ["11.17.0", await freePort(), 5]).done;
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /nothing to guard/);
    assert.equal(fs.existsSync(path.join(dir, "Mendix", "Settings.sqlite")), false);
    assert.equal(fs.existsSync(path.join(dir, "Mendix")), false);
  } finally { removeTemp(dir); }
});

test("the launch waits for the version lock only briefly under the input lock, and revive's timeout outlasts the whole reopen", { timeout: 60000 }, async () => {
  const { REOPEN_TIMEOUT_MS, REOPEN_WORST_CASE_S } = await load(path.join(OSP, "revive.mjs"));
  const { lockedLaunch, UNDER_INPUT_LOCK_ENV } = await load(path.join(OSP, "locked-launch.mjs"));
  const { LOCK_MS } = await load(path.join(ROOT, "hooks", "open-on-start.mjs"));
  const core = read(CORE);
  const num = (re) => Number((core.match(re) || [])[1]);
  const wait = num(/\$script:LaunchWaitSeconds = (\d+)/), locked = num(/\$script:LockedLaunchWaitSeconds = (\d+)/), guardS = num(/\$script:PortGuardSeconds = (\d+)/);
  assert.ok(locked > 0 && locked <= 120, `under the input lock: ${locked} s`);
  // the worst case, summed here from the launchers' own limits (not from revive's constant): the close, launch.mjs twice,
  // the short lock wait, the app's lock and MCP (each one sleep and check over), the listener table (before, up to
  // PortTableTries reads for the owner with pauses, after) and the guard's stop
  const { NETSH_SLOW_MS } = await load(path.join(ROOT, "skills", "studio-pro-authoring", "scripts", "lib", "app-identity.mjs"));
  const netsh = NETSH_SLOW_MS / 1000;
  // the app's lock at its longest (launch.lockWaitMinutes' maximum; SPB-227), the default being the launcher's own
  const { LOCK_WAIT_MAX_MINUTES, LOCK_WAIT_DEFAULT_MINUTES } = await load(path.join(ROOT, "lib", "settings.mjs"));
  assert.equal(num(/\$script:AppLockWaitMinutes = (\d+)/), LOCK_WAIT_DEFAULT_MINUTES);
  assert.match(core, /\$deadline = \$launched\.AddMinutes\(\$LockWaitMinutes\); \$owner = \$null/);
  const appLockMin = LOCK_WAIT_MAX_MINUTES, mcpMin = num(/function Wait-AppMcp\(\[int\]\$Port, \[int\]\$Minutes = (\d+)\)/);
  const tries = num(/\$script:PortTableTries = (\d+)/), pause = num(/\$script:PortTableRetryPauseSeconds = (\d+)/);
  assert.ok(appLockMin === 15 && mcpMin === 4 && tries === 3 && pause === 5, `${appLockMin} ${mcpMin} ${tries} ${pause}`);
  const close = 300, launchChecks = 2 * 39, settingsAndStart = 30;
  const launch = launchChecks + locked + netsh + settingsAndStart + (appLockMin * 60 + 3) + (mcpMin * 60 + 5 + 45) + 15 + (tries * netsh + (tries - 1) * pause) + netsh;
  assert.ok(REOPEN_TIMEOUT_MS > (close + launch) * 1000 * 1.2, `revive: ${REOPEN_TIMEOUT_MS / 1000} s vs ${close + launch} s`);
  assert.ok(LOCK_MS > launch * 1000 * 1.2, `open-on-start: ${LOCK_MS / 1000} s vs ${launch} s`);
  // revive's own sum is its named steps and at least this one
  const { REOPEN_STEPS_S } = await load(path.join(OSP, "revive.mjs"));
  assert.equal(REOPEN_WORST_CASE_S, Object.values(REOPEN_STEPS_S).reduce((a, b) => a + b, 0));
  assert.ok(REOPEN_WORST_CASE_S >= close + launch, `${REOPEN_WORST_CASE_S} vs ${close + launch}`);
  // review round 2 of SPB-227: a second launch outwaits the first one's hold of the version's launch lock, from the checks
  // inside it to the last port read (the launch less the first check and its own wait for the lock), with a margin
  const hold = launch - locked - launchChecks / 2;
  assert.ok(wait >= hold * 1.1, `a second launch waits ${wait} s for the launch lock; a launch can hold it ${hold} s`);
  assert.ok(wait <= 3600, `${wait}`);
  // the guard's own limit is the launch's window: the app's lock at its longest and MCP, not more than 20 minutes
  assert.ok(guardS >= appLockMin * 60 + mcpMin * 60 && guardS <= 1200, `${guardS}`);
  assert.equal(lockedLaunch("x.ps1", "C:/w").env[UNDER_INPUT_LOCK_ENV], "1");
  if (!win) return;
  const ask = (pre) => spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `${pre}; . '${CORE}'; "$(Get-LaunchWaitSeconds) $(Get-LaunchWaitSeconds -UnderInputLock)"`], { encoding: "utf8", env: { ...process.env, [UNDER_INPUT_LOCK_ENV]: "" } }).stdout.trim();
  assert.equal(ask("$env:MENDIX_LAUNCH_UNDER_INPUT_LOCK = $null"), `${wait} ${locked}`);
  assert.equal(ask("$env:MENDIX_LAUNCH_UNDER_INPUT_LOCK = '1'"), `${locked} ${locked}`);
  // read once and removed, so the Studio Pro the launch starts doesn't inherit it
  const left = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", `$env:MENDIX_LAUNCH_UNDER_INPUT_LOCK = '1'; . '${CORE}'; "[$env:MENDIX_LAUNCH_UNDER_INPUT_LOCK] $(Get-LaunchWaitSeconds)"`], { encoding: "utf8" }).stdout.trim();
  assert.equal(left, `[] ${locked}`);
  // the dry run names the lock file the launch uses and the wait that applies
  assert.match(read(path.join(OSP, "open-studio-pro.ps1")), /launch lock \(\$\(Get-VersionLaunchLockFile \$p\.version\); waits up to \$\(Get-LaunchWaitSeconds\) s/);
});

test("revive: on a side-by-side version the port refusal stands unless the listener table names the hung Studio Pro", async () => {
  const { portRefusalStands } = await load(path.join(OSP, "revive.mjs"));
  const owner = (pid) => () => pid;
  const base = { port: 7801, holderPid: 42 };
  assert.equal(portRefusalStands({ ...base, portHolder: null, sideBySide: true, owner: owner(7) }), false, "free port");
  assert.equal(portRefusalStands({ ...base, portHolder: 42, sideBySide: true, owner: owner(7) }), false, "the hung one by pid");
  assert.equal(portRefusalStands({ ...base, portHolder: 99, sideBySide: false, owner: owner(42) }), true, "another program");
  // pid 4: on other versions sortOut has caught any other Studio Pro, so it is the hung one
  assert.equal(portRefusalStands({ ...base, portHolder: 4, sideBySide: false, owner: owner(7) }), false);
  // side by side: only when the table names the hung one
  assert.equal(portRefusalStands({ ...base, portHolder: 4, sideBySide: true, owner: owner(42) }), false);
  assert.equal(portRefusalStands({ ...base, portHolder: 4, sideBySide: true, owner: owner(7) }), true, "another Studio Pro of the version serves it");
  assert.equal(portRefusalStands({ ...base, portHolder: 4, sideBySide: true, owner: owner(null) }), true, "unknown owner");
  assert.equal(portRefusalStands({ ...base, holderPid: undefined, portHolder: 4, sideBySide: true, owner: owner(null) }), true, "no hung one");
});

test("the port guard's read and write are one transaction: a writer in between waits and isn't undone", { timeout: 60000 }, async () => {
  const port = await freePort();
  const { dir, file, DatabaseSync } = await settingsDb(port + 1);
  let server;
  const g = (() => {
    const child = spawn(process.execPath, ["--no-warnings", GUARD, "11.17.0", String(port), "30"], { env: { ...process.env, LOCALAPPDATA: dir, HOLD_MCP_PORT_TEST_PAUSE_MS: "2500" }, windowsHide: true });
    return { child, done: finished(child) };
  })();
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("the guard never paused")), 15000);
      g.child.stdout.on("data", (c) => { if (/guard: test pause/.test(String(c))) { clearTimeout(t); resolve(); } });
    });
    // set-run-config.mjs's kind of write, while the guard holds its read: it must wait, then see the guard's write
    const other = new DatabaseSync(file, { timeout: 10000 });
    const started = Date.now();
    other.exec("BEGIN IMMEDIATE");
    const waited = Date.now() - started;
    const s = JSON.parse(other.prepare("select Settings from ModelerSettings").get().Settings);
    s.ProjectSpecificSettings["C:\\w\\b\\App.mpr"] = { ActiveConfigurationID: "run-config" };
    other.prepare("update ModelerSettings set Settings = ?").run(JSON.stringify(s));
    other.exec("COMMIT");
    other.close();
    assert.ok(waited > 1000, `the writer waited for the guard's transaction (${waited} ms)`);
    server = await new Promise((resolve) => { const sv = net.createServer().listen(port, "127.0.0.1", () => resolve(sv)); });
    const r = await g.done;
    assert.equal(r.code, 0, r.out);
    const db = new DatabaseSync(file);
    const row = JSON.parse(db.prepare("select Settings from ModelerSettings").get().Settings);
    db.close();
    assert.equal(row.McpServerPort, port, "the guard's write stands");
    assert.equal(row.ProjectSpecificSettings["C:\\w\\b\\App.mpr"]?.ActiveConfigurationID, "run-config", "and so does the other writer's");
  } finally {
    await stopChild(g.child);
    server?.close();
    removeTemp(dir);
  }
});

test("side by side, a known workspace on the version with the same mcpPort is a warning; other versions and ports aren't", async () => {
  const { sharedPortWarnings, knownMprs } = await load(path.join(OSP, "launch.mjs"));
  const settings = { workspace: "C:\\w\\b", mpr: "C:\\w\\b\\app\\App.mpr", version: "11.17.0", port: 7801, sideBySide: true };
  const projects = {
    "c:\\w\\a": { name: "A", studioProVersion: "11.17.0", mcpPort: 7801 },
    "c:\\w\\c": { name: "C", studioProVersion: "11.17.0", mcpPort: 7802 },
    "c:\\w\\d": { name: "D", studioProVersion: "11.12.6", mcpPort: 7801 },
  };
  const find = (dir) => { const ws = path.dirname(dir).toLowerCase(); return projects[ws] || ws === "c:\\w\\b" ? path.dirname(dir) : null; };
  const readP = (ws) => projects[ws.toLowerCase()];
  const mprs = ["C:\\w\\a\\app\\App.mpr", "C:/w/a/app/App.mpr", "C:\\w\\b\\app\\App.mpr", "C:\\w\\c\\app\\App.mpr", "C:\\w\\d\\app\\App.mpr", "C:\\nowhere\\x\\App.mpr"];
  const w = sharedPortWarnings(settings, mprs, { find, read: readP });
  assert.equal(w.length, 1, w.join("\n"));
  assert.match(w[0], /^A \(C:\\w\\a\) is on Studio Pro 11\.17\.0 with the same mcpPort 7801/);
  assert.deepEqual(sharedPortWarnings({ ...settings, sideBySide: false }, mprs, { find, read: readP }), []);
  // the list comes from Studio Pro's own row of the version, read-only; nothing when there's no file
  const { dir, file } = await settingsDb(7801);
  try {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(file);
    db.prepare("update ModelerSettings set Settings = ?").run(JSON.stringify({ McpServerPort: 7801, ProjectSpecificSettings: { "C:\\w\\a\\app\\App.mpr": {}, "C:\\w\\b\\app\\App.mpr": {} } }));
    db.close();
    assert.deepEqual(await knownMprs("11.17.0", { file }), ["C:\\w\\a\\app\\App.mpr", "C:\\w\\b\\app\\App.mpr"]);
    assert.deepEqual(await knownMprs("11.12.6", { file }), []);
    assert.deepEqual(await knownMprs("11.17.0", { file: path.join(dir, "none.sqlite") }), []);
    assert.equal(fs.existsSync(path.join(dir, "none.sqlite")), false);
  } finally { removeTemp(dir); }
});

test("a launch reports another Studio Pro of the version that stopped serving its port, and nothing else", { skip: !win, timeout: 60000 }, () => {
  // pid $PID stands in for a live Studio Pro; 999999 for one that closed during the launch (fine)
  const script = [
    `. '${CORE}'`,
    "$before = @{ [int]$PID = @(7800); 999999 = @(7802) }",
    "$same = @{ [int]$PID = @(7800) }; $moved = @{ [int]$PID = @(7801) }",
    "\"SAME: $(@(Compare-VersionMcpPorts $before $same).Count)\"",
    "@(Compare-VersionMcpPorts $before $moved) | ForEach-Object { \"MOVED: $_\" }",
  ].join("\n");
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /SAME: 0/);
  const moved = r.stdout.split(/\r?\n/).filter((l) => l.startsWith("MOVED: "));
  assert.equal(moved.length, 1, r.stdout);
  assert.match(moved[0], /served MCP on port 7800 before this launch and doesn't now \(serves: 7801\)/);
});

test("revive: another Studio Pro of a side-by-side version doesn't stop a reopen; on other versions it still does", async () => {
  const { sortOut } = await load(path.join(OSP, "revive.mjs"));
  const mpr = "C:/Apps/b/App.mpr";
  const p = (pid, ver, file) => ({ pid, exe: `C:/Program Files/Mendix/${ver}/modeler/studiopro.exe`, cmd: `"studiopro.exe" "${file}"` });
  let r = sortOut([p(1, "11.17.0", mpr), p(2, "11.17.0", "C:/Apps/a/App.mpr")], { pid: 1, mpr, version: "11.17.0" });
  assert.equal(r.holder.pid, 1);
  assert.deepEqual(r.problems, []);
  r = sortOut([p(1, "11.12.99", mpr), p(2, "11.12.99", "C:/Apps/a/App.mpr")], { pid: 1, mpr, version: "11.12.99" });
  assert.match(r.problems[0], /another Studio Pro 11\.12\.99 is open \(pid 2\)/);
});

test("open-on-start: a side-by-side version's session-start lock is per workspace, so app A's launch doesn't read as app B's (the input lock still runs them one at a time)", async () => {
  const { lockPath } = await load(path.join(ROOT, "hooks", "open-on-start.mjs"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-oos-locks-"));
  const before = process.env.OPEN_ON_START_LOCK_DIR;
  process.env.OPEN_ON_START_LOCK_DIR = dir;
  try {
    assert.notEqual(lockPath("11.17.0", "C:/w/a"), lockPath("11.17.0", "C:/w/b"));
    assert.equal(lockPath("11.17.0", "C:/w/a"), lockPath("11.17.0", "c:\\w\\a\\"));
    // every other version: one lock for the version, whatever the workspace
    assert.equal(lockPath("11.12.99", "C:/w/a"), lockPath("11.12.99", "C:/w/b"));
    assert.equal(lockPath("11.12.99", "C:/w/a"), lockPath("11.12.99"));
  } finally {
    if (before === undefined) delete process.env.OPEN_ON_START_LOCK_DIR; else process.env.OPEN_ON_START_LOCK_DIR = before;
    removeTemp(dir);
  }
});
