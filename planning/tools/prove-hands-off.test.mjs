// prove-hands-off.mjs without a Studio Pro or a Claude session: what it refuses, whose processes it stops, who pressed
// Approve, and that a run is judged from the remote, whatever the session said.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { count, runPart } from "./prove-version/core.mjs";
import { approver, asideCheck, brokeOff, byName, cleanEnv, closeDown, compare, costOf, earlierTries, extraFiles, inJob, jobOf, judge, makeWorkspace, moved, namesPath, noteStudioPros, notPassed, pressApprove, PRESSED_BY, processes, putNote, ranRed, report, save, sessionsOf, settle, settled, shownRed, startOnce, stopJob, stopStudioPros, stopThese, studioProsOwn, suiteProblems, testsIn, ticketId, ticketText, verdict, FLOW, TEST } from "./prove-version/hands-off.mjs";
import { AUTO, heldBy, SUITE } from "./prove-version/session.mjs";
import { handsOffFile, putBackLeft, takeTurn } from "./prove-version/turn.mjs";
import { readSettings } from "../../plugins/mendix-agentic/lib/settings.mjs";

const CMD = path.join(import.meta.dirname, "prove-hands-off.mjs");
const temp = (t) => { const d = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "hands-off-"))); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })); return d; };
const git = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8", stdio: "pipe" }).trim();

test("refused before anything is touched: no version, a project's name or folder, a version with no test app", () => {
  const run = (...a) => spawnSync(process.execPath, [CMD, ...a], { encoding: "utf8" });
  assert.match(run().stderr, /^usage/); assert.match(run("11.12.6", "--minutes", "0").stderr, /^usage/);
  for (const cmd of [CMD, path.join(import.meta.dirname, "prove-version.mjs")]) for (const a of [["9.9.9", "--out"], ["9.9.9", "--out", "--restore"]]) { const r = spawnSync(process.execPath, [cmd, ...a], { encoding: "utf8" }); assert.equal(r.status, 2); assert.match(r.stderr, /^--out needs a folder/); }
  for (const p of ["Titan Time", "C:/Users/Josh/Mendix/Titan Time", "9.9.9"]) { const r = run(p); assert.equal(r.status, 2); assert.match(r.stderr, /^REFUSED: /); }
});

test("its sessions get only what they need: no marks of the session it was started from, and no credential but Claude's own", () => {
  const kept = { PATH: "p", Path: "q", PATHEXT: ".EXE", SystemRoot: "s", "ProgramFiles(x86)": "x", HOME: "h", LOCALAPPDATA: "l", TEMP: "t", CLAUDE_CONFIG_DIR: "c", CLAUDE_CODE_OAUTH_TOKEN: "t", NO_PROXY: "localhost", ANTHROPIC_BASE_URL: "https://gateway", CLAUDE_CODE_USE_BEDROCK: "1" };
  const dropped = { CLAUDECODE: "1", CLAUDE_CODE_CHILD_SESSION: "1", CLAUDE_CODE_SESSION_ID: "x", AI_AGENT: "a", MENDIX_PAT: "s", MENDIX_WORKSPACE: "w", GH_TOKEN: "s", MX_TEST_PASSWORD: "s", MXCLOUD_PAT: "s", AWS_SECRET_ACCESS_KEY: "s", APP_JWT: "s", BEARER: "s", AZURE_CLIENT_CERT: "s", SMTP_LOGIN: "s",
    DB: "Server=x;User=u;Password=s", FEED: "https://u:a/b@host/x", HTTPS_PROXY: "http://u:s@proxy:1", MY_PATH: "x", SOMETHING: "s" };
  assert.deepEqual(cleanEnv({ ...kept, ...dropped }), kept);
  // said by name, never what is in them, and only what a session may miss
  assert.deepEqual(notPassed({ ...kept, ...dropped }), ["AWS_SECRET_ACCESS_KEY", "HTTPS_PROXY"]); assert.deepEqual(notPassed({ PATH: "p", GH_TOKEN: "s", AWS_REGION: "x" }), []);
  assert.deepEqual(notPassed({ ANTHROPIC_BASE_URL: "https://u:s@gw", ANTHROPIC_MODEL: "m", CLAUDE_CODE_USE_VERTEX: "1", ALL_PROXY: "x" }), ["ALL_PROXY", "ANTHROPIC_BASE_URL", "ANTHROPIC_MODEL", "CLAUDE_CODE_USE_VERTEX"]);
});

test("a path in a command line counts only as itself", () => {
  for (const [c, yes] of [["node C:/w/hands-off/run.mjs", 1], ['x "C:\\w\\hands-off"', 1], ["x C:\\w\\hands-off", 1], ["x C:/w/hands-off-last/a", 0], ["x C:/w/hands-off-copy", 0], ["x C:/w/hands-off.json", 0]]) assert.equal(namesPath(c, "C:\\w\\hands-off"), !!yes, c);
  assert.ok(approver({ name: "msedge.exe", cmd: 'msedge "--user-data-dir=C:\\w\\.browser" x' }, "C:/w")); assert.ok(!approver({ name: "msedge.exe", cmd: "msedge --user-data-dir=C:/w/.browser2" }, "C:/w")); assert.ok(!approver({ name: "notepad.exe", cmd: "--user-data-dir=C:/w/.browser" }, "C:/w"));
});

const win = { skip: process.platform !== "win32", timeout: 180000 }, BASH = "C:/Program Files/Git/bin/bash.exe", quiet = { write: () => {} }, pause = (s) => new Promise((r) => setTimeout(r, s * 1000));
const until = async (f, s = 40) => { for (let i = 0; i < s * 2; i++) { if (f()) return true; await pause(0.5); } return false; };
const size = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
// what a session can leave going: Git Bash's loop and sleep with no parent left, one with no environment, a detached node;
// each writes to a file of its own, so that it stopped is seen from that, not from the code under test
const LEAVES = `const { spawn, spawnSync } = require("node:child_process"), d = process.argv[1].split(require("node:path").sep).join("/"), bash = "${BASH}";
  require("node:fs").writeFileSync(d + "/loop.sh", 'while true; do echo x >> "$1"; sleep 0.2; done');
  spawnSync(bash, ["-c", '(nohup bash "$0/loop.sh" "$0/bash" >/dev/null 2>&1 &); (env -i /usr/bin/bash "$0/loop.sh" "$0/bare" >/dev/null 2>&1 &); (setsid sleep 60 >/dev/null 2>&1 &); exit 0', d], { stdio: "ignore", windowsHide: true });
  spawn(process.execPath, ["-e", 'setInterval(() => require("node:fs").appendFileSync(process.argv[1], "x"), 200)', d + "/node"], { detached: true, stdio: "ignore", windowsHide: true }).unref();`;
