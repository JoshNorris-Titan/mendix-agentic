// SPB-256, round one: the everyday jobs that drive Studio Pro's own windows (mouse and keyboard), kept together at the end.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { AUTHOR, AUTO, SUITE, wait } from "../session.mjs";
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
        // the flow can be open in a tab, and Studio Pro then asks to save it first: saved and started again, as a session is told to
        let again = start(true), saved = ""; const asked = again.out.match(/UNSAVED:.*/)?.[0];
        if (asked) { s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state")]); saved = ` (first: ${asked.slice(0, 250)})`; again = start(true); }
        assert.equal(again.status, 0, `the app didn't start again: ${again.out}`);
        const r = tests("--expect-red", UT); assert.equal(r.status, 0, r.out); assert.match(r.out, /SHOWN RED/); return { said: r.out.match(/SHOWN RED.*/)[0] + saved };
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
  if (/UNSAVED:/.test(r.out)) s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state")]);
  const again = vcOnce(s, step, message, opts); return { ...again, out: `${again.out}\n(the first try did nothing: ${r.out.match(/REFUSED: [^\n]*/)?.[0]})` };
}
function vcOnce(s, step, message, opts) {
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
