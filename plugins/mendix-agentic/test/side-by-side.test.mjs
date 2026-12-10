// SPB-049: two apps open on the same Studio Pro version at once, on the versions proven for it (launch.mjs
// SIDE_BY_SIDE_VERSIONS, 11.17.0 only). The launchers stop refusing another Studio Pro of such a version, every launch
// of a version holds its launch lock (launch-core.ps1 Enter-VersionLaunch) from the port write until its MCP answers,
// and a launch proves its port is its own Studio Pro's and that the version's others still serve theirs.
// Nothing here opens or closes a Studio Pro: Get-OpenProblems runs on a stand-in process list, the lock in a temp folder.
// Run with: node --test plugins/mendix-agentic/test/side-by-side.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OSP = path.join(ROOT, "skills", "open-studio-pro", "scripts");
const CORE = path.join(OSP, "launch-core.ps1");
const load = (f) => import(pathToFileURL(f).href);
const win = process.platform === "win32";
const read = (f) => fs.readFileSync(f, "utf8");

test("side by side is proven on 11.17.0 only; every other version keeps the refusal", async () => {
  const { SIDE_BY_SIDE_VERSIONS, sideBySide, launchSettings } = await load(path.join(OSP, "launch.mjs"));
  assert.deepEqual(SIDE_BY_SIDE_VERSIONS, ["11.17.0"]);
  assert.equal(sideBySide("11.17.0"), true);
  for (const v of ["11.12.6", "11.12.2", "11.15.0", "11.17", "11.17.1", undefined, null]) assert.equal(sideBySide(v), false, String(v));
  const project = (v) => ({ studioProVersion: v, mcpPort: 7801, mprPath: "C:/x/App.mpr", checkoutDir: "C:/x", workspace: "C:/w" });
  assert.equal(launchSettings(project("11.17.0")).settings.sideBySide, true);
  assert.equal(launchSettings(project("11.12.6")).settings.sideBySide, false);
});

// Get-OpenProblems over a stand-in process list (a function named Get-CimInstance wins over the cmdlet) and a stand-in
// lock reader, so no real Studio Pro is looked at.
function openProblems({ version, sideBySide, procs, holder = null }) {
  const list = procs.map((p) => `[pscustomobject]@{ ProcessId = ${p.pid}; ExecutablePath = ${p.exe ? `'${p.exe}'` : "$null"} }`).join(", ");
  const script = [
    `. '${CORE}'`,
    `function Get-CimInstance { @(${list}) }`,
    `function Get-LockHolder([string]$Mpr) { ${holder ? `[pscustomobject]@{ Id = ${holder} }` : "$null"} }`,
    `@(Get-OpenProblems '${version}' 'C:\\apps\\b\\App.mpr' 'B' $${sideBySide ? "true" : "false"}) | ForEach-Object { "P: $_" }`,
  ].join("\n");
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.split(/\r?\n/).filter((l) => l.startsWith("P: ")).map((l) => l.slice(3));
}
const sp = (pid, v) => ({ pid, exe: `C:\\Program Files\\Mendix\\${v}\\modeler\\studiopro.exe` });