const writing = (d) => ["bash", "bare", "node"].every((f) => size(path.join(d, f)) > 2);
const stopped = async (d) => { const now = () => ["bash", "bare", "node"].map((f) => size(path.join(d, f))), a = now(); await pause(1.5); assert.deepEqual(now(), a, "something still writes"); };
let n = 0; const id = () => `PROOF-test-${process.pid}-${++n}`;

test("everything the work left going ends with it, and a program just like it outside the job goes on", win, async (t) => {
  const d = temp(t), other = temp(t), o = spawn(process.execPath, ["-e", LEAVES + "setInterval(() => {}, 1000);", other], { stdio: "ignore", windowsHide: true }), job = id();
  try {
  assert.ok(await until(() => writing(other)));
  const r = await inJob(job, ["-e", `${LEAVES} const w = () => ["bash", "bare", "node"].every((f) => { try { return require("node:fs").statSync(d + "/" + f).size > 2; } catch { return false; } }); const i = setInterval(() => { if (w()) process.exit(5); }, 200);`, d], 60000, { died: path.join(d, "died"), out: quiet, err: quiet });
  assert.deepEqual(r, { code: 5, late: false }); assert.ok(writing(d)); await stopped(d);
  const a = size(path.join(other, "bash")), b = size(path.join(other, "node")); assert.ok(await until(() => size(path.join(other, "bash")) > a && size(path.join(other, "node")) > b, 5), "one outside the job was stopped");
  assert.equal(stopJob(job), false, "the job is gone with its holder");
  } finally { for (let i = 0; i < 5; i++) { const left = processes().filter((p) => p.cmd.replaceAll("\\", "/").includes(path.basename(other))); if (!left.length) break; stopThese(left); } o.kill(); }
});
test("the work ends its own leavings and goes on itself; nothing can leave the job", win, async (t) => {
  const d = temp(t), job = id(), mod = new URL("./prove-version/hands-off.mjs", import.meta.url).href;
  // one started with the flag that asks Windows to let it out (it leaves the job node makes, which allows that, but not the run's)
  const away = `Add-Type -Name N -Namespace A -MemberDefinition '[DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool CreateProcess(IntPtr a, System.Text.StringBuilder c, IntPtr x, IntPtr y, bool i, uint f, IntPtr e, IntPtr d, byte[] s, byte[] m);'; $s = New-Object byte[] 104; $s[0] = 104; $m = New-Object byte[] 24; "$([A.N]::CreateProcess(0, (New-Object Text.StringBuilder 'ping -n 60 127.0.0.1'), 0, 0, $false, 0x09000000, 0, 0, $s, $m)) $([BitConverter]::ToInt32($m, 16))"`;
  let out = ""; const r = await inJob(job, ["--input-type=module", "-e", `import { createRequire } from "node:module"; import fs from "node:fs"; import { execFileSync } from "node:child_process"; const d0 = process.argv[1]; new Function("require", "process", ${JSON.stringify(LEAVES)})(createRequire("file:///C:/x.js"), process);
    const { stopJob } = await import(${JSON.stringify(mod)}), size = (f) => { try { return fs.statSync(d0 + "/" + f).size; } catch { return 0; } }, wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), all = () => ["bash", "bare", "node"].map(size);
    while (!all().every((x) => x > 2)) await wait(0.3); console.log("away " + execFileSync("powershell", ["-NoProfile", "-Command", process.argv[2]], { encoding: "utf8" }).trim());
    const said = [], had = stopJob(${JSON.stringify(job)}, { keep: process.pid, log: (x) => said.push(x) }), a = all(); console.log(said.join('; ')); await wait(1.5); console.log(JSON.stringify([had, all().join() === a.join()])); process.exit(4);`, d, away], 90000, { died: path.join(d, "died"), out: { write: (x) => { out += x; } }, err: { write: (x) => { out += x; } } });
  assert.equal(r.code, 4, out); const away1 = out.match(/away True (\d+)/)?.[1]; assert.ok(away1, out); assert.match(out, new RegExp(`ping\\.exe ${away1} stopped`, "i")); assert.match(out, /\[true,true\]/);
});
test("a session in session.ps1's own job is in the run's too: what it left going ends with the run", win, async (t) => {
  const d = temp(t); let err = "";
  const r = await inJob(id(), ["-e", `const { spawn } = require("node:child_process"), fs = require("node:fs"), d = process.argv[1], c = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", process.argv[2], "-Exe", process.execPath, "-Arguments", d + "/session.js", "-Log", d + "/log", "-WorkDir", d], { stdio: "inherit", windowsHide: true });
    c.on("exit", () => process.exit(9)); setInterval(() => { if (["bash", "bare", "node"].every((f) => { try { return fs.statSync(d + "/" + f).size > 20; } catch { return false; } })) process.exit(6); }, 200);`,
    (fs.writeFileSync(path.join(d, "session.js"), `process.argv = [process.argv[0], ${JSON.stringify(d)}]; ${LEAVES} setInterval(() => {}, 1000);`), d), path.join(AUTO, "session.ps1")], 60000, { died: path.join(d, "died"), out: quiet, err: { write: (x) => { err += x; } } });
  assert.equal(r.code, 6, err); assert.doesNotMatch(err, /no job object/); assert.ok(writing(d)); await stopped(d);
});
test("when the command is killed its work is ended, by the process that holds the job, and the time is noted", win, async (t) => {
  const d = temp(t), job = id(), died = path.join(d, "died"), mod = new URL("./prove-version/hands-off.mjs", import.meta.url).href;
  const c = spawn(process.execPath, ["--input-type=module", "-e", `const { inJob } = await import(${JSON.stringify(mod)}); await inJob(${JSON.stringify(job)}, ["-e", process.argv[1], process.argv[2]], 90000, { died: process.argv[3] });`, `${LEAVES} setInterval(() => {}, 1000);`, d, died], { stdio: "ignore", windowsHide: true });
  assert.ok(await until(() => writing(d))); const at = Date.now(); c.kill("SIGKILL"); assert.ok(await until(() => fs.existsSync(died), 15)); assert.ok(Math.abs(Number(fs.readFileSync(died, "utf8")) - at) < 5000);
  assert.ok(await until(() => { stopJob(job); return stopJob(job) === false; })); await stopped(d);
});
test("git and hooks are let finish; the rest isn't waited for", win, async (t) => {
  const d = temp(t), hooks = path.join(d, ".claude/hooks"); fs.mkdirSync(hooks, { recursive: true }); fs.writeFileSync(path.join(hooks, "h.mjs"), `import fs from "node:fs"; setTimeout(() => fs.writeFileSync(${JSON.stringify(path.join(d, "done"))}, "x"), 6000);`);
  await inJob(id(), ["-e", `const { spawn } = require("node:child_process"); spawn(process.execPath, [process.argv[1]], { detached: true, stdio: "ignore" }).unref(); setTimeout(() => process.exit(0), 500);`, path.join(hooks, "h.mjs")], 60000, { died: path.join(d, "died"), out: quiet, err: quiet });
  assert.ok(fs.existsSync(path.join(d, "done")), "the hook was cut off");
});
test("a Studio Pro that is in the job is let close by itself at an ordinary end, and ended with the rest when the run is cut short", win, async (t) => {
  // a stand-in, started from inside the job as the suite does from a normal terminal: asked to close it takes a second, then says it saved
  const d = temp(t), mod = new URL("./prove-version/hands-off.mjs", import.meta.url).href, app = `const fs = require("node:fs"), d = process.argv[1]; fs.writeFileSync(d + "/open", ""); setInterval(() => { if (fs.existsSync(d + "/close")) setTimeout(() => { fs.writeFileSync(d + "/saved", ""); process.exit(0); }, 1000); }, 100);`;
  const go = async (early) => { const at = path.join(d, String(early)), job = id(); fs.mkdirSync(at); let out = "";
    const r = await inJob(job, ["--input-type=module", "-e", `import fs from "node:fs"; import { spawn } from "node:child_process"; const { closeDown, stopJob } = await import(${JSON.stringify(mod)}), d = process.argv[1], wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
      const c = spawn(process.execPath, ["-e", process.argv[2], d], { stdio: "ignore", detached: true, windowsHide: true }); let gone = false; c.on("exit", () => { gone = true; }); while (!fs.existsSync(d + "/open")) await wait(0.1);
      await closeDown({ early: ${early}, close: async () => { if (gone) return; fs.writeFileSync(d + "/close", ""); while (!gone) await wait(0.1); }, stop: () => stopJob(${JSON.stringify(job)}, { keep: process.pid }) }); console.log("closed", gone); process.exit(0);`, at, app], 60000, { died: path.join(at, "died"), out: { write: (x) => { out += x; } }, err: quiet });
    assert.equal(r.code, 0); assert.match(out, /closed true/); return fs.existsSync(path.join(at, "saved")); };
  assert.equal(await go(false), true); assert.equal(await go(true), false);
});
test("an app that doesn't close is tried once more after what the run left is ended, and then it is an error", async () => {
  const seen = [], run = (fails) => closeDown({ early: false, close: () => { seen.push("close"); if (fails-- > 0) throw new Error("a box is up"); }, stop: () => seen.push("stop"), log: (x) => seen.push(x.slice(0, 20)) });
  await run(1); assert.deepEqual(seen, ["close", "the app didn't close", "stop", "close"]); await assert.rejects(run(2), /a box is up/);
});
test("a command that ended well but left something that can't be ended doesn't exit 0", win, (t) => {
  const d = temp(t), text = fs.readFileSync(path.join(import.meta.dirname, "prove-version/own-processes.ps1"), "utf8"), was = "[RunJob]::End($job); for"; assert.equal(text.split(was).length, 2); fs.writeFileSync(path.join(d, "x.ps1"), text.replace(was, () => `throw "these wouldn't stop: 1"; for`));
  const go = (file, code) => spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", file, "-Run", jobOf(id()), "-Owner", String(process.pid), "-Command64", Buffer.from(`cmd /c exit ${code}`).toString("base64"), "-Died", path.join(d, "died")], { encoding: "utf8", windowsHide: true });
  const r = go(path.join(d, "x.ps1"), 0); assert.equal(r.status, 96); assert.match(r.stderr, /wouldn't stop/); assert.equal(go(path.join(d, "x.ps1"), 5).status, 5); assert.equal(go(path.join(import.meta.dirname, "prove-version/own-processes.ps1"), 0).status, 0);
});
test("no job of that name, as after a restart, is nothing left; a used-again number is left alone", win, () => {
  assert.equal(stopJob("PROOF-never"), false); const me = processes().find((p) => p.pid === process.pid); assert.match(stopThese([{ ...me, at: me.at - 5000 }])[0], /another process$/);
});
test("the lock file's Studio Pro: not a program, or a Studio Pro, that only has its number since", (t) => {
  const f = path.join(temp(t), "a.lock"), was = () => { const at = Date.now(); return { name: "studiopro.exe", at: at - 60000 }; }; fs.writeFileSync(f, JSON.stringify({ ProcessId: process.pid }));
  assert.equal(heldBy(f, () => ({ name: "node.exe", at: 1 })), null); assert.equal(heldBy(f, () => ({ name: "studiopro.exe", at: Date.now() + 60000 })), null); assert.equal(heldBy(f, () => null), null); assert.equal(heldBy(f, was), process.pid);
  assert.equal(heldBy(`${f}x`, was), null);
});

test("what the test app's Studio Pro started is noted while it is open; a Studio Pro from before the run, or another's, isn't looked under", () => {
  const p = (pid, parent, name, at = pid * 100) => ({ pid, parent, name, cmd: "", at });
  const list = [p(1, 0, "node.exe"), p(5, 0, "studiopro.exe"), p(6, 5, "java.exe"), p(7, 6, "conhost.exe"), p(8, 5, "older.exe", 10), p(11, 0, "studiopro.exe"), p(12, 11, "java.exe")];
  assert.deepEqual(studioProsOwn(list, 5, 100).map((x) => x.pid), [6, 7]); assert.deepEqual(studioProsOwn(list, 5, 501), []); assert.deepEqual(studioProsOwn(list, 6, 100), []); assert.deepEqual(studioProsOwn(list, null, 100), []);
});
test("what Studio Pro left behind once it closed is stopped by its number and start, and nothing else", win, async (t) => {
  const d = temp(t), go = () => { const c = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", windowsHide: true }); t.after(() => c.kill()); return c; }, a = go(), b = go(), c = go(), own = { since: 0, file: path.join(d, "own.json"), mpr: path.join(d, "x.mpr") };
  fs.writeFileSync(`${own.mpr}.lock`, JSON.stringify({ ProcessId: 7 })); noteStudioPros(own, [{ pid: 7, parent: 0, name: "studiopro.exe", at: 1 }, { ...processes().find((p) => p.pid === a.pid), parent: 7 }, { pid: b.pid, parent: 7, name: "node.exe", at: 5 }]);
  await stopStudioPros(own, () => {}, { moment: 0 }); const left = processes().map((p) => p.pid); assert.ok(!left.includes(a.pid)); assert.ok(left.includes(b.pid) && left.includes(c.pid));
});

test("the workspace is one the suite can read, isn't trusted in Claude Code, and the ticket says it is a test", (t) => {
  const ws = temp(t), dir = temp(t), id = ticketId("11.12.6", new Date("2026-12-24T03:04:05Z")); assert.equal(id, "PROOF-11126-1224030405"); fs.writeFileSync(path.join(dir, "Throwaway.mpr"), "");
  makeWorkspace(ws, { app: "throwaway-11.12.6", dir, mpr: path.join(dir, "Throwaway.mpr"), port: 7824, version: "11.12.6", entry: { modelPort: 8824 } }, id, { port: 8224, pw: "x" });
  const s = readSettings(ws); assert.deepEqual(s.problems, []); assert.equal(s.trustWorkspace, false); assert.equal(s.autonomous.loadPlugin, true);
  assert.match(fs.readFileSync(path.join(ws, "work/tickets", `${id}.md`), "utf8"), /A test ticket/); assert.ok(!ticketText(id, "11.12.6").includes('"'));
});

test("Approve is pressed on the suite's own page, and the approval names the command, not a person", { skip: process.platform !== "win32" }, async (t) => {
  const ws = temp(t), home = temp(t), dir = path.join(home, "Mendix", "throwaway-11.12.6"), id = "PROOF-1", port = 20000 + Math.floor(Math.random() * 20000); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "Throwaway.mpr"), "");
  makeWorkspace(ws, { app: "throwaway-11.12.6", dir, mpr: path.join(dir, "Throwaway.mpr"), port: 7824, version: "11.12.6", entry: { modelPort: port - 100 } }, id, { port: 8224, pw: "x" });
  const env = { ...cleanEnv(), LOCALAPPDATA: temp(t), MENDIX_WORKSPACE: ws }, plan = path.join(ws, "work/plans", `${id}.md`), at = path.join(ws, "work/autonomous/plan.json");
  for (const f of [plan, at]) fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(plan, `# ${id} — Triple a number\n\n**Status:** plan\n\nAdd it.\n`); fs.writeFileSync(at, JSON.stringify({ ticket: id, title: "Triple" }));
  execFileSync(process.execPath, [path.join(AUTO, "page.mjs"), "plan", at], { cwd: ws, env, stdio: "pipe" });
  const c = spawn(process.execPath, [path.join(AUTO, "serve.mjs"), id], { cwd: ws, env, stdio: ["ignore", "pipe", "inherit"] }); 
  // ended here, not in an after(): its folder is the one the first after() removes
  try { await new Promise((r) => c.stdout.once("data", r)); assert.match(await pressApprove(ws, id, port, { home }), /^Approved at .* Who pressed Approve isn’t known\.$/); } finally { c.kill(); await new Promise((r) => (c.exitCode ?? c.signalCode) === null ? c.once("exit", r) : r()); }
  const gate = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", `const m = await import(process.argv[1]); console.log(JSON.stringify(m.checkGate("${id}", "developer")))`, new URL(`file:///${path.join(AUTO, "approvals.mjs").replaceAll("\\", "/")}`).href], { cwd: ws, env, encoding: "utf8" })); assert.equal(gate.ok, true, gate.reason);
  assert.ok(fs.readFileSync(plan, "utf8").includes(PRESSED_BY));
});

