// SPB-206: from an elevated session (Claude Code runs elevated on the studio boxes), Studio Pro is started at normal
// level, through a one-off Task Scheduler task, so a normal-level launcher (the boxes' sign-in opener) can still read its
// path; and the "version can't be read" refusal says why and what fixes it.
// The live check runs only in an elevated session on Windows; it starts cmd.exe, never Studio Pro.
// Run with: node --test plugins/mendix-agentic/test/unelevated-start.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CORE = path.join(ROOT, "skills", "open-studio-pro", "scripts", "launch-core.ps1");
const PLAN_OPEN_APP = path.join(ROOT, "..", "..", "planning", "tools", "open-app.ps1");
const win = process.platform === "win32";
function ps(lines, timeout = 120000) {
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", [`. '${CORE}'`, ...lines].join("\n")], { encoding: "utf8", timeout });
  return { status: r.status, out: r.stdout + r.stderr };
}
const elevated = win && /S-1-16-12288/.test(spawnSync(path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "whoami.exe"), ["/groups"], { encoding: "utf8" }).stdout ?? "");

test("a Studio Pro whose version can't be read is refused with the reason and the fix", { skip: !win, timeout: 120000 }, () => {
  const r = ps(["function Get-CimInstance { @([pscustomobject]@{ ProcessId = 12; ExecutablePath = $null; CommandLine = $null }) }",
    "Get-OpenProblems '11.12.6' 'C:\\nowhere\\App.mpr' 'the app' $true ''"]);
  assert.equal(r.status, 0, r.out);
  const line = r.out.replace(/\s+/g, " ");
  assert.match(line, /A Studio Pro whose version can't be read is open \(pid 12\): it runs elevated \(started from an elevated session, such as an agent's or 'Run as administrator'\) or as another user/);
  assert.match(line, /Close it first \(in its own window, or from the session that opened it\), or run this launch from an elevated PowerShell, which can see it\./);
});

test("the start command is Start-Process with single-quoted literals, the arguments passed as one string as they are", { skip: !win, timeout: 120000 }, () => {
  const r = ps([
    "Get-UnelevatedStartCommand 'C:\\Program Files\\Mendix\\11.12.6\\modeler\\studiopro.exe' '--web-server-port=8797 \"C:\\Users\\o''brien\\App.mpr\"'",
    "Get-UnelevatedStartCommand 'C:\\x.exe' ''",
  ]);
  assert.equal(r.status, 0, r.out);
  const [a, b] = r.out.trim().split(/\r?\n/);
  assert.equal(a, "Start-Process -FilePath 'C:\\Program Files\\Mendix\\11.12.6\\modeler\\studiopro.exe' -ArgumentList '--web-server-port=8797 \"C:\\Users\\o''brien\\App.mpr\"'");
  assert.equal(b, "Start-Process -FilePath 'C:\\x.exe'");
});

test("every Studio Pro start goes through Start-StudioProProcess, which starts at normal level when the session is elevated", () => {
  const s = fs.readFileSync(CORE, "utf8");
  const fn = s.slice(s.indexOf("function Start-AppInStudioPro"), s.indexOf("function Get-McpFix"));
  assert.match(fn, /Start-StudioProProcess \$StudioPro \(\(@\(\$ArgList\) \+ "`"\$Mpr`""\) -join ' '\)/);
  assert.doesNotMatch(fn, /Start-Process/);
  const start = s.slice(s.indexOf("function Start-StudioProProcess"), s.indexOf("function Start-AppInStudioPro"));
  assert.match(start, /if \(Test-Elevated\) \{\r?\n\s+if \(Start-Unelevated \$StudioPro \$Arguments\)/);
  // the task is a normal-level, signed-in-session one, removed however the start ends
  assert.match(s, /New-ScheduledTaskPrincipal -UserId [^\n]* -LogonType Interactive -RunLevel Limited/);
  assert.match(s, /\} finally \{ Unregister-ScheduledTask -TaskName \$name -Confirm:\$false/);
  if (fs.existsSync(PLAN_OPEN_APP)) {
    const plan = fs.readFileSync(PLAN_OPEN_APP, "utf8");
    assert.match(plan, /try \{ Start-StudioProProcess \$studioPro /);
    assert.doesNotMatch(plan, /Start-Process \$studioPro/);
  }
});

test("from an elevated session, Start-Unelevated runs the program at normal (Medium) level and removes its task", { skip: !elevated && "needs an elevated session on Windows", timeout: 180000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spb-206-"));
  const out = path.join(dir, "groups.txt");
  try {
    const r = ps([`$ok = Start-Unelevated 'C:\\Windows\\System32\\cmd.exe' '/c whoami /groups > "${out}"'`, "\"OK $ok\"",
      "\"LEFT $(@(Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like 'mendix-agentic start *' }).Count)\""]);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /^OK True$/m, r.out);
    assert.match(r.out, /^LEFT 0$/m, "the one-off task is gone");
    const deadline = Date.now() + 20000;
    while (!fs.existsSync(out) && Date.now() < deadline) spawnSync("powershell", ["-NoProfile", "-Command", "Start-Sleep -Milliseconds 500"]);
    const groups = fs.readFileSync(out, "utf8");
    assert.match(groups, /S-1-16-8192/, "Medium Mandatory Level");
    assert.doesNotMatch(groups, /S-1-16-12288/, "not High");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