test("Get-OpenProblems: another 11.17.0 open is no refusal when side by side; the other refusals still fire", { skip: !win, timeout: 120000 }, () => {
  // another Studio Pro of the version open
  assert.deepEqual(openProblems({ version: "11.17.0", sideBySide: true, procs: [sp(10, "11.17.0")] }), []);
  assert.match(openProblems({ version: "11.17.0", sideBySide: false, procs: [sp(10, "11.17.0")] })[0], /A Studio Pro 11\.17\.0 is already open \(pid 10\)/);
  assert.match(openProblems({ version: "11.12.6", sideBySide: false, procs: [sp(10, "11.12.6")] })[0], /share one MCP port setting/);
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
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a launch that can't get the lock in time refuses and names it; a holder that dies frees it", { skip: !win, timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-launch-lock-"));
  try {
    const long = holder(dir, "11.17.0", { hold: 60000 });
    const got = new Promise((resolve) => long.stdout.on("data", (c) => { if (/GOT/.test(String(c))) resolve(); }));
    await got;
    const late = await finished(holder(dir, "11.17.0", { wait: 3 }));
    assert.equal(late.code, 2, late.out);
    assert.match(late.out, /REFUSED Another launch of Studio Pro 11\.17\.0 held its launch lock/);
    // killed without Exit-VersionLaunch: Windows closes its handle, and the next launch gets the lock at once
    const ended = finished(long);
    spawnSync("taskkill", ["/PID", String(long.pid), "/T", "/F"]);
    await ended;
    const next = await finished(holder(dir, "11.17.0", { wait: 10 }));
    assert.equal(next.code, 0, next.out);
    assert.doesNotMatch(next.out, /REFUSED/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("both launchers hold the launch lock from before the port write until after the MCP check, and pass sideBySide", () => {
  for (const f of [path.join(OSP, "open-studio-pro.ps1"), path.join(ROOT, "skills", "autonomous", "scripts", "open-app.ps1")]) {
    const s = read(f);
    const at = (re) => { const m = re.exec(s); assert.ok(m, `${path.basename(f)}: ${re}`); return m.index; };
    const enter = at(/\$launch = Enter-VersionLaunch /), port = at(/\n\s*Set-VersionPort /), start = at(/Start-AppInStudioPro /);
    const mcp = at(/Wait-AppMcp /), mine = at(/Test-PortServedBy /), moved = at(/Compare-VersionMcpPorts /), exit = at(/finally \{ Exit-VersionLaunch \$launch \}/);
    assert.ok(enter < port && port < start && start < mcp && mcp < mine && mine < moved && moved < exit, path.basename(f));
    // the checks run again inside the lock, before the port write
    const again = at(/\$again = @\(Get-OpenProblems /);
    assert.ok(enter < again && again < port, `${path.basename(f)}: re-check inside the lock`);
    assert.equal((s.match(/Get-OpenProblems [^\n]*\[bool\]\$p\.sideBySide/g) || []).length, 2, `${path.basename(f)}: both checks pass sideBySide`);
    // side by side, the port guard runs from just after the port write until after the MCP wait
    const guard = at(/\$guard = if \(\$p\.sideBySide\) \{ Start-PortGuard /), stopGuard = at(/Stop-PortGuard \$guard/);
    assert.ok(port < guard && guard < start && mcp < stopGuard && stopGuard < exit, `${path.basename(f)}: guard order`);
  }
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
  assert.deepEqual(parseMcpPorts(""), {});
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
  r = sortOut([p(1, "11.12.6", mpr), p(2, "11.12.6", "C:/Apps/a/App.mpr")], { pid: 1, mpr, version: "11.12.6" });
  assert.match(r.problems[0], /another Studio Pro 11\.12\.6 is open \(pid 2\)/);
});

test("open-on-start: a side-by-side version's session-start lock is per workspace, so two apps on it open together", async () => {
  const { lockPath } = await load(path.join(ROOT, "hooks", "open-on-start.mjs"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mx-oos-locks-"));
  const before = process.env.OPEN_ON_START_LOCK_DIR;
  process.env.OPEN_ON_START_LOCK_DIR = dir;
  try {
    assert.notEqual(lockPath("11.17.0", "C:/w/a"), lockPath("11.17.0", "C:/w/b"));
    assert.equal(lockPath("11.17.0", "C:/w/a"), lockPath("11.17.0", "c:\\w\\a\\"));
    // every other version: one lock for the version, whatever the workspace
    assert.equal(lockPath("11.12.6", "C:/w/a"), lockPath("11.12.6", "C:/w/b"));
    assert.equal(lockPath("11.12.6", "C:/w/a"), lockPath("11.12.6"));
  } finally {
    if (before === undefined) delete process.env.OPEN_ON_START_LOCK_DIR; else process.env.OPEN_ON_START_LOCK_DIR = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