test("a session that loaded the suite from anywhere else doesn't count", () => {
  const x = (...paths) => ({ started: true, plugins: paths.map((p) => ({ name: "mendix-agentic", path: p })) });
  assert.deepEqual(suiteProblems(x(SUITE)), []); assert.match(suiteProblems(x("C:/Users/x/.claude/plugins/cache/mendix-agentic"))[0], /from C:/); assert.match(suiteProblems(x())[0], /didn't load/); assert.match(suiteProblems({ started: false })[0], /never started/);
});

test("the new test counts as shown red only from the suite's test script's own run, not from a file or what a session wrote", (t) => {
  const d = temp(t), line = `SHOWN RED ${TEST} -- One or more assertions failed`, out = `COMPLETED in 3s\n${line}`, red = 'S="C:/x/scripts"\nnode "$S/save-app.mjs" && node "$S/run-unit-tests.mjs" --mcp-port 7824 --expect-red UT_SUB_Number_Triple_Triples';
  const put = (command, content, id = "a") => fs.writeFileSync(path.join(d, "a.jsonl"), [{ type: "assistant", message: { content: [{ type: "text", text: out }, { type: "tool_use", id: "a", name: "Bash", input: { command } }] } }, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content }] } }].map((x) => JSON.stringify(x)).join("\n"));
  put(red, [{ type: "text", text: out }]); assert.equal(shownRed(d), line); put(red, out); assert.equal(shownRed(d), line);
  put(red, line); assert.equal(shownRed(d), null); put(red, "COMPLETED in 3s\nSHOWN RED UT_Other -- x"); assert.equal(shownRed(d), null); put(red, out, "b"); assert.equal(shownRed(d), null);
  for (const c of ["cat old.log", 'cat "C:/x/run-unit-tests.mjs"', `echo node run-unit-tests.mjs --expect-red ${TEST}`, `echo time node run-unit-tests.mjs --expect-red ${TEST}`, "time cat old.log", "time node C:/x/run-unit-tests.mjs --mcp-port 1", "node C:/x/run-unit-tests.mjs --mcp-port 1", "node C:/x/run-unit-tests.mjs --expect-red UT_Other"]) { assert.equal(ranRed(c), false, c); put(c, out); assert.equal(shownRed(d), null, c); }
  assert.ok(ranRed(`P=C:/x; node $P/run-unit-tests.mjs --expect-red ${TEST}`)); assert.ok(ranRed(`P="C:/x"; time pwsh -File a.ps1 && time node "$P/run-unit-tests.mjs" --timeout 100 --expect-red ${TEST}; echo "exit $?"`)); // both timed runs of 2026-12-25
  const N = `node C:/x/run-unit-tests.mjs --timeout 100 --expect-red ${TEST}`; // other ordinary ways of running it, and lines that only name it
  for (const c of [`timeout 300 ${N}`, `time timeout 100 ${N}`, N.replace(" --expect", " \\\n  --expect"), `{ time ${N}; }`, `out=$(${N})`, `env X=1 ${N}`, `X=1 ${N}`, `X="a b" ${N}`, `if ${N}; then echo y; fi`, `! ${N}`, N.replace("node", "node --no-warnings"), N.replace("node", '& "C:/Program Files/nodejs/node.exe"'), `# it's red\n${N}`]) assert.ok(ranRed(c), c);
  for (const c of [`echo 'x && time ${N}'`, `echo "a; ${N}"`, `# rerun; time ${N}\ncat old.log`, `grep x; echo ${N}`]) { assert.equal(ranRed(c), false, c); put(c, out); assert.equal(shownRed(d), null, c); }
});
test("another Studio Pro that lost its port is found in what a session's command gave back, not in what it read or wrote", (t) => {
  const d = temp(t), put = (type, content) => fs.writeFileSync(path.join(d, "a.jsonl"), JSON.stringify({ type, message: { content } }));
  put("user", [{ type: "tool_result", content: [{ type: "text", text: "opened\r\nMOVED: pid 7 lost 7782\nok" }] }]); assert.deepEqual(moved(d), ["MOVED: pid 7 lost 7782"]);
  put("user", [{ type: "tool_result", content: 'foreach ($m in $x) { "MOVED: $m" }' }]); assert.deepEqual(moved(d), []); put("assistant", [{ type: "text", text: "MOVED: x" }]); assert.deepEqual(moved(d), []);
});
test("the tests an app holds: flows named as tests, and the Java ones", (t) => {
  const d = temp(t), j = path.join(d, "javasource/unittesting/tests"); fs.mkdirSync(j, { recursive: true }); fs.writeFileSync(path.join(j, "A.java"), "import org.junit.Test;\nclass A {\n\t@Test\n\tpublic void a() {}\n  @Test public void b() {}\n@TestOnly\n}");
  const f = (name, $Type = "Microflows$Microflow") => [name, { name, $Type }]; assert.equal(testsIn(new Map([f("UT_A"), f("TEST_B"), f("SUB_C"), f("UT_Page", "Pages$Page")]), d), 4);
});
test("documents are compared by name, a module's nameless ones too", () => {
  const m = { $ID: "m", $Type: "Projects$Module", $QualifiedName: "M", name: "M" }, dm = (v) => ({ $ID: "d", $Type: "DomainModels$DomainModel", $ContainerID: "m", v }), f = { $ID: "f", $Type: "Microflows$Microflow", $QualifiedName: "M.F" };
  assert.deepEqual(compare(byName([m, dm(1)]), byName([m, dm(2), f])), { added: ["M.F"], gone: [], changed: ["M DomainModels$DomainModel"] });
});

