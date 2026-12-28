// SPB-256, round one: the everyday jobs that drive Studio Pro's own windows (mouse and keyboard), kept together at the end.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { AUTHOR, AUTO, SUITE, TOOLS, wait } from "../session.mjs";
import { NotPossible, NotRun } from "../core.mjs";
import { fact } from "../../../../plugins/mendix-agentic/lib/studio-pro-versions.mjs";

const id = () => crypto.randomUUID(), UT = "UT_SUB_Number_Double_Doubles";
const need = (v, what) => { if (v === undefined) throw new NotRun(`needs ${what}, which didn't work`); return v; };
const tail = (t, n = 3) => t.split("\n").filter(Boolean).slice(-n).join(" | ");

// The app on its own ports, so one already running on this machine is never the one that answers, with the unit tests' remote
// control on under a password made for this run (prove-hands-off.mjs sets its app up with this too).
export async function runSettings(s) {
  const port = s.port + 400, one = async () => { const u = (await s.model.list("Settings$ProjectSettings"))[0], st = await s.model.get(u.$ID); return [st, st.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings").configurations.find((c) => c.name === "Default")]; };
  const [st, conf] = await one(), pw = crypto.randomBytes(9).toString("hex"), set = (propertyName, value) => ({ type: "setProperty", unitId: st.$ID, targetId: conf.$ID, propertyName, value });
  await s.model.ops(st.$ID, [set("runtimePortNumber", port), set("adminPortNumber", port + 100), set("applicationRootUrl", `http://localhost:${port}/`)]);
  const consts = (await s.model.list("Constants$Constant")).map((u) => u.$QualifiedName);
  for (const [n, value] of [["UnitTesting.RemoteApiEnabled", "true"], ["UnitTesting.RemoteApiPassword", pw]]) {
    if (!consts.includes(n)) throw new Error(`the app has no constant ${n}: ${consts.join(", ")}`);
    const [, c] = await one(), had = c.constantValues.find((x) => x.constant === n);
    const el = { $ID: id(), $Type: "Settings$ConstantValue", constant: n, sharedOrPrivateValue: { $ID: id(), $Type: "Settings$SharedValue", value } };
    if (had) await s.model.ops(st.$ID, [{ type: "setProperty", unitId: st.$ID, targetId: had.sharedOrPrivateValue.$ID, propertyName: "value", value }]);
    else await s.model.ops(st.$ID, [{ type: "createElement", element: el }, { type: "insertElement", unitId: st.$ID, targetId: c.$ID, propertyName: "constantValues", index: 0, elementId: el.$ID }]);
  }
  return { port, pw };
}

export const running = {
  id: "running", title: "Running the app and its tests", screen: true,
  checks: { start: "Starts the app, and it answers", tests: "Runs the unit tests, and they pass", red: "With the tested flow broken, the same test fails", stop: "Stops the app", compile: "Compiles the app's Java over the connection" },
  async run({ s, w }, check) {
    const { port, pw } = await runSettings(s);
    const url = `http://localhost:${port}`, up = async () => { try { return (await fetch(`${url}/login.html`, { signal: AbortSignal.timeout(5000) })).status; } catch (e) { return e.cause?.code ?? e.message; } };
    const handler = s.names.includes("execute_handler");
    const start = (again) => handler ? s.node(path.join(AUTHOR, "app-run.mjs"), ["--mcp-port", String(s.port), "--wait", "unittests", ...(again ? ["--restart"] : [])], { timeout: 700 }) : s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "start", "-Port", String(port), "-TimeoutSec", "400"]);
    const stop = async () => {
      if (!handler) return s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(port)]);
      const r = await s.raw("execute_handler", { name: "mendix_app", payload: { action: "stop" } }); return { status: r.error ? 1 : 0, out: r.text };
    };
    const tests = (...extra) => { s.env.MX_UNITTEST_PASSWORD = pw; try { return s.node(path.join(AUTHOR, "run-unit-tests.mjs"), ["--url", url, "--no-proof", ...extra], { timeout: 400 }); } finally { delete s.env.MX_UNITTEST_PASSWORD; } };
    assert.equal(await up(), "ECONNREFUSED", `something already answers on ${url}`);
    const on = await check("start", async () => { const r = start(false); assert.equal(r.status, 0, r.out); assert.equal(await up(), 200, r.out); return { said: `${handler ? "through the connection" : "through the Run menu"}: ${tail(r.out)}` }; });
    try {
      // the module's own count only: which test ran is what the broken run settles
      const ran = await check("tests", async () => { need(on, "the running app"); const r = tests(); assert.equal(r.status, 3, r.out); const n = r.out.match(/tests=(\d+) failures=(\d+)/); assert.ok(n && +n[1] > 0 && n[2] === "0", r.out); return { said: n[0] }; });
      await check("red", async () => {
        need(ran, "the passing run");
        const u = await w.unit("Microflows$Microflow", "MyFirstModule.SUB_Number_Double"), end = u.objectCollection.objects.find((o) => o.$Type === "Microflows$EndEvent");
        await s.model.ops(u.$ID, [{ type: "setProperty", unitId: u.$ID, targetId: end.$ID, propertyName: "returnValue", value: "$Number * 3" }]);
        if (!handler) { const x = await stop(); assert.equal(x.status, 0, x.out); }
        // the flow can be open in a tab, and Studio Pro then asks to save it first: the start answers that
        const again = start(true), saved = again.out.match(/SAVED:.*/)?.[0]; assert.equal(again.status, 0, `the app didn't start again: ${again.out}`);
        const r = tests("--expect-red", UT); assert.equal(r.status, 0, r.out); assert.match(r.out, /SHOWN RED/); return { said: r.out.match(/SHOWN RED.*/)[0] + (saved ? ` (${saved})` : "") };
      });
    } finally {
      if (!on) await stop();   // it may be half up; nothing is claimed about it
      await check("stop", async () => { need(on, "the running app"); const r = await stop(); assert.equal(r.status, 0, r.out); for (let i = 0; i < 60 && (await up()) !== "ECONNREFUSED"; i++) await wait(1); assert.equal(await up(), "ECONNREFUSED", `it still answers: ${r.out}`); return { said: tail(r.out) }; });
    }
    // last: before the app was ever built the generated files its Java needs aren't there, and while it runs it holds the
    // built files a compile clears away (both 11.17.0)
    await check("compile", async () => {
      if (!s.names.includes("compile_java")) throw new NotPossible(`no compile_java: ${s.names.join(", ")}`);
      need(on, "an app that has been built"); const go = async () => { try { return (await s.raw("compile_java", {})).text; } catch (e) { return e.message; } };
      let t = await go(); if (!/compil/i.test(t)) t = await go(); // the first can outlast the call
      assert.match(t, /Compilation succe/i, t); assert.doesNotMatch(t, /failed/i, t); return { said: t.slice(0, 300) };
    });
  },
};

