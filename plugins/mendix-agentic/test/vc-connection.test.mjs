// lib/vc-connection.mjs: commit and push through Studio Pro's connection, only on a version where it is proven (SPB-069).
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { landsLate, nothingToCommit, open as openReal, provenVersion, pushClosing, pushRefusal, whenLockFree } from "../lib/vc-connection.mjs";

// the stand-in is no process of an app: its own proof of whose it is has tests below and in connection-owner.test.mjs
const open = (port, o = {}) => openReal(port, { owner: () => ({ is: "own", pid: 1 }), ...o });

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// A stand-in Studio Pro connection: answers initialize with `version`, lists `tools`, and answers the handlers.
function fakeStudioPro({ version, tools = ["execute_handler", "query_handlers", "read_file"], handlers = ["vc_commit", "vc_push"], answers = {}, delayMs = 0, isError = false, drop = false }) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", async () => {
      // a handler held behind a box: answers only after delayMs
      if (delayMs && /execute_handler/.test(body)) await new Promise((r) => setTimeout(r, delayMs));
      if (drop && /execute_handler/.test(body)) return req.socket.destroy();
      const m = JSON.parse(body);
      if (m.id === undefined) { res.writeHead(202).end(); return; }
      let result;
      if (m.method === "initialize") result = { serverInfo: { name: "mendix-studio-pro", version } };
      else if (m.method === "tools/list") result = { tools: tools.map((name) => ({ name })) };
      else if (m.method === "tools/call") {
        const { name, arguments: args } = m.params;
        calls.push({ name, args });
        let text;
        if (name === "query_handlers") text = JSON.stringify({ handlers: handlers.map((h) => ({ name: h })) });
        else if (name === "read_file") text = JSON.stringify(answers.changes ?? { changedDocuments: [], changedFiles: [] });
        else if (name === "execute_handler") text = answers[args.name] ?? (args.name === "vc_commit" ? "Committed successfully." : "Push succeeded.");
        result = { content: [{ type: "text", text }], isError: isError && name === "execute_handler" };
      }
      res.writeHead(200, { "Content-Type": "application/json", "Mcp-Session-Id": "s1" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, calls, close: () => server.close() })));
}

test("provenVersion: only the versions it was proven on, a build number allowed", () => {
  assert.deepEqual(["11.17.0", "11.17.0.98765", "11.18.0", "11.17.1", "11.17.99", "11.16.1", "11.15.0", "11.12.6", "", null, "x"].map(provenVersion),
    [true, true, true, true, false, true, true, false, false, false, false]);
});

test("nothingToCommit: both of Studio Pro's lists empty", () => {
  assert.equal(nothingToCommit({ changedDocuments: [], changedFiles: [] }), true);
  assert.equal(nothingToCommit({ changedDocuments: [{ unitName: "X" }], changedFiles: [] }), false);
  assert.equal(nothingToCommit({ changedDocuments: [], changedFiles: [{ fullPath: "a" }] }), false);
  assert.equal(nothingToCommit(null), false, "an unread list is not 'nothing'");
});

test("open on 11.17 commits and pushes through the handlers", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0" });
  try {
    const c = await open(sp.port);
    assert.ok(c);
    assert.deepEqual(await c.commit("TT-1: x"), { ok: true, text: "Committed successfully." });
    assert.deepEqual(await c.push(), { ok: true, text: "Push succeeded." });
    const ex = sp.calls.filter((x) => x.name === "execute_handler");
    assert.deepEqual(ex.map((x) => x.args), [{ name: "vc_commit", payload: { message: "TT-1: x" } }, { name: "vc_push", payload: {} }]);
  } finally { sp.close(); }
});

test("open is null on a version it isn't proven on, whatever its connection offers", async () => {
  for (const version of ["11.14.0", "11.12.6"]) {
    const sp = await fakeStudioPro({ version });
    try {
      assert.equal(await open(sp.port), null, version);
      assert.equal(sp.calls.filter((x) => x.name === "execute_handler").length, 0);
    } finally { sp.close(); }
  }
});