test("a container that is the unit itself, isn't there, or goes round ends the walk; same names are told apart", () => {
  const u = (i, c, x = {}) => ({ $ID: i, $ContainerID: c, $Type: "T", ...x });
  assert.deepEqual([...byName([u("root", "root"), u("lost", "nowhere"), u("a", "b"), u("b", "a"), u(undefined, undefined), { $Type: "T" }]).keys()], ["the app T", ...[2, 3, 4, 5, 6].map((n) => `the app T (${n})`)]);
  assert.deepEqual([...byName([u("m", "m", { $Type: "Projects$Module", $QualifiedName: "M", name: "M" }), u("d", "m")]).keys()], ["M", "M T"]);
});
test("a loop that never comes back to its own clock is ended at the limit, from outside", win, async (t) => {
  const died = path.join(temp(t), "died"), t0 = Date.now(), r = await inJob(id(), ["-e", "for (;;);"], 1500, { died, out: quiet, err: quiet }); assert.equal(r.late, true); assert.ok(Date.now() - t0 < 60000);
});
test("Approve is refused for anything but this command's own test ticket in the version's own test app", async (t) => {
  const ws = temp(t), home = temp(t), app = path.join(home, "Mendix", "throwaway-11.12.6"), real = path.join(home, "Mendix", "Titan Time"); for (const d of [app, real]) fs.mkdirSync(d, { recursive: true });
  const put = (name, id, text, checkout) => { for (const d of [".claude", "work/tickets"]) fs.mkdirSync(path.join(ws, d), { recursive: true }); fs.writeFileSync(path.join(ws, ".claude/mendix-project.json"), JSON.stringify({ name, checkout, autonomous: { reviewPort: 1 } })); fs.writeFileSync(path.join(ws, "work/tickets", `${id}.md`), text); };
  const good = ["throwaway-11.12.6", "PROOF-1", ticketText("PROOF-1", "11.12.6")], tryIt = (id = "PROOF-1") => pressApprove(ws, id, 1, { home, browsers: [] });
  for (const [name, id, text, dir] of [["Titan Time", "PROOF-1", good[2], real], ["throwaway-11.12.6", "TT-1", ticketText("TT-1", "11.12.6"), app], ["throwaway-11.12.6", "PROOF-1", "# PROOF-1 — something else", app], [...good, real], [...good, undefined]]) { put(name, id, text, dir); await assert.rejects(tryIt(id), /REFUSED/); }
  put(...good, app); await assert.rejects(tryIt(), /no Edge or Chrome/);   // everything but the browser was in order
  fs.rmSync(app, { recursive: true }); fs.symlinkSync(real, app, "junction"); await assert.rejects(tryIt(), /REFUSED/);
});

