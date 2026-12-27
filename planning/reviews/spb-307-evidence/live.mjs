// SPB-307, live: starts of the app in a session a person drives (no MENDIX_AUTONOMOUS_RUN), on a test app whose generated files
// are out of date; then start.mjs and merge.mjs on what those starts left. node live.mjs <version>
import fs from "node:fs"; import path from "node:path"; import assert from "node:assert/strict"; import { pathToFileURL } from "node:url";
const ROOT = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-314-generated-files";
const { Session, AUTO, wait } = await import(pathToFileURL(`${ROOT}/planning/tools/prove-version/session.mjs`));
const { copyClient } = await import(pathToFileURL(`${ROOT}/planning/tools/copy-client.mjs`));
const v = process.argv[2], s = new Session(v), t0 = Date.now(); delete s.env.MENDIX_AUTONOMOUS_RUN;
const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${m}`);
const mine = path.join(s.ws, "running"); fs.writeFileSync(mine, String(process.pid), { flag: "wx" }); process.on("exit", () => fs.rmSync(mine, { force: true }));
const base = s.baseline(), stateFile = path.join(s.ws, "baseline.json"); fs.writeFileSync(stateFile, JSON.stringify(base));
const port = s.port + 400, state = path.join(s.ws, ".claude/state/autonomous"), WAIT = "javascriptsource/nanoflowcommons/actions/Wait.js";
const run = (f, args, dir = AUTO) => { const r = f.endsWith(".ps1") ? s.ps(path.join(dir, f), args) : s.node(path.join(dir, f), args, { timeout: 900 }); say(`${f} ${args.join(" ")} -> exit ${r.status}\n      ${r.out.replace(/\n/g, "\n      ")}`); return r; };
const reopen = async () => { const r = await s.launch(["-App", s.app]); assert.equal(r.status, 0, r.out); await s.connect(); s.model = copyClient(s.app); };
const box = () => s.ps(path.join(import.meta.dirname, "close-box.ps1"), ["-Mpr", s.mpr]).out;
const app = (action) => { for (let i = 0; ; i++) { const r = run("run-app.ps1", ["-Action", action, "-Port", String(port), "-TimeoutSec", "400"]); if (r.status === 0) return r; if (action === "stop" && /communicating with the debugger/.test(r.out) && i < 2) { say(box()); continue; } if (i > 7 || !/couldn't bring Studio Pro to the front(?!.*already been pressed)/.test(r.out)) assert.fail(r.out); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15000); } };
const changed = () => s.git("status", "--porcelain", "-uall").split("\n").filter(Boolean), source = () => changed().filter((l) => /source\//.test(l)).length;
let bad = 0;
try {
  await s.open(); const st = await s.model.get((await s.model.list("Settings$ProjectSettings"))[0].$ID), c = st.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings").configurations.find((x) => x.name === "Default");
  await s.model.ops(st.$ID, [["runtimePortNumber", port], ["adminPortNumber", port + 100], ["applicationRootUrl", `http://localhost:${port}/`]].map(([propertyName, value]) => ({ type: "setProperty", unitId: st.$ID, targetId: c.$ID, propertyName, value })));
  await wait(8); s.close(); s.git("add", "-A"); s.git("commit", "-q", "-m", "Ready (SPB-307)"); s.git("push", "-q", "origin", `HEAD:refs/heads/${base.branch}`);
  say("==== a start in a person's session, then start.mjs with Studio Pro open");
  await reopen(); app("start"); app("stop"); const n = source(); say(`${n} source files rewritten; all changes: ${changed().length}`); assert.ok(n > 0); assert.equal(changed().length, n);
  let r = run("start.mjs", ["SPB307-A"]); assert.equal(r.status, 0); assert.ok(r.out.includes(`${n} generated file(s) an earlier start of the app rewrote stay as they are`)); assert.equal(source(), n);
  s.env.MENDIX_AUTONOMOUS_RUN = "SPB307-A"; r = run("set-aside.mjs", []); delete s.env.MENDIX_AUTONOMOUS_RUN; assert.match(r.out, new RegExp(`^NOT THE TICKET'S ${n} generated`));
  app("start"); app("stop"); assert.equal(source(), n, "and the app still starts in that Studio Pro");
  say("==== Studio Pro closed: a person's edit in one of them stops start.mjs --branch; without it, they are put back");
  s.close(); const f = path.join(s.dir, WAIT), was = fs.readFileSync(f, "utf8"); fs.writeFileSync(f, was.replace("if (delay == null) {", "if (delay == null || Number(delay) < 0) { // a person's")); assert.notEqual(fs.readFileSync(f, "utf8"), was);
  r = run("start.mjs", ["SPB307-B", "--branch"]); assert.equal(r.status, 1); assert.match(r.out, /1 are action files that may be somebody's edit/); assert.match(fs.readFileSync(f, "utf8"), /a person's/); assert.equal(source(), n);
  s.git("add", WAIT); fs.writeFileSync(f, was); const staged = s.git("diff", "--cached"); assert.match(staged, /a person's/);
  r = run("start.mjs", ["SPB307-B", "--branch"]); assert.equal(r.status, 1); assert.equal(s.git("diff", "--cached"), staged, "a staged edit stays staged"); assert.equal(source(), n); s.git("restore", "--staged", WAIT); assert.equal(fs.readFileSync(f, "utf8"), was);
  r = run("start.mjs", ["SPB307-B", "--branch"]); assert.equal(r.status, 0); assert.ok(r.out.includes(`put back ${n} generated file(s)`)); assert.equal(changed().length, 0); assert.equal(s.git("symbolic-ref", "--short", "HEAD"), "ticket/SPB307-B");
  say(`copies kept: ${fs.readdirSync(path.join(state, "session-set-aside"), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length}`);
  say("==== merge.mjs, on main, after a start in a person's session");
  const put = (name) => { fs.writeFileSync(path.join(s.dir, name), "SPB-307\n"); s.git("add", name); s.git("commit", "-q", "-m", name); };
  put("spb307-ticket.txt"); s.git("push", "-q", "origin", "HEAD:refs/heads/ticket/SPB307-B"); s.git("switch", "-q", "main"); put("spb307-main.txt"); s.git("push", "-q", "origin", "main");
  fs.writeFileSync(path.join(state, "tickets", "SPB307-B-gates.json"), JSON.stringify({ version: 3, "code-reviewer": "green", "qa-tester": "green" }));
  await reopen(); app("start"); app("stop"); say(`${source()} source files rewritten; all changes: ${changed().length}`); assert.equal(source(), n);
  const dir = path.join(s.vcSuite(), "skills/autonomous/scripts"), done = s.watch(); try { r = run("merge.mjs", ["SPB307-B"], dir); } finally { say(`sign-in boxes declined by the watcher: ${done()}`); }
  say(`left in the checkout: ${changed().join(", ") || "nothing"}; main: ${s.git("log", "-1", "--format=%h %s (parents %p)", "main")}`); assert.ok(r.out.includes(`put back ${n} generated file(s)`)); assert.equal(r.status, 0); assert.match(r.out, /MERGED into main.*close it and open it again before the app is started/);
  s.close(); await reopen(); app("start"); say(`after the merge, in a new Studio Pro: ${source()} source files rewritten`); app("stop"); say(`PASS ${v}`);
} catch (e) { bad = 1; say(`STOPPED ${e.stack}`); }
finally {
  delete s.env.MENDIX_AUTONOMOUS_RUN;
  if (s.isOpen()) say(`last stop: ${s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(port)]).out.split("\n").at(-1)}`);
  if (s.isOpen()) say(box());
  s.close(); say(await s.restore(base)); s.portBack(); fs.rmSync(stateFile); fs.rmSync(state, { recursive: true, force: true });
}
process.exit(bad);