test("open is null without the handlers, or with no port, or nothing listening", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0", handlers: ["mendix_app"] });
  try { assert.equal(await open(sp.port), null); } finally { sp.close(); }
  assert.equal(await open(null), null);
  assert.equal(await open(1, { timeoutMs: 2000 }), null);
});

test("a refusal from Studio Pro is not ok, with its own words", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0", answers: { vc_push: "Push failed: rejected" } });
  try {
    const c = await open(sp.port);
    assert.deepEqual(await c.push(), { ok: false, text: "Push failed: rejected" });
  } finally { sp.close(); }
});

test("vc.mjs and commit.mjs use the connection, and keep Studio Pro's window when it is null", () => {
  const vc = fs.readFileSync(path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs"), "utf8");
  assert.match(vc, /conn = await openVc\(project\.mcpPort, \{ mpr \}\)/);
  assert.match(vc, /viaConn \? await commitVia\(message, start\.windows\) : windowCommit\(start\.windows, "-Message", message\)/, "commit falls back to the window");
  assert.match(vc, /behind > 0 \? windowCommit\(start\.windows, "-Message", message, "-Combine"/, "a combine stays in the window");
  assert.match(vc, /viaConn \? await connPush\(\) : notSent\(sp\("-Step", "push"\), windowsBefore\)/);
  const cm = fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "commit.mjs"), "utf8");
  assert.match(cm, /const conn = await openVc\(project\.mcpPort, \{ mpr: path\.join\(cfg\.checkout, mpr\) \}\)/);
  assert.match(cm, /sp-commit\.ps1/, "11.12 keeps sp-commit.ps1");
});

// ---- SPB-074: Studio Pro's version-control sign-in box, looked for before vc_commit and vc_push ----
const MPR = "C:/x/App.mpr";
const stub = (state, seen = []) => (mpr) => { seen.push(mpr); return { state, detail: `stub ${state}` }; };
const handlerCalls = (sp) => sp.calls.filter((x) => x.name === "execute_handler").map((x) => x.args.name);

test("sign-in box present: the commit and the push refuse with 'answer Studio Pro's sign-in box first', sending nothing", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0" });
  try {
    const seen = [];
    const c = await open(sp.port, { mpr: MPR, signIn: stub("present", seen) });
    const r = await c.commit("TT-1: x");
    assert.equal(r.ok, false);
    assert.equal(r.signIn, true);
    assert.match(r.text, /^answer Studio Pro's sign-in box first: /);
    assert.match(r.text, /Nothing was sent to Studio Pro/);
    const p = await c.push();
    assert.equal(p.signIn, true);
    assert.match(p.text, /a push through its connection/);
    assert.deepEqual(handlerCalls(sp), [], "vc_commit and vc_push are never called while the box shows");
    assert.deepEqual(seen, [MPR, MPR], "looked for by the .mpr the caller named, before each step");
  } finally { sp.close(); }
});

test("sign-in box absent: the commit and push go through as before, with no warning", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0" });
  try {
    const warned = [];
    const c = await open(sp.port, { mpr: MPR, signIn: stub("absent"), warn: (m) => warned.push(m) });
    assert.deepEqual(await c.commit("TT-1: x"), { ok: true, text: "Committed successfully." });
    assert.deepEqual(await c.push(), { ok: true, text: "Push succeeded." });
    assert.deepEqual(handlerCalls(sp), ["vc_commit", "vc_push"]);
    assert.deepEqual(warned, []);
  } finally { sp.close(); }
});

test("the look fails: a warning, then the commit goes ahead as it did before the check (the conservative choice)", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0" });
  try {
    const warned = [];
    const c = await open(sp.port, { mpr: MPR, signIn: stub("failed"), warn: (m) => warned.push(m) });
    assert.deepEqual(await c.commit("TT-1: x"), { ok: true, text: "Committed successfully." });
    assert.deepEqual(handlerCalls(sp), ["vc_commit"]);
    assert.equal(warned.length, 1);
    assert.match(warned[0], /couldn't look for Studio Pro's sign-in box \(stub failed\); going on with the commit/);
  } finally { sp.close(); }
});