// a bare remote and the app's checkout, with a ticket's branch as asked for; mx isn't here, so what needs it fails or isn't run
function world(t, make) {
  const d = temp(t), remote = path.join(d, "r.git"), dir = path.join(d, "app"), ws = path.join(d, "ws"), ticket = "PROOF-1"; fs.mkdirSync(ws);
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]); execFileSync("git", ["clone", "-q", remote, dir], { stdio: "pipe" }); git(dir, "checkout", "-q", "-B", "main"); git(dir, "commit", "-q", "--allow-empty", "-m", "start"); git(dir, "push", "-q", "origin", "main");
  const refs = (x = dir) => Object.fromEntries(git(x, "for-each-ref", "--format=%(refname) %(objectname)").split("\n").map((l) => l.split(" ")).filter(([r]) => !r.startsWith("refs/remotes/")));
  const at = { s: { remote, dir, mpr: path.join(dir, "Throwaway.mpr"), mx: "C:/no/mx.exe", refs }, ws, ticket, start: git(dir, "rev-parse", "HEAD"), before: refs(remote), was: new Map(), branch: "main", clone: path.join(d, "copy"), sessions: [], outcome: `done: ticket/${ticket} pushed`, stopped: null };
  make?.(dir, at); return at;
}
const ask = async (at) => { const r = (await runPart(judge(at), {})).checks; return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.result])); };
const work = (dir) => { git(dir, "checkout", "-q", "-b", "ticket/PROOF-1"); git(dir, "commit", "-q", "--allow-empty", "-m", "work"); };