// vc.mjs runs only on a pass from the guard hook, as in a session: ask the hook first, with the command as Claude would send it
// Where it says nothing was done and to run it again (a menu that didn't open, seen once on 11.17.0), it is run once more, as
// a session would, and the answer says so.
// direct: with the suite's own route over the connection allowed, whatever the table says (session.mjs vcSuite)
export function vc(s, step, message, opts) {
  const r = vcOnce(s, step, message, opts); if (r.status === 0 || !/Nothing was committed: .*run the commit again/.test(r.out)) return r;
  // Studio Pro asked about unsaved changes instead (SPB-294): saved first, as the refusal says to
  if (/UNSAVED:/.test(r.out)) s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state"), "-ForCommit"]);
  const again = vcOnce(s, step, message, opts); return { ...again, out: `${again.out}\n(the first try did nothing: ${r.out.match(/REFUSED: [^\n]*/)?.[0]})` };
}
export function vcOnce(s, step, message, opts) {
  const suite = s.vcSuite(opts), VC = path.join(suite, "skills/version-control/scripts/vc.mjs");
  const command = `cd "${s.ws}" && node "${VC}" ${step}${message ? ` -m "${message}"` : ""}`;
  const g = s.node(path.join(suite, "hooks/guard-vc.mjs"), [], { input: JSON.stringify({ hook_event_name: "PreToolUse", session_id: "prove-version", tool_name: "Bash", tool_input: { command }, cwd: s.ws }) });
  if (/"deny"/.test(g.out)) throw new Error(`the guard refused: ${g.out}`);
  const done = s.watch(), r = s.node(VC, [step, ...(message ? ["-m", message] : [])], { timeout: 700 }), n = done() + (r.out.match(/declined a Sign In box/g) ?? []).length;
  return { ...r, out: `${r.out}${n ? `\n(no sign-in is saved for this Windows user: ${n} Sign In box(es) declined)` : ""}` };
}
const note = (s, sha) => { try { return JSON.parse(s.git("notes", "--ref=mx_metadata", "show", sha)); } catch { return null; } };
export const file = (dir, name) => { fs.mkdirSync(path.join(dir, "resources"), { recursive: true }); fs.writeFileSync(path.join(dir, "resources", name), "hello\n"); };
export const onServer = (s) => execFileSync("git", ["-C", s.remote, "rev-parse", "main"], { encoding: "utf8" }).trim();
// a colleague's commit on the server: another clone of it, one text file, with the note Studio Pro puts on every commit
export function colleague(s, name, change) {
  const dir = path.join(s.ws, `other-${Date.now()}`), g = (...a) => execFileSync("git", ["-C", dir, "-c", "user.name=Colleague", "-c", "user.email=colleague@example.invalid", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  execFileSync("git", ["clone", "-q", "-c", "core.longpaths=true", s.remote, dir], { stdio: "pipe" });
  g("fetch", "-q", "origin", "refs/notes/mx_metadata:refs/notes/mx_metadata");
  change(dir); g("add", "-A"); g("commit", "-q", "-m", name);
  g("notes", "--ref=mx_metadata", "add", "-m", JSON.stringify({ BranchName: "", ModelerVersion: s.version, ModelChanges: [], RelatedStories: [], SolutionVersion: "", MPRFormatVersion: "Version2", HasModelerVersion: true }), "HEAD");
  g("push", "-q", "origin", "main", "refs/notes/mx_metadata"); const sha = g("rev-parse", "HEAD"); fs.rmSync(dir, { recursive: true, force: true }); return sha;
}

export const sharing = {
  id: "sharing", title: "Saving, and sharing work", screen: true,
  checks: {
    save: "Saves, and the change is on disk", commit: "Commits and sends to the server, with Studio Pro's note on the commit", pull: "Brings in a colleague's work", push: "Sends a commit made earlier",
    direct: "Whether Studio Pro commits and sends without its window is known",
    route: "Claude's own commit, then push, over the connection, as the suite tells it to",
  },
  async run({ s, w }, check) {
    const N = "MyFirstModule.SUB_Order_Target", T = "Microflows$Microflow";
    await check("save", async () => {
      const before = s.disk(); await w.documentation(T, N, "to be saved"); await wait(10); const already = s.disk().newest > before.newest;
      const r = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state")]);
      assert.ok(s.disk().newest > before.newest, `not on disk: ${r.out}`); assert.ok(r.status === 0 || (already && r.status === 2), r.out); assert.match(r.out, /^(saved|not confirmed)\b/m, "the save script didn't say what it did");
      return { said: already ? `on disk 10 s after the change, before the save was pressed; the save then said: ${r.out}` : r.out };
    });
    const done = await check("commit", async () => {
      const before = s.git("rev-parse", "HEAD"), r = vc(s, "commit", "Proof commit from the window"), now = s.git("rev-parse", "HEAD");
      assert.equal(r.status, 0, r.out); assert.notEqual(now, before, `no commit: ${r.out}`); assert.equal(s.git("log", "-1", "--format=%s"), "Proof commit from the window"); assert.equal(onServer(s), now, `not on the server: ${r.out}`);
      assert.match(s.git("show", "--name-only", "--format=", "HEAD"), /\.mxunit/, "the commit has no model change in it"); assert.equal(note(s, now)?.ModelerVersion?.replace(/^(\d+\.\d+\.\d+).*/, "$1"), s.version, "Studio Pro's note is missing or names another version");
      return { said: tail(r.out) };
    });
    await check("pull", async () => {
      need(done, "a first commit"); const sha = colleague(s, "A colleague's work", (d) => file(d, "colleague.txt"));
      const r = vc(s, "pull"); assert.equal(r.status, 0, r.out); assert.equal(s.git("rev-parse", "HEAD"), sha, r.out); assert.ok(fs.existsSync(path.join(s.dir, "resources", "colleague.txt"))); return { said: tail(r.out) };
    });
    await check("push", async () => {
      need(done, "a first commit"); file(s.dir, "mine.txt"); s.git("add", "resources/mine.txt"); s.git("commit", "-q", "-m", "Made earlier", "--", "resources/mine.txt");
      const r = vc(s, "push"); assert.equal(r.status, 0, r.out); assert.equal(onServer(s), s.git("rev-parse", "HEAD"), r.out); return { said: tail(r.out) };
    });
    // Both ways of answering are an answer; what counts is that it's what really happened to the commit. Yes only when the
    // suite's own commit went over the connection and arrived: the bare calls land on every version that has them, once
    // the Sign In boxes are declined, so they tell nothing about the route a project takes (SPB-257).
    await check("direct", async () => {
      const no = (said) => ({ said, facts: { directCommit: false } });
      if (!s.names.includes("execute_handler")) return no(`no execute_handler in the connection's tools: ${s.names.join(", ")}`);
      const has = (await s.raw("query_handlers", { operation: "getDetails", names: ["vc_commit", "vc_push"] })).text, lacks = ["vc_commit", "vc_push"].filter((x) => !new RegExp(`"name"\\s*:\\s*"${x}"`).test(has));
      if (lacks.length) { assert.match(has, /"handlers"/, `Studio Pro didn't say which jobs it has: ${has}`); return no(`Studio Pro has no ${lacks.join(" or ")}: ${has}`); }
      const text = `direct ${Date.now()}`, title = "Proof commit with no window"; await w.documentation(T, N, text); await wait(8); const before = s.git("rev-parse", "HEAD");
      const turned = fact(s.version, "directCommit") !== true, r = vc(s, "commit", title, { direct: true }), now = s.git("rev-parse", "HEAD"), made = now === before ? "no commit was made" : "a commit was made";
      // out of time, or behind a box, says nothing about whether it can
      const over = /committed and pushed through Studio Pro's connection/.test(r.out);
      if (!over && /didn't finish|timed out|timeout|answer Studio Pro's sign-in box first/i.test(r.out)) throw new NotRun(`no answer in time (${made}): ${r.out}`);
      assert.equal(r.status, 0, `${made}: ${r.out}`); assert.ok(over, `the suite didn't commit and push over the connection: ${r.out}`);
      assert.notEqual(now, before, `it said "${r.out}", but there is no commit`); assert.equal(s.git("log", "-1", "--format=%s"), title); assert.match(s.git("show", "--name-only", "--format=", "HEAD"), /\.mxunit/, "the commit has no model change in it");
      assert.equal(onServer(s), now, `the server doesn't have it: ${r.out}`); assert.ok(note(s, now), "Studio Pro's note is missing");
      return { said: `the suite's own commit${turned ? ", from a copy whose table lets this version take that route" : ""}: ${tail(r.out)}`, facts: { directCommit: true, directBy: "suite" } };
    });
    // What the suite's text has Claude do where the table says yes (SPB-153): vc_commit, then vc_push, each let through by the
    // guard first and told by the hook after it, from git, how it ended. The shipped suite, nothing switched on.
    await check("route", async () => {
      if (fact(s.version, "directCommit") !== true) throw new NotPossible(`the table doesn't let Claude commit over the connection on ${s.version}, so the suite's guard refuses it there`);
      const hook = (name, event) => s.node(path.join(SUITE, "hooks", `${name}.mjs`), [], { input: JSON.stringify({ session_id: "prove-version", cwd: s.ws, ...event }) });
      const step = async (name, payload, ended) => {
        const e = { tool_name: "mcp__mendix__execute_handler", tool_input: { name, payload }, tool_use_id: `${name}-${Date.now()}` }, pre = hook("guard-handlers", { hook_event_name: "PreToolUse", ...e });
        assert.equal(pre.status, 0, pre.out); assert.doesNotMatch(pre.out, /"deny"/, `the guard refused ${name}: ${pre.out}`); assert.match(pre.out, /passed the suite's checks/, `the guard didn't say it checked ${name}: ${pre.out}`);
        const r = await s.raw("execute_handler", { name, payload }).catch((x) => ({ text: x.message, error: true }));
        const post = hook("after-vc", { hook_event_name: r.error ? "PostToolUseFailure" : "PostToolUse", ...e, ...(r.error ? { error: r.text } : { tool_response: [{ type: "text", text: r.text }] }) }), said = `${r.text}; ${post.out}`;
        if (/timed out|timeout/i.test(r.text)) throw new NotRun(`${name}: no answer in time: ${said}`);
        assert.ok(!r.error, `${name}: ${said}`); assert.equal(post.status, 0, post.out); assert.match(post.out, ended, `${name}: ${said}`); return r.text.trim();
      };
      // one watch over both: a box that comes just after the commit answered would have the guard refuse the push
      const title = "Proof commit by Claude's own call", done = s.watch(); let n = null;
      const signIns = () => ((n ??= done()) ? ` (no sign-in is saved for this Windows user: ${n} Sign In box(es) declined)` : "");
      try {
        await w.documentation(T, N, `route ${Date.now()}`); await wait(8); const before = s.git("rev-parse", "HEAD");
        const one = await step("vc_commit", { message: title }, /after-vc: committed /), now = s.git("rev-parse", "HEAD");
        assert.notEqual(now, before, `it said "${one}", but there is no commit`); assert.equal(s.git("log", "-1", "--format=%s"), title); assert.match(s.git("show", "--name-only", "--format=", "HEAD"), /\.mxunit/, "the commit has no model change in it");
        const two = await step("vc_push", {}, /after-vc: pushed: /); assert.equal(s.git("rev-parse", "HEAD"), now, "the push changed the commit"); assert.equal(onServer(s), now, `the server doesn't have it: ${two}`); assert.ok(note(s, now), "Studio Pro's note is missing");
        return { said: `the guard let both through; ${one}; ${two}; ${now.slice(0, 10)} is on the server with Studio Pro's note${signIns()}` };
      } catch (x) { x.message += signIns(); throw x; }
    });
  },
};

// SPB-300: Studio Pro's Commit window asks before it commits an app with errors; its commit over the connection doesn't (11.15.0 to 11.18.0). What
// that does on a version is written down from the bare call; the suite's own check in front of it is what has to refuse.
export const faulty = {
  id: "faulty", title: "Committing an app with an error in it", screen: true,
  checks: {
    held: "Claude's own commit held by Studio Pro's question about unsaved changes: the suite names it, closes it, and says how to go on",
    unsent: "A push the server turns down: the suite says the commit is here only, and leaves no box open",
    ignore: "A commit refused in the Commit window leaves none of the ignore lines Studio Pro adds",
    bare: "What Studio Pro's commit over the connection does with an error in the app is known",
    suite: "The suite's own commit over the connection stops at the error",
    claude: "Claude's own commit over the connection is stopped at the error",
    constant: "What it does with a private constant that has no value here is known",
  },
  async run({ s, w }, check) {
    const N = "MyFirstModule.SUB_Number_Double", u = await w.unit("Microflows$Microflow", N), end = u.objectCollection.objects.find((o) => o.$Type === "Microflows$EndEvent");
    const set = (value) => s.model.ops(u.$ID, [{ type: "setProperty", unitId: u.$ID, targetId: end.$ID, propertyName: "returnValue", value }]);
    // SPB-305, where the suite commits through the window: the file's own lines first cut to a few, so Studio Pro has some to add
    const ignored = () => check("ignore", async () => {
      if (fact(s.version, "directCommit") === true) throw new NotPossible(`the suite commits over the connection on ${s.version}, which opens no window`);
      const f = path.join(s.dir, ".gitignore"); fs.writeFileSync(f, fs.readFileSync(f, "utf8").split("\n").filter((l) => !/svn|modules\/|classpath|\.project$/.test(l)).join("\n")); s.git("add", ".gitignore"); s.git("commit", "-qm", "Fewer ignore lines"); s.git("push", "-q");
      const was = fs.readFileSync(f), at = fs.statSync(f).mtimeMs, before = s.git("rev-parse", "HEAD"); let most = was.length;
      const seen = path.join(s.ws, `ignore-${Date.now()}`), spy = spawn("powershell", ["-NoProfile", "-Command", `$m = 0; while (-not (Test-Path -LiteralPath '${seen}')) { try { $l = (Get-Item -LiteralPath '${f}').Length; if ($l -gt $m) { $m = $l; Set-Content -LiteralPath '${seen}.size' $m } } catch {}; Start-Sleep -Milliseconds 100 }`], { stdio: "ignore", windowsHide: true });
      try {
        await set("$NoSuchVariable * 2"); await wait(8); const r = vcOnce(s, "commit", "Proof commit over an error"); assert.notEqual(r.status, 0, r.out); assert.equal(s.git("rev-parse", "HEAD"), before, `it committed: ${r.out}`); assert.match(r.out, /ERRORS|contains errors/, r.out);
        try { most = Number(fs.readFileSync(`${seen}.size`, "utf8")); } catch { /* never seen larger */ }
        assert.ok(fs.readFileSync(f).equals(was), `left behind in .gitignore: ${fs.readFileSync(f, "utf8").slice(was.length)}`);
        return { said: `${tail(r.out, 1)}; .gitignore is as it was (${was.length} bytes; the largest it was meanwhile: ${most}, ${fs.statSync(f).mtimeMs !== at ? "written since" : "never written"})` };
      } finally { fs.writeFileSync(seen, ""); spy.unref(); await set(end.returnValue); }
    });
    if (!s.names.includes("execute_handler")) { await ignored(); for (const k of Object.keys(faulty.checks).filter((x) => x !== "ignore")) await check(k, async () => { throw new NotPossible(`no execute_handler in the connection's tools: ${s.names.join(", ")}`); }); return; }
    const list = async () => (await (w.script ? s.raw("lisp_run_script", { script: "(check-errors :severities (error))" }) : s.raw("ped_check_errors", { filters: { severities: ["error"] } }))).text;
    // Studio Pro's own list names it: right after opening that can take a while (tested-limits.md)
    const listed = async (like) => { const t0 = Date.now(); for (;;) { const t = await list(); if (like.test(t)) return t; if (Date.now() - t0 > 90000) return null; await wait(3); } };
    const bare = async (message, again = false) => {
      const before = s.git("rev-parse", "HEAD"), done = s.watch(), t0 = Date.now(), r = await s.raw("execute_handler", { name: "vc_commit", payload: { message } }).catch((x) => ({ text: x.message, error: true })), secs = ((Date.now() - t0) / 1000).toFixed(1);
      // one that ran out of time can be held by a question of Studio Pro's: named and answered No (commit-box.ps1). It can still land
      const late = /timed out|timeout/i.test(r.text), n = done(), box = late ? s.ps(path.join(TOOLS, "prove-version", "commit-box.ps1"), ["-Mpr", s.mpr], 180).out.replace(/\s+/g, " ") : "";
      for (let i = 0; i < 15 && late && s.git("rev-parse", "HEAD") === before; i++) await wait(2);
      const now = s.git("rev-parse", "HEAD");
      // held over unsaved changes says nothing about errors: a document open in a tab and changed from outside counts as unsaved
      // (SPB-301). Saved as the suite does before a commit, then asked once more
      if (now === before && !again && /unsaved changes/i.test(box)) {
        const sv = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-ForCommit"], 300); await s.settle(w);
        const two = await bare(message, true); return { made: two.made, said: `first held after ${secs} s over unsaved changes, answered Cancel, no commit; saved (exit ${sv.status}: ${sv.out.replace(/\s+/g, " ").slice(-200)}); then ${two.said}` };
      }
      return { made: now !== before, said: `${now === before ? "no commit was made" : `it committed ${now.slice(0, 10)}`}; Studio Pro said after ${secs} s: ${r.text.trim()}${box ? ` What held it: ${box}` : ""}${n ? ` (${n} Sign In box(es) declined)` : ""}` };
    };
    // SPB-305, before any error: a document open in a tab and changed from outside counts as unsaved, and vc_commit waits behind that
    await check("held", async () => {
      if (fact(s.version, "directCommit") !== true) throw new NotPossible(`the table doesn't let Claude commit over the connection on ${s.version}, so the suite's guard refuses it there`);
      const hook = (name, event) => s.node(path.join(SUITE, "hooks", `${name}.mjs`), [], { input: JSON.stringify({ session_id: "prove-version", cwd: s.ws, ...event }) });
      const go = async () => {
        const e = { tool_name: "mcp__mendix__execute_handler", tool_input: { name: "vc_commit", payload: { message: "Proof commit held by a question" } }, tool_use_id: `held-${Date.now()}` };
        const pre = hook("guard-handlers", { hook_event_name: "PreToolUse", ...e }); assert.match(pre.out, /passed the suite's checks/, pre.out);
        const before = s.git("rev-parse", "HEAD"), done = s.watch(), r = await s.raw("execute_handler", { name: "vc_commit", payload: e.tool_input.payload }).catch((x) => ({ text: x.message, error: true })), t0 = Date.now(); done();
        const post = hook("after-vc", { hook_event_name: r.error ? "PostToolUseFailure" : "PostToolUse", ...e, ...(r.error ? { error: r.text } : { tool_response: [{ type: "text", text: r.text }] }) }).out;
        return { late: /timed out|timeout/i.test(r.text), made: s.git("rev-parse", "HEAD") !== before, post, secs: Math.round((Date.now() - t0) / 1000) };
      };
      // the kind of change that was held on 11.15.0 and 11.16.1: a step's own value, the errors listed after it; not on every try
      let one; const values = [`${end.returnValue} + 0`, end.returnValue, `${end.returnValue} + 0`];
      for (const v of values) { await set(v); await wait(5); await list(); await s.settle(w); s.mxCheck(); one = await go(); if (one.late) break; }
      if (!one.late) { assert.ok(one.made, one.post); throw new NotPossible(`Studio Pro held none of ${values.length} tries, so there was nothing to name; the last: ${one.post}`); }
      const left = s.ps(path.join(TOOLS, "prove-version", "commit-box.ps1"), ["-Mpr", s.mpr], 180).out.replace(/\s+/g, " ").trim();
      if (one.made) { assert.match(one.post, /it landed/); throw new NotRun(`the commit ran late but wasn't held: ${one.post}`); }
      assert.match(one.post, /unsaved changes/, one.post); assert.match(one.post, /none is coming/, one.post); assert.match(left, /no window is open/, `left open: ${left}`);
      const sv = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-ForCommit"], 300); assert.equal(sv.status, 0, sv.out); const two = await go(); assert.ok(two.made, two.post);
      return { said: `${one.post} (${one.secs} s; no window left open). Saved as it says, then: ${two.post}` };
    });
    await ignored();
    await check("unsent", async () => {
      if (fact(s.version, "directCommit") !== true) throw new NotPossible(`the table doesn't let Claude push over the connection on ${s.version}, so the suite's guard refuses it there`);
      const hook = (name, event) => s.node(path.join(SUITE, "hooks", `${name}.mjs`), [], { input: JSON.stringify({ session_id: "prove-version", cwd: s.ws, ...event }) }), no = path.join(s.remote, "refs", "heads", "main.lock");
      s.git("commit", "-q", "--allow-empty", "-m", "Made earlier, to be turned down"); const head = s.git("rev-parse", "HEAD");
      const go = async () => {
        const e = { tool_name: "mcp__mendix__execute_handler", tool_input: { name: "vc_push", payload: {} }, tool_use_id: `unsent-${Date.now()}` }, pre = hook("guard-handlers", { hook_event_name: "PreToolUse", ...e }); assert.match(pre.out, /passed the suite's checks/, pre.out);
        const done = s.watch(), r = await s.raw("execute_handler", { name: "vc_push", payload: {} }).catch((x) => ({ text: x.message, error: true })); done();
        return `Studio Pro: ${r.text.trim()}; ${hook("after-vc", { hook_event_name: r.error ? "PostToolUseFailure" : "PostToolUse", ...e, ...(r.error ? { error: r.text } : { tool_response: [{ type: "text", text: r.text }] }) }).out}`;
      };
      // git's own lock on the server's branch. A server hook doesn't do on a remote that is a local folder: Studio Pro's `git push` is
      // refused by it, then its built-in git library most likely writes the commit into the folder, and that runs no hooks (11.17.0, SPB-327)
      fs.mkdirSync(path.dirname(no), { recursive: true }); fs.writeFileSync(no, ""); let one, left;
      try { one = await go(); left = s.ps(path.join(TOOLS, "prove-version", "commit-box.ps1"), ["-Mpr", s.mpr], 180).out.replace(/\s+/g, " ").trim(); } finally { fs.rmSync(no, { force: true }); }
      assert.notEqual(onServer(s), head, one); assert.match(one, /NOT pushed/, one); assert.match(one, /never commit it again/, one); assert.match(left, /no window is open/, `left open: ${left}; ${one}`);
      const two = await go(); assert.equal(onServer(s), head, two); return { said: `${one} (no window left open). Let in again: ${two}` };
    });
    try {
      await check("bare", async () => {
        await set("$NoSuchVariable * 2"); await wait(5); const shown = await listed(/NoSuchVariable/); if (!shown) throw new NotRun("Studio Pro's list of errors didn't name the wrong expression in 90 s");
        await s.settle(w); const m = s.mxCheck(); assert.match(m.errors.join("\n"), /NoSuchVariable/);
        const r = await bare("Proof commit over an error"); return { said: `${r.said}. Its list of errors: ${shown.replace(/\s+/g, " ").slice(0, 500)}` };
      });
      // still there, and something to commit whatever became of the first
      await check("suite", async () => {
        await s.settle(w); const before = s.git("rev-parse", "HEAD"), t0 = Date.now(), r = vcOnce(s, "commit", "Proof commit the suite stops", { direct: true }), secs = Math.round((Date.now() - t0) / 1000);
        assert.equal(s.git("rev-parse", "HEAD"), before, `it committed: ${r.out}`); assert.notEqual(r.status, 0, r.out); assert.match(r.out, /the app has \d+ errors?[^\n]*NoSuchVariable/); return { said: `${tail(r.out, 1)} (${secs} s)` };
      });
      await check("claude", async () => {
        if (fact(s.version, "directCommit") !== true) throw new NotPossible(`the table doesn't let Claude commit over the connection on ${s.version}, so the suite's guard refuses it there`);
        const t0 = Date.now(), g = s.node(path.join(SUITE, "hooks/guard-handlers.mjs"), [], { input: JSON.stringify({ session_id: "prove-version", cwd: s.ws, hook_event_name: "PreToolUse", tool_name: "mcp__mendix__execute_handler", tool_use_id: "faulty", tool_input: { name: "vc_commit", payload: { message: "Proof commit the guard stops" } } }) });
        assert.match(g.out, /"deny"/, g.out); assert.match(g.out, /the app has \d+ error[^\n]*NoSuchVariable/); return { said: `${g.out.slice(0, 500)} (${Math.round((Date.now() - t0) / 1000)} s)` };
      });
    } finally { await set(end.returnValue); }
    await check("constant", async () => {
      const st = await s.model.get((await s.model.list("Settings$ProjectSettings"))[0].$ID), c = st.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings").configurations.find((x) => x.name === "Default");
      const el = { $ID: id(), $Type: "Settings$ConstantValue", constant: "UnitTesting.RemoteApiPassword", sharedOrPrivateValue: { $ID: id(), $Type: "Settings$PrivateValue" } }, had = c.constantValues.find((x) => x.constant === el.constant);
      if (had) await s.model.ops(st.$ID, [{ type: "removeElement", unitId: st.$ID, elementId: had.$ID }]);
      await s.model.ops(st.$ID, [{ type: "createElement", element: el }, { type: "insertElement", unitId: st.$ID, targetId: c.$ID, propertyName: "constantValues", index: 0, elementId: el.$ID }]);
      await wait(5); const shown = await listed(/constant/i); await s.settle(w); const m = s.mxCheck();
      const r = await bare("Proof commit with a private constant"); return { said: `${r.said}. mx check: ${m.errors.join(" ") || "no error"}. Its list of errors: ${(shown ?? `${await list()} (90 s later)`).replace(/\s+/g, " ").slice(0, 700)}` };
    });
  },
};
