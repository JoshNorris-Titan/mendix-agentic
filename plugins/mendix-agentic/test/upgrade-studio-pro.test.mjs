// Moving an app to a newer Studio Pro (skills/upgrade-studio-pro): the decisions, and convert / back on a real git repository
// with a stand-in for mx. The real conversion was proven by hand (tested-limits.md).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as C from "../skills/upgrade-studio-pro/scripts/core.mjs";
import { VERSIONS } from "../lib/studio-pro-versions.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "upgrade-studio-pro", "scripts", "upgrade.mjs");
const p = (code, module, document, element = "") => ({ code, message: `m ${code}`, module, document, element });

test("new problems are the ones that weren't there, each copy counted", () => {
  const a = p("CE1", "M", "Page 'P'", "x"), b = p("CE2", "M", "Page 'P'", "x");
  assert.deepEqual(C.added([a], [a, a, b]), [a, b]);
  assert.deepEqual(C.added([a, b], [a]), []);
  assert.equal(C.added([a], [{ ...a, message: "another" }]).length, 1, "another error of the same code in the same place is new");
});
test("mx's result file is read, and anything else is not taken for no errors", () => {
  const j = { errors: [{ code: "CE1", message: "x", locations: [{ "module-name": "M", "document-name": "Page 'P'", "element-name": "e" }] }] };
  assert.deepEqual(C.readProblems(j), { errors: [{ code: "CE1", message: "x", module: "M", document: "Page 'P'", element: "e" }], warnings: [], deprecations: [] });
  assert.equal(C.readProblems(null), null);
  assert.equal(C.readProblems({}), null);
});
test("a group says what probably mends it", () => {
  const mods = [{ name: "WF", state: "behind", installed: "4.3.0", target: "4.12.0" }, { name: "Cur", state: "current", installed: "1.0.0" }];
  const g = C.group([p("CE5", "Own", "d"), p("CE1", "WF", "a"), p("CE1", "WF", "b"), p("CE1", "Cur", "c")], mods);
  assert.equal(g[0].count, 2); assert.deepEqual(g[0].documents, ["a", "b"]);
  assert.match(g[0].mend, /4\.12\.0 is out/);
  assert.match(g.find((x) => x.module === "Cur").mend, /nothing newer/);
  assert.match(g.find((x) => x.module === "Own").mend, /project's own part/);
  assert.match(C.group([p("CE1", "U", "a")], [{ name: "U", state: "unknown", why: "no answer" }])[0].mend, /couldn't be looked up \(no answer\)/);
  assert.match(C.group([p("CE1", "WF", "a")], null)[0].mend, /couldn't tell/);
});
test("reasons to stop, and things to know", () => {
  const ok = { from: "11.12.6", to: "11.16.0", installed: true, git: true, dirty: 0, behind: 0, branchExists: null, savedBy: "11.12.6", java: "21", javaBefore: "21", jdk: true };
  assert.deepEqual(C.judge({ ...ok, from: "11.12.5", savedBy: "11.12.5" }), { stop: [], know: [] });
  for (const [change, re] of [[{ to: "11.12.6" }, /isn't newer/], [{ to: "11.9.0" }, /isn't newer/], [{ to: null }, /isn't a Studio Pro version/], [{ installed: false }, /isn't installed/], [{ git: false }, /git/], [{ dirty: 2 }, /uncommitted/], [{ branchExists: "on the server" }, /already there \(on the server\)/], [{ sameFolder: true }, /folder of its own/], [{ ownMx: true }, /MENDIX_MX/], [{ behind: 3 }, /pull first/], [{ savedBy: "11.15.0" }, /last saved by/]])
    assert.match(C.judge({ ...ok, ...change }).stop.join("|"), re, JSON.stringify(change));
  for (const [change, re] of [[{ to: "11.12.99" }, /hasn't been proven/], [{ behind: null }, /couldn't compare/], [{ savedBy: null }, /couldn't read which/], [{ jdk: false }, /no such JDK/], [{ java: "25" }, /Java moves from 21 to 25/]]) {
    const r = C.judge({ ...ok, ...change }); assert.deepEqual(r.stop, []); assert.match(r.know.join("|"), re);
  }
  // SPB-258: what a version is known to break is said before the upgrade, not after
  // SPB-310: only where Mendix's release notes list it, with the release that mends it
  for (const [from, to, mended] of [["11.12.4", "11.12.5", "11.12.6"], ["11.12.6", "11.15.0", "11.16.0"]]) assert.match(C.judge({ ...ok, from, savedBy: from, to }).know.join("|"), new RegExp(`client certificate fail.*move to ${mended.replaceAll(".", "\\.")} or later`), to);
  for (const to of ["11.12.7", "11.16.0", "11.17.0", "11.17.1", "11.18.0"]) assert.doesNotMatch(C.judge({ ...ok, to }).know.join("|"), /client certificate/, to);
  assert.match(C.judge({ ...ok, to: "11.18.0" }).know.join("|"), /Check server identity/);
});
test("paths too long for the new version are said before the upgrade, never a reason to stop (SPB-310)", () => {
  const ok = { from: "11.12.6", installed: true, git: true, dirty: 0, behind: 0, savedBy: "11.12.6" }, mpr = (folder, name = "App.mpr") => `C:\\${"d".repeat(folder - 3)}\\${name}`;
  const said = (to, f, name) => { const r = C.judge({ ...ok, to, mpr: mpr(f, name) }); assert.deepEqual(r.stop, []); return r.know.filter((x) => /characters/.test(x)).join("|"); };
  assert.equal(said("11.18.0", 177), ""); assert.match(said("11.18.0", 178), /folder path is 178 characters, and Studio Pro 11\.18\.0 takes 177.*Before the upgrade, move the app to a shorter folder.*to where it is then\. It is now in C:/);
  assert.match(said("11.19.0", 178), /takes 177/, "newer ones too"); assert.equal(said("11.17.1", 178), "", "Windows' limit is 259"); assert.match(said("11.17.1", 260), /260 characters, and Windows takes 259\./);
  const name = (n) => `${"a".repeat(n - 151 - 4)}.mpr`; assert.equal(said("11.18.0", 150, name(210)), ""); assert.match(said("11.18.0", 150, name(211)), /\.mpr is 211 characters, and 11\.18\.0 allows a new app 210: this app isn't new/); assert.equal(said("11.17.1", 150, name(211)), "");
  assert.equal(said("11.17.1", 150, name(259)), ""); assert.match(said("11.17.1", 150, name(260)), /^the path of its \.mpr is 260 characters, and Windows takes 259\. Before/, "the folder alone is short enough");
});
const clash = (f) => C.judge({ from: "11.12.6", to: "11.15.0", installed: true, git: true, dirty: 0, behind: 0, savedBy: "11.12.6", ...f }).know.find((x) => /writes|write /.test(x) && /branch/.test(x)) ?? "";
test("what the move does to other branches is said, for either model format (SPB-258)", (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "up-files-")); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const put = (f, x) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), x); }, files = () => C.modelFiles(path.join(d, "App.mpr"));
  assert.equal(files(), null, "one file");
  put("mprcontents/aa/1.mxunit", "one"); put("mprcontents/bb/2.mxunit", "two"); put("mprcontents/bb/3.mxunit", "three"); put("mprcontents/note.txt", "x");
  const was = files(); put("mprcontents/bb/2.mxunit", "TWO"); fs.rmSync(path.join(d, "mprcontents/bb/3.mxunit")); put("mprcontents/cc/4.mxunit", "new");
  assert.deepEqual(C.rewritten(was, files()), { files: 3, rewrites: 2 });
  assert.match(clash({ files: 635, rewrites: 484, unmerged: ["ticket/a"] }), /484 of the app's 635 model files anew.*probably clash.*start nothing new.*newest first: ticket\/a \(a squash merge, or a branch deleted/);
  const few = clash({ files: 635, rewrites: 1, unmerged: [] }); assert.match(few, /1 of the app's 635.*wherever it touches one of those.*as far as this machine has fetched: none seen/); assert.doesNotMatch(few, /start nothing new|squash/);
  assert.match(clash({ files: 2, rewrites: 1, unmerged: [] }), /start nothing new/);
  assert.match(clash({ singleFile: true, unmerged: ["x"] }), /model is one file.*start nothing new.*newest first: x/);
  assert.match(clash({ rewritesWhy: "EACCES", unmerged: null }), /couldn't tell how many.*\(EACCES\).*git didn't answer/);
  const many = clash({ files: 1, rewrites: 1, unmerged: [..."abcdefgh"] }); assert.match(many, /a, b, c, d, e, f and 2 more \("git branch -a --no-merged"/);
  assert.equal(clash({ files: 3, rewrites: 0, unmerged: ["x"] }), "");
});
test("the branches not merged: newest first, one that is pushed once, and what git can't know about is there too (SPB-258)", (t) => {
  const r = rig(t, ""), at = (...a) => { try { return r.git(...a); } catch { return null; } };
  let day = 10; const list = () => C.openBranches(at, r.git("rev-parse", "main"));
  const make = (b) => { r.git("switch", "-q", "-c", b, "main"); execFileSync("git", ["-C", r.main, "commit", "-q", "--allow-empty", "-m", b], { env: { ...process.env, GIT_COMMITTER_DATE: `2026-01-${day++}T00:00:00Z` } }); r.git("switch", "-q", "main"); };
  r.git("remote", "set-head", "origin", "main"); assert.deepEqual(list(), []);
  make("ticket/pushed"); r.git("push", "-q", "origin", "ticket/pushed"); r.git("tag", "ticket/pushed");
  make("only-there"); r.git("push", "-q", "origin", "only-there"); r.git("branch", "-q", "-D", "only-there");
  make("ahead"); r.git("push", "-q", "origin", "ahead"); r.git("branch", "-q", "-f", "ahead", "main"); // here it is main's commit, on the server not
  assert.deepEqual(list(), ["origin/ahead", "origin/only-there", "ticket/pushed"]);
  r.git("switch", "-q", "-c", "squashed"); fs.writeFileSync(path.join(r.main, "f"), "x"); r.git("add", "-A"); r.git("commit", "-q", "-m", "s"); r.git("switch", "-q", "main"); r.git("merge", "-q", "--squash", "squashed"); r.git("commit", "-q", "-m", "squash");
  assert.equal(list()[0], "squashed"); for (let i = 0; i < 9; i++) make(`old/${i}`); assert.equal(list().length, 13);
  r.git("merge", "-q", "--no-edit", "refs/heads/ticket/pushed"); assert.ok(!list().includes("ticket/pushed"));
  assert.equal(C.openBranches(at, "no-such-commit"), null);
});

test("what works on the project's version and isn't proven on the one it goes to is said, a line each", () => {
  const know = (from, to) => C.judge({ from, to, installed: true, git: true, dirty: 0, behind: 0, savedBy: from }).know;
  assert.deepEqual(know("11.12.6", "11.16.0"), []);
  // hands-off runs are proven on every row since SPB-261, so a row that lacks them, as a new release's does at first, is played by one
  const row = VERSIONS["11.16.0"], proven = row.handsOff;
  try { row.handsOff = null; const k = know("11.12.6", "11.16.0"); assert.equal(k.length, 1); assert.match(k[0], /hands-off runs work on Studio Pro 11\.12\.6 and aren't proven on 11\.16\.0/); } finally { row.handsOff = proven; }
  // Every fact in the table is one or the other: something the suite can do, with its line and its values from least to most,
  // or only how a thing is asked. A new fact, or a new value of one, has to be put here, and in LOST when it can be lost.
  const YES = [null, false, true], words = {
    handsOff: [/^hands-off runs/, YES], directCommit: [/without a window/, YES], sideBySide: [/side by side/, YES], moduleUpdate: [/Marketplace module/, YES],
    savesWrites: [/saved by itself/, YES], accessRules: [/access rule/, [null, "retire", "script", "full"]], retrieveRange: [/how many rows a retrieve/, YES],
  }, form = ["connection", "errorCheck", "returnType", "position", "evidence"], all = Object.keys(VERSIONS);
  for (const v of all) assert.deepEqual(Object.keys(VERSIONS[v]).sort(), [...Object.keys(words), ...form].sort(), v);
  const less = (k, a, b) => { const [, order] = words[k], at = (x) => { const i = order.indexOf(x); assert.notEqual(i, -1, `${k} has a value this doesn't know: ${x}`); return order === YES ? +(x === true) : i; }; return at(b) < at(a); };
  const named = (from, to) => C.lost(from, to).map((x) => { const k = Object.keys(words).filter((n) => words[n][0].test(x)); assert.equal(k.length, 1, x); assert.ok(x.includes(from) && x.includes(to), x); return k[0]; }).sort();
  const wanted = (from, to) => Object.keys(words).filter((k) => less(k, VERSIONS[from][k], VERSIONS[to][k])).sort();
  for (const from of all) for (const to of all) assert.deepEqual(named(from, to), wanted(from, to), `${from} to ${to}`);
  for (const [i, from] of all.entries()) for (const to of all.slice(i + 1)) for (const x of C.lost(from, to)) assert.ok(know(from, to).includes(x), x);
  // a row with every value there is, one at a time (made up: the real ones may all come to say yes)
  const was = VERSIONS["11.18.0"];
  try {
    for (const k of Object.keys(words)) for (const v of words[k][1]) { VERSIONS["11.18.0"] = { ...was, [k]: v }; for (const from of all.slice(0, -1)) assert.deepEqual(named(from, "11.18.0"), wanted(from, "11.18.0"), `${k} ${v} from ${from}`); }
  } finally { VERSIONS["11.18.0"] = was; }
  // what the access rules' line says is what is left there
  assert.match(C.lost("11.12.6", "11.17.1").join("|"), /take a role off an access rule.*every other change to a rule still works/);
  assert.match(C.lost("11.12.6", "11.13.0").join("|"), /the old rule is switched off and a corrected copy added/); assert.match(C.lost("11.17.0", "11.17.1").join("|"), /Marketplace module/);
  assert.deepEqual(C.lost("11.12.6", "11.99.0"), []);   // no row at all is its own line
});
test("every version with a row is supported to move to, whatever its row says; one without is announced as not proven", () => {
  const know = (to) => C.judge({ from: "11.12.1", to, installed: true, git: true, dirty: 0, behind: 0, savedBy: "11.12.1" }).know.join("|");
  assert.ok(Object.values(VERSIONS).some((r) => Object.values(r).includes(null)), "a row with something not known is among them");
  for (const v of Object.keys(VERSIONS)) assert.doesNotMatch(know(v), /hasn't been proven/, v);
  // nor one whose row knows nothing yet (made up: every real row now has side by side)
  const was = VERSIONS["11.18.0"]; VERSIONS["11.18.0"] = Object.fromEntries(Object.keys(was).map((k) => [k, null]));
  try { assert.doesNotMatch(know("11.18.0"), /hasn't been proven/); } finally { VERSIONS["11.18.0"] = was; }
  for (const v of ["11.12.99", "11.99.0", "12.0.0"]) assert.match(know(v), /hasn't been proven/, v);
});
test("only the version in the settings' own text changes", () => {
  const t = '{\r\n  "_c": "on 11.12.6",\r\n  "studioProVersion": "11.12.6"\r\n}\r\n';
  assert.equal(C.setVersion(t, "11.12.6", "11.17.0"), t.replace('Version": "11.12.6"', 'Version": "11.17.0"'));
  assert.equal(C.setVersion(t, "11.15.0", "11.17.0"), null);
  assert.equal(C.setVersion("{}", "11.12.6", "11.17.0"), null);
});
test("the page lists what is left, and its text can't break it", () => {
  const h = C.resultPage({ name: "A <b>", from: "1", to: "2", branch: "x", date: "d", before: { errors: [] }, now: { errors: [1] }, fresh: [p("CE1", "M", "Page '<P>'")], freshDeprecations: [], notes: { person: [{ where: "W", what: "do it" }] } });
  assert.match(h, /1 new error/); assert.match(h, /do it/); assert.match(h, /Page '&lt;P&gt;'/); assert.doesNotMatch(h, /A <b>/); assert.match(h, /Not run locally yet/); assert.match(h, /doesn't have it yet/); assert.match(C.resultPage({ name: "A", main: "main", merged: true, before: { errors: [] }, now: { errors: [] }, fresh: [], freshDeprecations: [] }), /Merged into main/);
});

test("a Studio Pro still opening the app is recognised by its command line", () => {
  const mpr = "C:\\w\\main\\App.mpr";
  assert.ok(C.namesApp('"C:/p/studiopro.exe" --x "c:\\w\\main\\app.mpr"\nASKED', mpr));
  assert.ok(C.namesApp("studiopro.exe C:/w/main/App.mpr", mpr));
  assert.ok(!C.namesApp('studiopro.exe "C:\\w\\main2\\App.mpr"\nstudiopro.exe "C:\\w\\main\\App.mpr.bak"', mpr));
});

// ---- convert and back, with a stand-in mx: a copy of node that a preload script turns into it ----
// during: code the stand-in runs in the middle of a conversion, with the app's own folder as MAIN
function rig(t, mode, during = "") {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "up-test-")); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 }));
  const main = path.join(d, "main"), server = path.join(d, "server.git"), git = (...a) => execFileSync("git", ["-C", main, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8" }).trim();
  fs.mkdirSync(path.join(main, "mprcontents"), { recursive: true }); fs.mkdirSync(path.join(d, ".claude", "state"), { recursive: true });
  fs.writeFileSync(path.join(main, "App.mpr"), "11.12.6"); fs.writeFileSync(path.join(main, "mprcontents", "a.mxunit"), "old"); fs.writeFileSync(path.join(main, ".gitignore"), "mprcontents/mprjournal*\n*.lock\n");
  execFileSync("git", ["init", "-q", "-b", "main", main]); git("config", "user.name", "t"); git("config", "user.email", "t@t"); git("config", "core.autocrlf", "false"); git("add", "-A"); git("commit", "-q", "-m", "x");
  execFileSync("git", ["init", "-q", "--bare", server]); git("remote", "add", "origin", server); git("push", "-q", "-u", "origin", "main");
  const settings = path.join(d, ".claude", "mendix-project.json"), text = '{ "name": "T", "checkout": "main", "mpr": "App.mpr", "studioProVersion": "11.12.6", "mcpPort": 7999 }\n';
  fs.writeFileSync(settings, text);
  fs.writeFileSync(path.join(d, "mx.cjs"), `const fs=require("fs"),path=require("path");if(/mx\\.exe$/i.test(process.execPath)){const a=[process.argv[1]&&path.basename(process.argv[1]),...process.argv.slice(2)],mode=${JSON.stringify(mode)},MAIN=${JSON.stringify(main)},git=(...x)=>require("child_process").execFileSync("git",["-C",MAIN,...x],{env:{...process.env,NODE_OPTIONS:""}});
if(a[0]==="show-version")console.log(fs.readFileSync(a[1],"utf8"));
else if(a[0]==="check")fs.writeFileSync(a[a.indexOf("-j")+1],JSON.stringify({errors:[]}));
else if(a[0]==="convert"){const mpr=path.join(a[2],"App.mpr"),c=path.join(a[2],"mprcontents");${during};if(mode==="nothing")process.exit(0);fs.writeFileSync(mpr,"11.17.0");fs.writeFileSync(path.join(c,"a.mxunit"),"new");fs.writeFileSync(path.join(c,"b.mxunit"),"new");if(mode==="dies"){fs.writeFileSync(path.join(c,"mprjournal_1"),"half");process.exit(3)}}
process.exit(0)}`);
  const mx = path.join(d, "mx.exe"); try { fs.linkSync(process.execPath, mx); } catch { fs.copyFileSync(process.execPath, mx); }
  const head = git("rev-parse", "HEAD");
  fs.writeFileSync(path.join(d, ".claude", "state", "studio-upgrade.json"), JSON.stringify({ step: "ready", from: "11.12.6", to: "11.17.0", head, before: { errors: [], warnings: [], deprecations: [] }, modules: null }));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: d, MENDIX_MX: mx, NODE_OPTIONS: `--require "${path.join(d, "mx.cjs").replace(/\\/g, "/")}"` }; delete env.MENDIX_AUTONOMOUS_RUN;
  const run = (...a) => { const r = spawnSync(process.execPath, [SCRIPT, ...a], { cwd: d, env, encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
  const asBefore = () => { assert.equal(git("rev-parse", "HEAD"), head); assert.equal(git("branch", "--show-current"), "main"); assert.equal(git("status", "--porcelain"), ""); assert.equal(fs.readFileSync(settings, "utf8"), text); assert.deepEqual(fs.readdirSync(path.join(main, "mprcontents")), ["a.mxunit"]); };
  const stateFile = path.join(d, ".claude", "state", "studio-upgrade.json"), state = () => (fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : null);
  const put = (s) => fs.writeFileSync(stateFile, JSON.stringify({ ...state(), step: "converting", branch0: "main", branch: "upgrade/studio-pro-11.17.0", ...s }));
  // what a machine that stopped in the middle of a conversion leaves: its copy, and nothing in the app
  const stopped = (more = {}) => { const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mx-upgrade-convert-")); git("worktree", "add", "-q", "--detach", path.join(tmp, "app"), head); fs.writeFileSync(path.join(tmp, "app", "App.mpr"), "11.17.0"); put({ tmp, ...more }); return tmp; };
  const version = () => JSON.parse(fs.readFileSync(settings, "utf8")).studioProVersion;
  return { d, main, git, run, settings, asBefore, env, state, stateFile, put, stopped, version, head };
}
for (const mode of ["dies", "nothing"]) test(`a conversion that ${mode === "dies" ? "dies half way, leaving a journal git ignores," : "converts nothing"} leaves the app as it was`, (t) => {
  const r = rig(t, mode), c = r.run("convert");
  assert.equal(c.code, 2, c.out); assert.match(c.out, /UNTOUCHED/); r.asBefore(); assert.equal(r.git("worktree", "list").split("\n").length, 1); assert.equal(r.state().step, "ready");
  assert.equal(r.git("branch", "--list", "upgrade/*"), ""); assert.doesNotMatch(r.git("ls-remote", "origin"), /upgrade/);
});
test("a good conversion is a commit on its own branch, and back undoes it", (t) => {
  const r = rig(t, "works"), c = r.run("convert");
  assert.equal(c.code, 0, c.out); assert.equal(r.git("branch", "--show-current"), "upgrade/studio-pro-11.17.0"); assert.equal(r.git("status", "--porcelain"), "");
  assert.equal(r.git("rev-parse", "@{u}"), r.git("rev-parse", "main"), "the server has the name at the old commit, and none of the upgrade");
  assert.match(fs.readFileSync(r.settings, "utf8"), /"studioProVersion": "11\.17\.0"/);
  fs.writeFileSync(path.join(r.main, "work.txt"), "x");
  assert.match(r.run("back").out, /uncommitted changes/, "work on the branch isn't thrown away");
  fs.rmSync(path.join(r.main, "work.txt"));
  const b = r.run("back"); assert.equal(b.code, 0, b.out); r.asBefore();
  assert.notEqual(r.git("branch", "--list", "upgrade/*"), "", "the branch is kept");
});
// ready itself: it takes no MENDIX_MX, so a preload script stands in for the two installs, for this process only
function runReady(t, during, before = () => {}, { to = "11.17.0", after = () => {} } = {}) {
  const r = rig(t, "", during), pre = path.join(r.d, "installs.cjs");
  fs.writeFileSync(path.join(r.main, "mprcontents", "z.mxunit"), "old"); r.git("add", "-A"); r.git("commit", "-q", "-m", "z"); before(r); r.git("push", "-q", "origin", "main"); after(r);
  fs.writeFileSync(pre, `const fs=require("fs"),cp=require("child_process"),mine=(p)=>/Program Files[\\\\/]Mendix[\\\\/]/.test(String(p)),{existsSync,statSync}=fs,{spawnSync}=cp;
if(!/mx\\.exe$/i.test(process.execPath)){fs.existsSync=(p)=>mine(p)||existsSync(p);fs.statSync=(p,...a)=>statSync(mine(p)?process.execPath:p,...a);
cp.spawnSync=(c,a,...o)=>mine(c)?spawnSync(${JSON.stringify(path.join(r.d, "mx.exe"))},a,...o):/marketplace\\.mjs$/.test(a?.[0]??"")?{status:0,stdout:"[]",stderr:""}:spawnSync(c,a,...o);require("module").syncBuiltinESMExports()}`);
  const env = { ...process.env, CLAUDE_PROJECT_DIR: r.d, NODE_OPTIONS: ["mx.cjs", "installs.cjs"].map((f) => `--require "${path.join(r.d, f).replace(/\\/g, "/")}"`).join(" ") }; delete env.MENDIX_MX; delete env.MENDIX_AUTONOMOUS_RUN;
  const x = spawnSync(process.execPath, [SCRIPT, "ready", "--to", to], { cwd: r.d, env, encoding: "utf8" }); return { code: x.status, out: x.stdout + x.stderr };
}
test("ready prints what the move does to other branches, counted on its own copy (SPB-258)", (t) => {
  const r = runReady(t, 'fs.writeFileSync(path.join(MAIN,"mprcontents","z.mxunit"),"saved meanwhile")', (x) => { x.git("switch", "-q", "-c", "ticket/a"); x.git("commit", "-q", "--allow-empty", "-m", "a"); x.git("switch", "-q", "main"); });
  assert.equal(r.code, 0, r.out); assert.match(r.out, /^KNOW     the move writes 1 of the app's 2 model files anew.*newest first: ticket\/a \(/m);
});
test("ready's report goes on when the model files can't be counted (SPB-258)", (t) => {
  const r = runReady(t, 'fs.rmSync(path.join(c,"z.mxunit"));fs.mkdirSync(path.join(c,"z.mxunit"))');
  assert.equal(r.code, 0, r.out); assert.match(r.out, /^KNOW     couldn't tell how many of the app's model files.*none seen/m); assert.match(r.out, /^Java: /m); assert.doesNotMatch(r.out, /STOPPED/);
});
test("ready measures the app's own paths, not its copy's (SPB-310)", (t) => {
  // moved to a folder of 190 characters: over 11.18.0's limit, and short enough for git and Windows to go on working in it
  const r = runReady(t, "", undefined, { to: "11.18.0", after: (x) => {
    const long = path.join("d".repeat(60), "e".repeat(190 - x.d.length - 62)), to = path.join(x.d, long); assert.equal(to.length, 190); fs.mkdirSync(path.dirname(to)); fs.renameSync(x.main, to);
    const s = JSON.parse(fs.readFileSync(x.settings, "utf8")); s.checkout = to.replaceAll("\\", "/"); fs.writeFileSync(x.settings, JSON.stringify(s));
    const mx = path.join(x.d, "mx.cjs"); fs.writeFileSync(mx, fs.readFileSync(mx, "utf8").replaceAll("11.17.0", "11.18.0")); } });
  assert.equal(r.code, 0, r.out); assert.match(r.out, /^KNOW     the app's folder path is 190 characters, and Studio Pro 11\.18\.0 takes 177/m);
});
test("ready says it for an app whose model is one file (SPB-258)", (t) => {
  const r = runReady(t, "fs.mkdirSync(c,{recursive:true})", (x) => { x.git("rm", "-rq", "mprcontents"); x.git("commit", "-q", "-m", "one file"); });
  assert.equal(r.code, 0, r.out); assert.match(r.out, /^KNOW     the app's model is one file/m);
});
test("convert refuses with work uncommitted, a newer commit, a journal there already, or no person", (t) => {
  const r = rig(t, "works"), j = path.join(r.main, "mprcontents", "mprjournal_9");
  fs.writeFileSync(j, "x"); assert.match(r.run("convert").out, /half-written save/); assert.ok(fs.existsSync(j)); fs.rmSync(j);
  fs.writeFileSync(path.join(r.main, "n.txt"), "x"); assert.match(r.run("convert").out, /uncommitted/); assert.ok(fs.existsSync(path.join(r.main, "n.txt")));
  r.git("add", "-A"); r.git("commit", "-q", "-m", "n"); assert.match(r.run("convert").out, /new commit since ready/);
  r.env.MENDIX_AUTONOMOUS_RUN = "1"; assert.match(r.run("convert").out, /hands-off/);
});
test("back after a machine stopped mid-conversion clears its copy, and never touches what is in the app", (t) => {
  const r = rig(t, "works"), tmp = r.stopped();
  fs.writeFileSync(path.join(r.main, "App.mpr"), "11.12.6 my work"); fs.writeFileSync(path.join(r.main, "new.txt"), "mine");
  assert.match(r.run("convert").out, /cut off/); assert.match(r.run("ready", "--to", "11.17.0").out, /cut off/); assert.match(r.run("done").out, /cut off/);
  const b = r.run("back"); assert.equal(b.code, 0, b.out); assert.ok(!fs.existsSync(tmp)); assert.equal(r.git("worktree", "list").split("\n").length, 1);
  assert.equal(fs.readFileSync(path.join(r.main, "App.mpr"), "utf8"), "11.12.6 my work"); assert.ok(fs.existsSync(path.join(r.main, "new.txt"))); assert.equal(r.state(), null); assert.equal(r.version(), "11.12.6");
});
test("a conversion that is still running isn't cleared away", (t) => {
  const r = rig(t, "works"), tmp = r.stopped({ pid: process.pid, at: Date.now() });
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  assert.match(r.run("back").out, /still running/); assert.ok(fs.existsSync(tmp));
});
test("a switch cut off half way is set aside in git's stash, the user's work with it", (t) => {
  const r = rig(t, "works"); r.put({ switching: true, commit: r.head });
  fs.writeFileSync(path.join(r.main, "App.mpr"), "11.17.0"); fs.writeFileSync(path.join(r.main, "mine.txt"), "mine");
  const b = r.run("back"); assert.equal(b.code, 0, b.out); assert.match(b.out, /in git's stash/); r.asBefore(); assert.match(r.git("show", "stash@{0}^3:mine.txt"), /mine/);
});
test("cut off just after the switch, it is a finished conversion, and the setting follows the app", (t) => {
  const r = rig(t, "works"); assert.equal(r.run("convert").code, 0);
  r.put({ pid: 1, at: 1 }); fs.writeFileSync(r.settings, fs.readFileSync(r.settings, "utf8").replace("11.17.0", "11.12.6"));
  assert.equal(r.run("check").code, 0); assert.equal(r.version(), "11.17.0");
  const b = r.run("back"); assert.equal(b.code, 0, b.out); r.asBefore();
});
for (const [what, during, seen] of [
  ["switches branch", 'git("switch","-q","-c","other")', (r) => assert.equal(r.git("branch", "--show-current"), "other")],
  ["changes a file", 'fs.writeFileSync(path.join(MAIN,"mine.txt"),"x")', (r) => assert.ok(fs.existsSync(path.join(r.main, "mine.txt")))],
  ["commits", 'fs.writeFileSync(path.join(MAIN,"n.txt"),"x");git("add","-A");git("commit","-q","-m","n")', (r) => assert.equal(r.git("log", "-1", "--format=%s"), "n")],
]) test(`somebody who ${what} during the conversion stops it and keeps what they did`, (t) => {
  const r = rig(t, "works", during), c = r.run("convert");
  assert.equal(c.code, 2, c.out); assert.match(c.out, /changed in the meantime/); seen(r);
  assert.equal(r.git("branch", "--list", "upgrade/*"), ""); assert.equal(fs.readFileSync(path.join(r.main, "App.mpr"), "utf8"), "11.12.6"); assert.equal(r.version(), "11.12.6");
});
for (const mode of ["works", "dies"]) test(`an edit to the settings during a conversion that ${mode} stays`, (t) => {
  const r = rig(t, mode, 'const f=path.join(MAIN,"..",".claude","mendix-project.json");fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace("7999","7001"))'); r.run("convert");
  assert.match(fs.readFileSync(r.settings, "utf8"), /7001/); assert.equal(r.version(), mode === "works" ? "11.17.0" : "11.12.6");
});
test("a file git was told not to look at isn't written over", (t) => {
  const r = rig(t, "works"); r.git("update-index", "--assume-unchanged", "mprcontents/a.mxunit"); const f = path.join(r.main, "mprcontents", "a.mxunit"); fs.writeFileSync(f, "mine");
  const c = r.run("convert"); assert.equal(c.code, 2, c.out); assert.match(c.out, /told not to look at mprcontents\/a\.mxunit/); assert.equal(fs.readFileSync(f, "utf8"), "mine"); assert.equal(r.git("branch", "--show-current"), "main"); assert.equal(r.state().step, "ready");
});
test("a hook that fails after a switch doesn't lose the way", (t) => {
  const r = rig(t, "works"); fs.writeFileSync(path.join(r.main, ".git", "hooks", "post-checkout"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const c = r.run("convert"); assert.equal(c.code, 0, c.out); const b = r.run("back"); assert.equal(b.code, 0, b.out); r.asBefore();
});
test("a hook that refuses the commit leaves the app untouched", (t) => {
  const r = rig(t, "works"); fs.writeFileSync(path.join(r.main, ".git", "hooks", "pre-commit"), "#!/bin/sh\necho no >&2\nexit 1\n", { mode: 0o755 });
  assert.match(r.run("convert").out, /UNTOUCHED/); r.asBefore(); assert.equal(r.git("branch", "--list", "upgrade/*"), "");
});
test("git's leftover lock is named, and back works once it is gone", (t) => {
  const r = rig(t, "works"); r.run("convert"); const lock = path.join(r.main, ".git", "index.lock"); fs.writeFileSync(lock, "");
  assert.match(r.run("back").out, /delete .*index\.lock/); fs.rmSync(lock); const b = r.run("back"); assert.equal(b.code, 0, b.out); r.asBefore();
});
test("an unreadable note of the upgrade is said, not taken for none", (t) => {
  const r = rig(t, "works"); fs.writeFileSync(r.stateFile, "");
  for (const c of [["ready", "--to", "11.17.0"], ["convert"], ["back"], ["done"]]) assert.match(r.run(...c).out, /can't be read, so/);
});
test("squash-merged counts as merged, though the commit isn't there", (t) => {
  const r = rig(t, "works"); r.run("convert"); r.git("switch", "-q", "main"); r.git("merge", "-q", "--squash", "upgrade/studio-pro-11.17.0"); r.git("commit", "-q", "-m", "squashed");
  assert.match(r.run("back").out, /has the upgrade in it already/); assert.equal(r.version(), "11.17.0");
  const d = r.run("done"); assert.match(d.out, /main has the upgrade/); assert.equal(r.version(), "11.17.0");
});
test("done on the old branch, or with it gone, leaves the setting that fits the app", (t) => {
  const r = rig(t, "works"); r.run("convert"); r.git("switch", "-q", "main");
  assert.match(r.run("check").out, /switch to upgrade/); assert.match(r.run("page").out, /switch to upgrade/);
  const d = r.run("done"); assert.equal(d.code, 0, d.out); assert.match(d.out, /main doesn't have it yet/); assert.equal(r.version(), "11.12.6"); assert.equal(r.state(), null);
  const q = rig(t, "works"); q.run("convert"); q.git("branch", "-D", "main");
  assert.match(q.run("back").out, /main, is gone/); assert.equal(q.run("done").code, 0); assert.equal(q.version(), "11.17.0");
});
test("commits the server doesn't have aren't sent under the new branch's name", (t) => {
  const r = rig(t, "works"); fs.writeFileSync(path.join(r.main, "n.txt"), "x"); r.git("add", "-A"); r.git("commit", "-q", "-m", "mine"); const now = r.git("rev-parse", "HEAD");
  fs.writeFileSync(r.stateFile, JSON.stringify({ ...r.state(), head: now }));
  const c = r.run("convert"); assert.equal(c.code, 0, c.out); assert.match(c.out, /The server has the branch's name/);
  assert.equal(r.git("ls-remote", "origin", "refs/heads/upgrade/*").split(/\s/)[0], r.head);
});
test("back works after the main line moved on, and says where it is", (t) => {
  const r = rig(t, "works"); assert.equal(r.run("convert").code, 0);
  r.git("switch", "-q", "main"); fs.writeFileSync(path.join(r.main, "n.txt"), "x"); r.git("add", "-A"); r.git("commit", "-q", "-m", "n"); r.git("switch", "-q", "upgrade/studio-pro-11.17.0");
  const b = r.run("back"); assert.equal(b.code, 0, b.out); assert.doesNotMatch(b.out, /the commit from before/); assert.equal(r.git("branch", "--show-current"), "main"); assert.equal(r.version(), "11.12.6"); assert.equal(r.state(), null);
});
test("once merged, back refuses and leaves the setting; done ends it", (t) => {
  const r = rig(t, "works"); assert.equal(r.run("convert").code, 0);
  r.git("switch", "-q", "main"); r.git("merge", "-q", "upgrade/studio-pro-11.17.0");
  assert.match(r.run("back").out, /has the upgrade in it already/); assert.equal(r.version(), "11.17.0");
  assert.match(r.run("ready", "--to", "11.18.0").out, /done if it is finished/);
  const d = r.run("done"); assert.equal(d.code, 0, d.out); assert.match(d.out, /main has the upgrade/); assert.equal(r.state(), null); assert.equal(r.version(), "11.17.0");
});
test("back stops at a save Studio Pro never finished", (t) => {
  const r = rig(t, "works"); r.run("convert"); const j = path.join(r.main, "mprcontents", "mprjournal_5"); fs.writeFileSync(j, "x");
  assert.match(r.run("back").out, /stopped while saving/); assert.ok(fs.existsSync(j));
});
test("files git was told not to mention still count as uncommitted", (t) => {
  const r = rig(t, "dies"); r.git("config", "status.showUntrackedFiles", "no"); fs.writeFileSync(path.join(r.main, "mine.txt"), "x");
  assert.match(r.run("convert").out, /uncommitted/); assert.ok(fs.existsSync(path.join(r.main, "mine.txt")));
});
test("an upgrade branch another machine pushed is noticed, by ready and by convert", (t) => {
  const r = rig(t, "works"); r.git("push", "-q", "origin", "main:refs/heads/upgrade/studio-pro-11.17.0"); r.git("fetch", "-q");
  assert.match(r.run("ready", "--to", "11.17.0").out, /already there \(on the server\)/);
  assert.match(r.run("convert").out, /already there \(on the server\)/); r.asBefore();
});
test("with no server to reach, the conversion stands and says what is still to do", (t) => {
  const r = rig(t, "works"); r.git("remote", "set-url", "origin", path.join(r.d, "gone.git"));
  const c = r.run("convert"); assert.equal(c.code, 0, c.out); assert.match(c.out, /BUT .*git push origin \w+:refs\/heads\/upgrade/);
  assert.match(r.run("back").out, /is kept on this machine/); r.asBefore();
});
// a program that has the file open and lets nobody replace it, as an editor or a virus scanner can
async function hold(t, file, share = "Read") {
  const p = spawn("powershell", ["-NoProfile", "-Command", `$f=[IO.File]::Open('${file}','Open','Read','${share}'); 'held'; [Console]::In.ReadLine(); $f.Close()`], { stdio: ["pipe", "pipe", "ignore"] });
  t.after(() => p.kill()); await new Promise((ok) => p.stdout.once("data", ok));
  return () => new Promise((ok) => { p.once("exit", ok); p.stdin.end("\n"); });
}
for (const share of ["Read", "None"]) test(`a file another program holds (sharing: ${share}) during the switch is named, and put right once it is free`, { skip: process.platform !== "win32" }, async (t) => {
  const r = rig(t, "works"), f = path.join(r.main, "mprcontents", "a.mxunit"), text = () => fs.readFileSync(f, "utf8"), rest = () => new Promise((ok) => setTimeout(ok, 1500)); await rest(); r.git("update-index", "--refresh");
  let free = await hold(t, f, share); const c = r.run("convert"); assert.equal(c.code, 1, c.out); assert.match(c.out, /1 file\(s\) are held open/); assert.equal(r.version(), "11.17.0");
  await free(); assert.equal(text(), "old"); assert.equal(r.run("check").code, 0); assert.equal(text(), "new"); assert.equal(r.git("status", "--porcelain"), "");
  await rest(); r.git("update-index", "--refresh"); free = await hold(t, f, share); const b = r.run("back"); assert.equal(b.code, 2, b.out); assert.match(b.out, /held open/);
  assert.match(r.run("back").out, /held open/, "said again, not taken for done"); assert.ok(r.state());
  await free(); const e = r.run("back"); assert.equal(e.code, 0, e.out); r.asBefore();
});
test("a merge on the server counts, though this machine hasn't pulled it", (t) => {
  const r = rig(t, "works"); r.run("convert"); r.git("push", "-q", "origin", "upgrade/studio-pro-11.17.0:main");
  assert.match(r.run("back").out, /main on the server has the upgrade/); assert.equal(r.git("branch", "--show-current"), "upgrade/studio-pro-11.17.0");
  const out = path.join(r.d, "p.html"); r.run("page", "--out", out); assert.match(fs.readFileSync(out, "utf8"), /Merged into main/);
  assert.match(r.run("done").out, /main on the server has the upgrade; .*pull it/);
});
test("a branch deleted on the server doesn't stand in the way, whatever the last fetch noted", (t) => {
  const r = rig(t, "works"); r.git("push", "-q", "origin", "main:refs/heads/upgrade/studio-pro-11.17.0"); r.git("fetch", "-q");
  execFileSync("git", ["-C", path.join(r.d, "server.git"), "branch", "-D", "upgrade/studio-pro-11.17.0"]);
  const c = r.run("convert"); assert.equal(c.code, 0, c.out);
});
test("a branch that tracks one on this machine doesn't send its commits either", (t) => {
  const r = rig(t, "works"); fs.writeFileSync(path.join(r.main, "n.txt"), "x"); r.git("add", "-A"); r.git("commit", "-q", "-m", "private"); r.git("switch", "-q", "-c", "feat", "--track", "main");
  fs.writeFileSync(r.stateFile, JSON.stringify({ ...r.state(), head: r.git("rev-parse", "HEAD") })); r.run("convert");
  assert.equal(r.git("ls-remote", "origin", "refs/heads/upgrade/*").split(/\s/)[0], r.head);
});
test("the branch's name goes up later when it couldn't at first, and back says what is left of the branch", (t) => {
  const r = rig(t, "works"), url = r.git("remote", "get-url", "origin"); r.git("remote", "set-url", "origin", "nowhere.git"); r.run("convert"); r.git("remote", "set-url", "origin", url);
  assert.match(r.run("check").out, /The server has the branch's name/); assert.match(r.git("ls-remote", "origin"), /upgrade/);
  r.git("switch", "-q", "main"); r.git("branch", "-D", "upgrade/studio-pro-11.17.0"); r.git("push", "-q", "origin", "--delete", "upgrade/studio-pro-11.17.0");
  fs.writeFileSync(path.join(r.main, "mine.txt"), "x"); const b = r.run("back"); assert.match(b.out, /is gone/); assert.match(b.out, /1 uncommitted change/); assert.equal(b.code, 0, b.out);
});
test("opened waits for the file Studio Pro writes some seconds after loading", async (t) => {
  const r = rig(t, "works"); r.run("convert"); fs.writeFileSync(path.join(r.main, "App.mpr.lock"), JSON.stringify({ ProcessId: process.pid }));
  const p = spawn(process.execPath, [SCRIPT, "opened"], { cwd: r.d, env: r.env }); let out = ""; p.stdout.on("data", (x) => (out += x));
  setTimeout(() => fs.writeFileSync(path.join(r.main, "sbom.json"), "{}"), 5000);
  const code = await new Promise((ok) => p.once("exit", ok)); assert.equal(code, 0, out); assert.match(out, /committed 1 file/); assert.match(out, /^OFFER    the first run .*If Josh wants them.*generated-files\.mjs look before that run, commit after it/m); assert.equal(r.git("status", "--porcelain"), "");
});
test("what a cut-off way back set aside is said at once, even when back then stops", (t) => {
  const r = rig(t, "works"); r.run("convert"); fs.writeFileSync(r.stateFile, JSON.stringify({ ...r.state(), leaving: true })); fs.writeFileSync(path.join(r.main, "work.txt"), "x");
  const j = path.join(r.main, "mprcontents", "mprjournal_5"); fs.writeFileSync(j, "x"); const b = r.run("back"); assert.equal(b.code, 2); assert.match(b.out, /in git's stash/); assert.match(b.out, /stopped while saving/);
  fs.writeFileSync(path.join(r.main, "work.txt"), "later"); assert.match(r.run("back").out, /uncommitted changes \(work.txt\)/, "later work is refused, not set aside");
});
test("main with the upgrade and a newer patch has the upgrade", (t) => {
  const r = rig(t, "works"); r.run("convert"); r.git("switch", "-q", "main"); r.git("merge", "-q", "upgrade/studio-pro-11.17.0"); fs.writeFileSync(path.join(r.main, "App.mpr"), "11.17.1"); r.git("commit", "-q", "-am", "patch");
  assert.match(r.run("back").out, /has the upgrade in it already/); assert.match(r.run("done").out, /main has the upgrade/);
});
test("a branch deleted on the server isn't taken for commits it has", (t) => {
  const r = rig(t, "works"); r.git("switch", "-q", "-c", "feat"); fs.writeFileSync(path.join(r.main, "n.txt"), "x"); r.git("add", "-A"); r.git("commit", "-q", "-m", "f"); r.git("push", "-q", "-u", "origin", "feat");
  execFileSync("git", ["-C", path.join(r.d, "server.git"), "branch", "-D", "feat"]); fs.writeFileSync(r.stateFile, JSON.stringify({ ...r.state(), head: r.git("rev-parse", "HEAD") }));
  r.run("convert"); assert.equal(r.git("ls-remote", "origin", "refs/heads/upgrade/*").split(/\s/)[0], r.head);
});