test("a connection that breaks after the step was sent gives no answer, so the step may still have landed; one never reached sent nothing", async () => {
  const absent = () => ({ state: "absent", detail: "", windows: [] }), sp = await fakeStudioPro({ version: "11.17.0", drop: true });
  const c = await open(sp.port, { mpr: MPR, signIn: absent });
  const r = await c.commit("x"); assert.deepEqual([r.ok, r.timedOut, r.before], [false, true, []]); assert.match(r.text, /^the connection broke before it answered/);
  sp.close(); await new Promise((k) => setTimeout(k, 200));
  const gone = await c.commit("x"); assert.deepEqual([gone.ok, gone.timedOut], [false, undefined], gone.text);
});

test("a commit that times out with the box showing by then says so, and stays 'timed out' (it may still land)", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0", delayMs: 1500 });
  try {
    let n = 0;
    // absent before the call, present after it: the box came up during the commit (its first time on this machine)
    const c = await open(sp.port, { mpr: MPR, timeoutMs: 500, signIn: () => ({ state: n++ ? "present" : "absent", detail: "" }) });
    const r = await c.commit("TT-1: x");
    assert.equal(r.ok, false);
    assert.equal(r.timedOut, true);
    assert.equal(r.signIn, true);
    assert.match(r.text, /Studio Pro is showing its version-control Sign In box, which holds it until Josh answers it/);
  } finally { sp.close(); }
});

test("a commit held by the unsaved-changes question is refused as UNSAVED with what clears it, only when the question is this step's own (SPB-301)", async () => {
  const go = async (before, said) => {
    const sp = await fakeStudioPro({ version: "11.17.0", delayMs: 1500 }), asked = [];
    try {
      let n = 0;
      const c = await open(sp.port, { mpr: MPR, timeoutMs: 500, signIn: () => ({ state: "absent", detail: "", windows: n++ ? ["Question"] : before }), unsaved: (...a) => { asked.push(a); return said; } });
      return { r: await c.commit("TT-1: x"), asked };
    } finally { sp.close(); }
  };
  const mine = await go([], "UNSAVED: Studio Pro has unsaved changes in Page 'M.P' and asked to save them before the commit. It was answered Cancel, so the commit didn't go ahead");
  assert.deepEqual(mine.asked, [[MPR, "commit"]]); assert.equal(mine.r.ok, false); assert.ok(!mine.r.timedOut); assert.match(mine.r.text, /^UNSAVED: .*save-app\.ps1 -ForCommit\), then run this again$/);
  const theirs = await go(["Question"], "UNSAVED: x"); assert.deepEqual(theirs.asked, [], "a question that was there before is another step's"); assert.equal(theirs.r.timedOut, true);
  const unknown = await go(undefined, "UNSAVED: x"); assert.deepEqual(unknown.asked, [], "whether one was there before isn't known"); assert.equal(unknown.r.timedOut, true);
  for (const said of ["", "UNSAVED: x. Its Question window is still open in Studio Pro: press Cancel there"]) { const { r } = await go([], said); assert.equal(r.timedOut, true, "it may still land"); assert.match(r.text, /asks a question, which holds it/); }
});