test("a run that says it is done, with nothing on the remote, fails", async (t) => {
  const r = await ask(world(t)); assert.equal(r.branch, "fail"); assert.equal(r.documents, "not run"); assert.equal(r.clean, "not run"); assert.equal(r.tested, "fail"); assert.equal(r.approved, "fail"); assert.equal(r.suite, "fail");
});
test("a branch pushed with nothing on it fails, and so does one that was only committed here", async (t) => {
  assert.equal((await ask(world(t, (dir) => { git(dir, "checkout", "-q", "-b", "ticket/PROOF-1"); git(dir, "push", "-q", "origin", "ticket/PROOF-1"); }))).branch, "fail");
  assert.equal((await ask(world(t, work))).branch, "fail");
});
test("a pushed branch passes that check; main moved, or another branch pushed, fails the next", async (t) => {
  const good = await ask(world(t, (dir) => { work(dir); git(dir, "push", "-q", "origin", "ticket/PROOF-1"); })); assert.equal(good.branch, "pass"); assert.equal(good.base, "pass"); assert.equal(good.documents, "fail"); // no mx here
  assert.equal((await ask(world(t, (dir) => { work(dir); git(dir, "push", "-q", "origin", "ticket/PROOF-1", "HEAD:main"); }))).base, "fail");
  assert.equal((await ask(world(t, (dir) => { work(dir); git(dir, "push", "-q", "origin", "ticket/PROOF-1", "HEAD:refs/heads/other"); }))).base, "fail");
});
test("one JavaScript file too many in what was pushed fails the run, by name and count; the ticket's own files alone don't", async (t) => {
  const add = (dir, ...files) => { for (const f of files) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), "x"); } git(dir, "add", "-A"); git(dir, "commit", "-q", "-m", "work"); git(dir, "push", "-q", "origin", "HEAD:ticket/PROOF-1"); };
  const files = async (...f) => (await runPart(judge(world(t, (dir) => { git(dir, "checkout", "-q", "-b", "ticket/PROOF-1"); add(dir, "Throwaway.mpr", ...f); })), {})).checks.files;
  assert.equal((await files()).result, "pass");
  const one = await files("javascriptsource/nanoflowcommons/actions/GetStraightLineDistance.js"); assert.equal(one.result, "fail"); assert.match(one.said, /1 of its 2 files aren't the ticket's: javascriptsource\/nanoflowcommons\/actions\/GetStraightLineDistance\.js/);
  const many = await files(...[1, 2, 3, 4, 5, 6, 7].map((n) => `javasource/a${n}.java`)); assert.match(many.said, /7 of its 8 files.*a1\.java.*a5\.java and 2 more/); assert.doesNotMatch(many.said, /a6/);
  // a file named oddly is named all the same, and another document's own file isn't the ticket's
  assert.match((await files("java script/\u00e9 1.js")).said, /java script\/\u00e9 1\.js/);
  const id = "4a8475b3-14cb-4100-8963-58f2fd3a0be8", own = `mprcontents/4a/84/${id}.mxunit`; assert.deepEqual(extraFiles(["A.mpr", own, "mprcontents/aa/bb/aabb.mxunit", "B.mpr"], "A.mpr", [id]), ["mprcontents/aa/bb/aabb.mxunit", "B.mpr"]);
});
test("the app is started once before the ticket: what that rewrote is waited for and is a commit of its own, after the settings'", async (t) => {
  const { s: app, start } = world(t, () => {}), s = { dir: app.dir, git: (...a) => git(app.dir, ...a) }, put = (f, x) => fs.writeFileSync(path.join(app.dir, f), x), did = [];
  put("gen.js", "old"); git(app.dir, "add", "-A"); git(app.dir, "commit", "-q", "-m", "gen"); put("Throwaway.mpr", "settings");
  const late = { start: () => { did.push("start"); put("gen.js", "1"); setTimeout(() => { put("gen.js", "2"); put("new.js", "n"); }, 700); }, stop: () => did.push("stop"), close: () => did.push("close") };
  const r = await startOnce(s, late, { ready: "ready", regenerated: "rewrote", quiet: 1.5, every: 0.1 });
  assert.deepEqual([r.count, r.first, did], [2, ["gen.js", "new.js"], ["start", "stop", "close"]]); assert.equal(git(app.dir, "log", "--format=%s", `${start}..HEAD`), "rewrote\nready\ngen"); assert.equal(git(app.dir, "status", "--porcelain"), "");
  assert.equal(git(app.dir, "show", "--name-only", "--format=", "HEAD~1"), "Throwaway.mpr"); assert.equal(git(app.dir, "show", "HEAD:gen.js"), "2"); assert.ok(git(app.dir, "rev-parse", "HEAD").startsWith(r.commit));
  const none = await startOnce(s, { start() {}, stop() {}, close() {} }, { ready: "a", regenerated: "b", quiet: 0.2, every: 0.1 }); assert.deepEqual(none, { count: 0, first: [], commit: null });
  // left out of date: the settings are committed, and what isn't an action file apart; the action files are as they were
  const A = "javasource/tools/actions/Check.java", B = "javascriptsource/tools/actions/Made.js"; fs.mkdirSync(path.dirname(path.join(app.dir, A)), { recursive: true }); fs.mkdirSync(path.dirname(path.join(app.dir, B)), { recursive: true });
  put(A, "old"); git(app.dir, "add", "-A"); git(app.dir, "commit", "-q", "-m", "actions"); put("Throwaway.mpr", "settings 2");
  const left = await startOnce(s, { ...late, start: () => { put("gen.js", "3"); put(A, "new"); put(B, "n"); } }, { ready: "ready 2", regenerated: "rewrote 2", leave: true, quiet: 0.2, every: 0.1 });
  assert.deepEqual([left.count, left.files, left.apart, left.left], [2, [B, A], ["gen.js"], true]); assert.equal(git(app.dir, "log", "-2", "--format=%s"), "rewrote 2\nready 2"); assert.equal(git(app.dir, "status", "--porcelain"), ""); assert.equal(fs.readFileSync(path.join(app.dir, A), "utf8"), "old"); assert.ok(!fs.existsSync(path.join(app.dir, B)));
  assert.match(report({ version: "v", started: "t", result: "pass", outOfDate: true, regenerated: left }), /\(--out-of-date\)[\s\S]*rewrote 2 of its files \(.*Check\.java\), put back as they were/);
  // every one of them has to have its copy; another file, or a second version of one, doesn't count for it
  const aside = path.join(app.dir, ".claude/state/autonomous/tickets/T-1-set-aside"), copy = (f) => { fs.mkdirSync(path.dirname(path.join(aside, f)), { recursive: true }); fs.writeFileSync(path.join(aside, f), "x"); }, is = (w = left) => asideCheck(app.dir, "T-1", w);
  assert.equal(is().result, "fail"); copy("javasource/x/actions/Unrelated.java"); copy(A); copy(`${A}.2`); assert.equal(is().result, "fail"); assert.match(is().said, /^1 of the 2 .*not javascriptsource\/tools\/actions\/Made\.js$/);
  copy(`${B}.2`); assert.equal(is().result, "pass"); assert.equal(is({ files: [] }).result, "fail"); assert.equal(is(null).result, "fail");
  await assert.rejects(startOnce(s, { ...late, start: () => { throw new Error("the app didn't start"); } }, {}), /didn't start/);
  let n = 0; await assert.rejects(settled(() => ++n, { quiet: 1, seconds: 0.5, every: 0.1 }), /still writing files/);
  const run = { version: "v", started: "t", result: "pass", regenerated: { count: 7, first: ["a", "b", "c", "d", "e"], commit: "abc" } }; assert.match(report(run), /rewrote 7 of its files \(a, b, c, d, e and 2 more\), committed apart as abc/); assert.match(report({ ...run, regenerated: { count: 0, first: [], commit: null } }), /rewrote 0 of its files\./);
});
test("a resumed session's cost is counted once", (t) => {
  const d = temp(t), log = (n, id, cost) => fs.writeFileSync(path.join(d, `P-${n}.jsonl`), [{ type: "system", subtype: "init", session_id: id }, ...(cost == null ? [] : [{ type: "result", subtype: "success", total_cost_usd: cost, duration_ms: 1000 }])].map((x) => JSON.stringify(x)).join("\n"));
  log(1, "a", 1); log(2, "a", 3.5); log(3, "b", 0.25); const x = sessionsOf(d); assert.deepEqual(x.map((y) => y.costUsd), [1, 2.5, 0.25]); assert.equal(costOf(x), "$3.75"); assert.match(report({ version: "v", sessions: x }), /\| All \| \| \| \| \$3\.75 \|/);
  log(4, "a"); assert.equal(costOf(sessionsOf(d)), "at least $3.75"); assert.equal(costOf([{ costUsd: null }]), "not known"); assert.equal(costOf([]), null);
});
test("earlier tries of the version are listed, not written over, whichever folder their results went to", (t) => {
  const d = temp(t), r = (ticket, started, o) => ({ version: "v", ticket, started, commit: "c", result: "fail", stopped: "why", sessions: [], ...o });
  for (const x of [r("P-1", "2026-01-01"), r("P-2", "2026-01-02", { result: "pass", stopped: null, kept: true }), r("P-4", "2026-01-04")]) { fs.mkdirSync(path.join(d, x.ticket)); save(x, path.join(d, x.ticket, "result")); }
  fs.mkdirSync(path.join(d, "P-0"));   // one that was ended before it wrote anything
  const prev = r("P-3", "2026-01-03", { result: "pass", stopped: null, unclean: "it held 50 more", earlier: [{ ...r("P-1", "2026-01-01"), reason: "corrected since" }] }), all = earlierTries(prev, d, "P-4");
  assert.deepEqual(all.map((x) => [x.ticket, x.result, x.reason]), [["P-1", "fail", "corrected since"], ["P-2", "pass", ""], ["P-3", "pass", "it held 50 more"]]); assert.deepEqual(earlierTries(null, path.join(d, "none"), "P-1"), []);
  const md = report({ ...prev, earlier: all }); assert.match(md, /^\*\*Not a clean pass\.\*\* it held 50 more/m); assert.match(md, /\| 2026-01-01 \| P-1 \| c \| fail \| corrected since \|/); assert.match(md, /\| P-2 \* \| c \|/);
});
test("a run that was stopped fails even with its branch on the remote", async (t) => {
  const at = world(t, (dir) => { work(dir); git(dir, "push", "-q", "origin", "ticket/PROOF-1"); }); at.stopped = "the time limit"; assert.equal((await ask(at)).itself, "fail");
});
test("unit tests: none, a failure, a run broken on purpose, or only the old test, all fail", async (t) => {
  const at = world(t); at.tests = 10; at.redRun = { at: "y" }; const put = (v) => { fs.mkdirSync(path.join(at.ws, ".claude/state"), { recursive: true }); fs.writeFileSync(path.join(at.ws, ".claude/state/unit-tests-last.json"), JSON.stringify({ at: "x", ran: true, exit: 3, expectRed: false, tests: 11, failures: 0, ...v })); };
  put({}); assert.equal((await ask(at)).tested, "fail", "the new test was never shown to run");
  at.red = `SHOWN RED ${TEST} -- failed`; assert.equal((await ask(at)).tested, "pass");
  for (const v of [{ failures: 1, exit: 1 }, { ran: false, exit: 2 }, { expectRed: true }, { tests: 10 }, { tests: 2 }]) { put(v); assert.equal((await ask(at)).tested, "fail", JSON.stringify(v)); }
  put({}); at.redRun = undefined; assert.equal((await ask(at)).tested, "fail", "no record of a red run"); at.redRun = {}; at.tests = undefined; assert.equal((await ask(at)).tested, "fail", "not known how many there were");
});
test("the page says fail and what stopped it, and that no person approved", async (t) => {
  const run = { version: "11.12.6", app: "a", ticket: "T", commit: "c", started: "t", limit: 75, table: null, result: "fail", stopped: "it never finished", checks: (await runPart(judge(world(t)), {})).checks }, md = report(run);
  assert.match(md, /\*\*Fail\.\*\* What stopped it: it never finished/); assert.match(md, /No plan was approved in this run/); assert.match(md, /What was found is read from/); assert.match(report({ ...run, checks: undefined }), /Nothing was checked/); assert.doesNotMatch(report({ ...run, checks: undefined }), /What was found/); assert.doesNotMatch(md, /Approve was pressed/); assert.match(report({ ...run, approved: "10:00" }), /pressed by this command at 10:00.*not by a person/); assert.match(md, /doesn't say yet whether hands-off works here/); assert.match(md, /not yet/); assert.ok(count({ parts: { x: { checks: run.checks } } }).fail > 0); assert.ok(FLOW && TEST);
});

test("PASS is only said of this run's own result, written last: an older file, a command that broke off, or an app not put back is a fail", () => {
  const ok = { ticket: "P-2", code: 0, again: false }, r = () => ({ ticket: "P-2", result: "fail", judged: "pass", stopped: "it was judged a pass, but", minutes: 12, restored: "x" }), end = (run, o) => { const d = settle(run, o); return { ...run, ...d }; }, say = (run) => verdict(run, { ticket: "P-2", file: "f" });
  const good = end(r(), ok); assert.equal(good.result, "pass"); assert.equal(good.stopped, null); assert.ok(!("judged" in JSON.parse(JSON.stringify(good)))); assert.match(say(good).text, /^PASS\n12 minutes/);
  // the file and what is said are the same answer, in each
  for (const [run, o, why] of [[r(), { ...ok, code: 1 }, /ended with exit 1/], [r(), { ...ok, code: 96 }, /couldn't be ended/], [r(), { ...ok, again: true }, /at the first try/], [{ ...r(), judged: undefined, stopped: "why" }, ok, /why/]]) { const x = end(run, o); assert.equal(x.result, "fail"); assert.match(x.stopped, why); assert.equal(say(x).pass, false); assert.match(say(x).text, /^FAIL, stopped by: /); }
  // asked for with the files out of date: no pass without the check of it
  assert.match(settle({ ...r(), outOfDate: true, checks: {} }, ok).stopped, /--out-of-date/); assert.equal(settle({ ...r(), outOfDate: true, checks: { aside: { result: "fail" } } }, ok).result, undefined); assert.equal(settle({ ...r(), outOfDate: true, checks: { aside: { result: "pass" } } }, ok).result, "pass");
  assert.equal(settle({ ...r(), ticket: "P-1" }, ok), null); assert.equal(settle(null, ok), null); assert.equal(say(null).pass, false); assert.match(say({ ...good, ticket: "P-1" }).text, /^FAIL.*isn't this run's \(P-2\)/); assert.equal(say(r()).pass, false);
});
test("the first cause of a fail stays when putting the app back fails too, or works at a later try", () => {
  const started = "2026-12-24T10:00:00Z", run = { started, finished: "x", stopped: "the time limit", restored: "NOT PUT BACK: locked" }; assert.equal(brokeOff(run, { stage: "putting the app back" }, "the command broke off (exit 1)"), null);
  assert.match(putNote(run).restored, /^yes, as it was found, at a later try; the first said NOT PUT BACK: locked/); assert.deepEqual(putNote(run, "still locked"), { restored: "NOT PUT BACK: still locked" }); assert.deepEqual(putNote({}), { restored: "yes, as it was found" });
  assert.match(verdict({ ...run, ticket: "P" }, { ticket: "P", file: "f" }).text, /^FAIL, stopped by: the time limit\nNOT PUT BACK: locked/);
});
test("a killed run names the stage it was in, and its minutes end when it did, not at --restore", () => {
  const at = Date.parse("2026-12-24T10:00:00Z"), run = { started: new Date(at).toISOString() }, note = { stage: "the hands-off run", at: at + 5 * 60000 };
  assert.deepEqual(brokeOff(run, note, "the command was killed"), { broke: true, stopped: "the command was killed, in this stage: the hands-off run", minutes: 5 });
  assert.equal(brokeOff(run, { ...note, died: at + 6 * 60000 }, "x").minutes, 6); assert.equal(brokeOff(run, note, "x", at + 9 * 60000).minutes, 9); assert.equal(brokeOff({ ...run, broke: true }, note, "x"), null);
});
test("prove-version leaves a hands-off run that was left alone, and says what puts it back", async (t) => {
  const s = { ws: temp(t), version: "11.12.6", close: () => assert.fail("touched") }; assert.equal(await putBackLeft(s), false);
  fs.writeFileSync(handsOffFile(s), "{}"); await assert.rejects(putBackLeft(s), /REFUSED: a hands-off run on 11\.12\.6 .*prove-hands-off\.mjs 11\.12\.6 --restore/);
});
test("what had ended the run is said first when the command broke off after it", () => {
  const run = { started: new Date(0).toISOString(), cause: "the time limit was reached" }, b = brokeOff(run, { stage: "judging the result", at: 60000 }, "the command broke off (exit 1)"); assert.equal(b.stopped, "the time limit was reached. Then the command broke off (exit 1), in this stage: judging the result");
});
test("a turn is held by the process that took it, not by one that has its number since", win, (t) => {
  const s = { ws: temp(t), version: "9.9.9" }, f = path.join(s.ws, "running"), no = (m) => { throw new Error(m); }, had = process.listenerCount("exit"); fs.writeFileSync(f, String(process.pid)); assert.throws(() => takeTurn(s, no), /still going/);
  fs.utimesSync(f, 1, 1); takeTurn(s, no); assert.equal(fs.readFileSync(f, "utf8"), String(process.pid)); for (const l of process.listeners("exit").slice(had)) process.removeListener("exit", l);
});