test("before a commit, not a push, documents the suite's scripts changed are cleared of that question; unsaved work of a person's stops it unsent (SPB-328)", async () => {
  const go = async (state, step = "commit", opts = {}) => {
    const sp = await fakeStudioPro({ version: "11.17.0" }), order = [], warned = [];
    try {
      const c = await open(sp.port, { mpr: MPR, warn: (m) => warned.push(m), clear: (m) => { assert.equal(m, MPR); order.push("clear"); return state; }, signIn: () => { order.push("look"); return { state: "absent", detail: "", windows: [] }; }, decline: () => ({ go() {}, end: async () => 0 }), owner: () => { order.push("owner"); return { is: "own", pid: 1 }; }, ...opts }); order.length = 0;
      return { r: await c[step]("TT-1: x"), order, warned, sent: sp.calls.filter((x) => x.name === "execute_handler").length };
    } finally { sp.close(); }
  };
  const saved = await go({ state: "clear", said: "Microflow 'M.A'" }); assert.equal(saved.r.ok, true); assert.deepEqual(saved.order, ["clear", "look", "owner"], "whose it is, last"); assert.match(saved.warned.join(), /saved before the commit, any edit of Josh's in it too: Microflow 'M\.A'/);
  assert.deepEqual((await go({ state: "clear", said: "" })).warned, []); assert.deepEqual((await go(null)).warned, []);
  const theirs = await go({ state: "theirs", said: "Studio Pro has unsaved changes in Page 'M.B'" }); assert.equal(theirs.sent, 0); assert.equal(theirs.r.ok, false); assert.ok(!theirs.r.timedOut); assert.match(theirs.r.text, /^UNSAVED: .*Page 'M\.B'.*nothing was saved/);
  const left = await go({ state: "open", said: "x" }); assert.equal(left.sent, 0); assert.match(left.r.text, /wasn't sent, since a window may still be open/);
  const odd = await go({ state: "unknown", said: "LOCKED" }); assert.equal(odd.r.ok, true); assert.match(odd.warned.join(), /LOCKED/);
  assert.ok(!(await go({ state: "theirs", said: "x" }, "push")).order.includes("clear")); assert.ok(!(await go({ state: "theirs", said: "x" }, "commit", { clear: false })).order.includes("clear"));
});

test("Studio Pro's own time limit, which comes as an error answer (seen on 11.17.0), is a time-out too: the step may still land", async () => {
  for (const [text, timedOut] of [["Error invoking tool 'vc_commit': Request did not receive a response within the configured timeout.", true], ["Error: nothing to commit", undefined], ["Error: Your changes could not be sent to the remote repository. fatal: unable to access: Operation timed out", undefined]]) {
    const sp = await fakeStudioPro({ version: "11.17.0", isError: true, answers: { vc_commit: text } });
    try { const r = await (await open(sp.port, { mpr: MPR, signIn: () => ({ state: "absent", detail: "", windows: [] }) })).commit("x"); assert.deepEqual([r.ok, r.timedOut, r.text], [false, timedOut, text]); } finally { sp.close(); }
  }
});

test("a Sign In box the step brings up is cancelled while it runs: a step that worked is a success with a note, one that failed says so (SPB-306)", async () => {
  for (const [answer, boxes, ok] of [["Committed successfully.", 2, true], ["Error: nothing to commit", 1, false], ["Error: nothing to commit", 0, false]]) {
    const sp = await fakeStudioPro({ version: "11.17.0", isError: !ok, answers: { vc_commit: answer } }), order = [], warned = [];
    try {
      const c = await open(sp.port, { mpr: MPR, signIn: () => { order.push("look"); return { state: "absent", detail: "", windows: [] }; }, decline: (m) => { order.push(`start ${m === MPR}`); return { go: () => order.push("go"), end: async () => { order.push("end"); return boxes; } }; }, warn: (m) => warned.push(m) });
      const r = await c.commit("x"); assert.deepEqual(order, ["start true", "look", "go", "end"]); assert.equal(r.ok, ok);
      if (ok) { assert.equal(r.signIn, undefined); assert.match(warned[0], /^note: Studio Pro's Sign In box came up 2 times and was cancelled, nothing entered\. Only Josh can sign in/); }
      else if (boxes) { assert.equal(r.signIn, undefined, "a cancelled box isn't why it failed"); assert.match(r.text, /^Error: nothing to commit; Studio Pro's Sign In box came up and was cancelled/); }
      else assert.deepEqual(r, { ok: false, text: "Error: nothing to commit" });
    } finally { sp.close(); }
  }
});

test("a look that failed can't tell whose box it is, so none is cancelled (SPB-306)", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0" }), order = [];
  try { const c = await open(sp.port, { mpr: MPR, signIn: stub("failed"), decline: () => ({ go: () => order.push("go"), end: async () => { order.push("end"); return 0; } }), warn: () => {} }); assert.equal((await c.push()).ok, true); assert.deepEqual(order, ["end"]); } finally { sp.close(); }
});

test("a push that failed after a cancelled box: vc.mjs never says it wasn't sent, and commit.mjs still closes the box a push that timed out left (SPB-306)", async () => {
  const src = (...p) => fs.readFileSync(path.join(PLUGIN, "skills", ...p), "utf8"), box = "Studio Pro's Sign In box came up and was cancelled, nothing entered. Only Josh can sign in";
  const push = async (text) => { const sp = await fakeStudioPro({ version: "11.17.0", isError: true, answers: { vc_push: text } }); try { return await (await open(sp.port, { mpr: MPR, signIn: () => ({ state: "absent", detail: "", windows: [] }), decline: () => ({ go() {}, end: async () => 1 }) })).push(); } finally { sp.close(); } };
  const refused = await push("Push failed: authentication failed"), late = await push("Request did not receive a response within the configured timeout"), vc = src("version-control", "scripts", "vc.mjs");
  const connCommit = new Function("conn", "tryGit", "pushClosing", "closeNotSent", "mpr", `${vc.match(/const boxFirst = .*;/)[0]}\n${vc.match(/async function connCommit[\s\S]*?\n}/)[0]}\n${vc.match(/async function pushOver[\s\S]*?\n}/)[0]}\nreturn connCommit;`)({ commit: async () => ({ ok: true, text: "Committed." }), push: async () => refused }, () => "a", pushClosing, () => "", "");
  const said = (await connCommit("m")).failed; assert.match(said, /^FAILED: committed, but Studio Pro's push over its connection failed: Push failed: authentication failed; Studio Pro's Sign In box came up/); assert.doesNotMatch(said, /wasn't sent/);
  let ran = 0; const r = await pushClosing({ push: async () => late }, () => (ran++, "Studio Pro made the commit, but its push didn't go")); assert.equal(ran, 1); assert.equal(r.timedOut, undefined); assert.match(r.text, /^Studio Pro made the commit, but its push didn't go; /); assert.ok(r.text.includes(box), r.text);
});

test("a 'could not be sent' box from before the push is another step's: left, and named (SPB-305)", async () => {
  let closed = 0; const go = (before, words = "Studio Pro made the commit, but its push\ndidn't go") => pushClosing({ push: async () => ({ ok: false, timedOut: true, text: "Request timed out", before }) }, () => (closed++, words));
  for (const was of [["Error"], ["Find Results", "Warning"]]) { const r = await go(was); assert.equal(r.timedOut, true); assert.match(r.text, /; Studio Pro had a box open before the push \((Error|Warning)\), which was left: read it there$/); }
  assert.equal((await go(null)).text, "Request timed out", "what was open isn't known"); assert.equal(closed, 0);
  assert.deepEqual(await go(["Find Results"]), { ok: false, text: "Studio Pro made the commit, but its push didn't go" }); assert.equal((await go([], "")).timedOut, true); assert.equal(closed, 2);
  // the step's own look before it is what counts
  const sp = await fakeStudioPro({ version: "11.17.0", isError: true, answers: { vc_push: "Request did not receive a response within the configured timeout" } });
  try { for (const [windows, before] of [[["Error"], ["Error"]], [undefined, null]]) assert.deepEqual((await (await open(sp.port, { mpr: MPR, signIn: () => ({ state: "absent", detail: "", windows }) })).push()).before, before); } finally { sp.close(); }
});

test("a step that lands late is waited for, and a script the input lock refused is run again until it is free", async () => {
  const t0 = Date.now(); assert.equal(await landsLate(() => (Date.now() - t0 > 700 ? "abc" : "")), "abc"); assert.equal(await landsLate(() => "", 600), ""); assert.ok(Date.now() - t0 < 5000);
  const HELD = { status: 1, stdout: "", stderr: "refused: another agent is using the mouse and keyboard on this machine (input lock x)" }, runs = (n) => { let i = 0; return { run: () => (++i <= n ? HELD : { status: 0, stdout: "done" }), n: () => i }; };
  const two = runs(2); assert.equal(whenLockFree(two.run, { wait: 10 }).stdout, "done"); assert.equal(two.n(), 3); const ever = runs(99); assert.equal(whenLockFree(ever.run, { ms: 100, wait: 30 }).status, 1); assert.ok(ever.n() < 8);
});

test("vc.mjs and commit.mjs turn the box into a refusal that names it", () => {
  const vc = fs.readFileSync(path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs"), "utf8");
  assert.match(vc, /const boxFirst = \(r\) => r\.signIn && !r\.timedOut \? \{ failed: `FAILED: \$\{r\.text\}` \} : null;/);
  assert.match(vc, /if \(!c\.ok\) return boxFirst\(c\) \?\?/, "the commit (and pull's commit-locally)");
  assert.match(vc, /: boxFirst\(p\) \?\? \{ failed:/, "the push");
  const cm = fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "commit.mjs"), "utf8");
  assert.match(cm, /if \(!made && c\.signIn && !c\.timedOut\) refuse\(`\$\{c\.text\}\. Nothing was committed or pushed; park/);
  // any push that didn't succeed parks, with no other condition in front of it (SPB-085)
  assert.match(cm, /const stop = pushRefusal\(p, git\("rev-parse", "HEAD"\)\.slice\(0, 10\)\);\r?\n\s*if \(stop\) refuse\(stop\);/);
  assert.doesNotMatch(cm, /p\.signIn \|\| p\.timedOut/);
});

test("pushRefusal: a push that timed out may still land, so it never says the push didn't go", () => {
  assert.equal(pushRefusal({ ok: true, text: "Push succeeded." }, "abc"), null);
  const t = pushRefusal({ ok: false, timedOut: true, signIn: true, text: "Request timed out; Studio Pro is showing its version-control Sign In box" }, "abc1234567");
  assert.match(t, /^Studio Pro committed abc1234567, but its push over the connection didn't finish \(Request timed out/);
  assert.match(t, /may still land once Studio Pro is answered\. Never commit again; park; only Josh can sign in/);
  assert.doesNotMatch(t, /didn't go/);
  assert.doesNotMatch(pushRefusal({ ok: false, timedOut: true, text: "Request timed out" }, "abc"), /didn't go|sign in/);
  const b = pushRefusal({ ok: false, signIn: true, text: "answer Studio Pro's sign-in box first: …" }, "abc");
  assert.match(b, /^Studio Pro committed abc, but its push didn't go: answer Studio Pro's sign-in box first/);
  assert.match(b, /park \(only Josh can sign in, then push\)/);
});

// SPB-085: every push that didn't succeed refuses with the park wording; a push that did gives no refusal.
test("pushRefusal: ok:false, timed out and the sign-in box all park; a successful push doesn't", () => {
  const sha = "abc1234567";
  assert.equal(pushRefusal({ ok: true, text: "Push succeeded." }, sha), null);
  const cases = {
    failed: { ok: false, text: "Push failed: the remote rejected it (non-fast-forward)" },
    timedOut: { ok: false, timedOut: true, text: "Request timed out" },
    signIn: { ok: false, signIn: true, text: "answer Studio Pro's sign-in box first: …" },
  };
  for (const [name, p] of Object.entries(cases)) {
    const r = pushRefusal(p, sha);
    assert.ok(r, name);
    assert.match(r, /^Studio Pro committed abc1234567, but its push/, name);
    assert.match(r, /Never commit again; (run commit\.mjs again, which only pushes that commit, and )?park/, name);
  }
  assert.match(pushRefusal(cases.failed, sha), /its push didn't go: Push failed: the remote rejected it \(non-fast-forward\)\. Never commit again; run commit\.mjs again, which only pushes that commit, and park if that fails too$/);
});

test("a push the connection answers without success (no timeout, no box) comes back ok:false and parks", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0", answers: { vc_push: "Push failed: rejected by the remote" } });
  try {
    const c = await open(sp.port, { signIn: () => ({ state: "absent", detail: "" }) });
    const p = await c.push();
    assert.deepEqual(p, { ok: false, text: "Push failed: rejected by the remote" });
    assert.match(pushRefusal(p, "abc"), /^Studio Pro committed abc, but its push didn't go: Push failed: rejected by the remote\. Never commit again; run commit\.mjs again, which only pushes that commit, and park if that fails too$/);
  } finally { sp.close(); }
});
