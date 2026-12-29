// SPB-299, live: the run's own scripts on a test app whose generated files are out of date. The ticket changes the code of one of
// those files and the definition of another; then commit.mjs, by git and through Studio Pro. node live.mjs <version> [git|studio-pro ...]
import fs from "node:fs"; import path from "node:path"; import assert from "node:assert/strict"; import { spawnSync } from "node:child_process"; import { pathToFileURL } from "node:url";
const ROOT = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a3d62cac43ed38b69";
const { Session, AUTO, wait } = await import(pathToFileURL(`${ROOT}/planning/tools/prove-version/session.mjs`));
const { copyClient } = await import(pathToFileURL(`${ROOT}/planning/tools/copy-client.mjs`));
const [v, ...only] = process.argv.slice(2), routes = only.length ? only : ["git", "studio-pro"], s = new Session(v), t0 = Date.now();
const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${m}`);
const mine = path.join(s.ws, "running"); fs.writeFileSync(mine, String(process.pid), { flag: "wx" }); process.on("exit", () => fs.rmSync(mine, { force: true }));
const settingsFile = path.join(s.ws, ".claude", "mendix-project.json"), settings = fs.readFileSync(settingsFile, "utf8"); fs.writeFileSync(settingsFile, JSON.stringify({ ...JSON.parse(settings), tests: { unit: false } }, null, 1));
const base = s.baseline(), stateFile = path.join(s.ws, "baseline.json"); fs.writeFileSync(stateFile, JSON.stringify(base));
const port = s.port + 400, WAIT = "javascriptsource/nanoflowcommons/actions/Wait.js", DIST = "javascriptsource/nanoflowcommons/actions/GetStraightLineDistance.js", HIDE = "javascriptsource/nanoflowcommons/actions/HideProgress.js";
const run = (f, args, dir = AUTO) => { const r = f.endsWith(".ps1") ? s.ps(path.join(dir, f), args) : s.node(path.join(dir, f), args, { timeout: 900 }); say(`${f} ${args.join(" ")} -> exit ${r.status}\n      ${r.out.replace(/\n/g, "\n      ")}`); return r; };
const must = (...a) => { const r = run(...a); assert.equal(r.status, 0, r.out); return r; };
const reopen = async () => { const r = await s.launch(["-App", s.app]); assert.equal(r.status, 0, r.out); await s.connect(); s.model = copyClient(s.app); };
// another agent's test window in front: nothing was pressed, so it is tried again, as a session would
const app = (action) => { for (let i = 0; ; i++) { const r = run("run-app.ps1", ["-Action", action, "-Port", String(port), "-TimeoutSec", "400"]); if (r.status === 0) return r; if (i > 7 || !/couldn't bring Studio Pro to the front(?!.*already been pressed)/.test(r.out)) assert.fail(r.out); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15000); } };
const source = () => s.git("status", "--porcelain", "-uall").split("\n").filter((l) => /source\//.test(l)).length;
const set = async (type, name, pairs) => { const u = (await s.model.list(type)).find((x) => !name || x.$QualifiedName === name), d = await s.model.get(u.$ID); return s.model.ops(d.$ID, pairs(d).map(([targetId, propertyName, value]) => ({ type: "setProperty", unitId: d.$ID, targetId, propertyName, value }))); };
let bad = 0, unhook = () => {};
try {
  for (const via of routes) {
    const T = `SPB299-${via}-${v.replace(/\./g, "")}`; say(`==== ${v}, commit through ${via}`);
    await s.open(); await set("Settings$ProjectSettings", null, (d) => { const c = d.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings").configurations.find((x) => x.name === "Default"); return [[c.$ID, "runtimePortNumber", port], [c.$ID, "adminPortNumber", port + 100], [c.$ID, "applicationRootUrl", `http://localhost:${port}/`]]; });
    await wait(8); s.close(); s.git("add", "-A"); s.git("commit", "-q", "-m", "Ready (SPB-299)"); s.git("push", "-q", "origin", `HEAD:refs/heads/${base.branch}`);
    fs.mkdirSync(path.join(s.ws, "work/plans"), { recursive: true }); fs.writeFileSync(path.join(s.ws, "work/plans", `${T}.md`), `# ${T} — Two actions changed\n`);
    must("start.mjs", [T, "--branch"]); const from = s.git("rev-parse", "HEAD");
    must(path.join(import.meta.dirname, "approve.mjs"), [pathToFileURL(path.join(AUTO, "approvals.mjs")).href, T], "");
    s.env.MENDIX_AUTONOMOUS_RUN = T;
    await reopen(); app("start"); assert.equal(source(), 50); app("stop");
    const all = must("set-aside.mjs", []).out; assert.match(all, /^NOT THE TICKET'S 50 generated/); assert.match(all, /NOT IN THE STARTED APP, in 3 file[^]*GetStraightLineDistance\.js: .*unit = "KILOMETER"/); assert.doesNotMatch(all, /note:|LOST/);
    // the ticket: code in one of the 50, the definition of another
    const f = path.join(s.dir, WAIT), was = fs.readFileSync(f, "utf8"); fs.writeFileSync(f, was.replace("if (delay == null) {", "if (delay == null || Number(delay) < 0) { // SPB-299 ticket")); assert.notEqual(fs.readFileSync(f, "utf8"), was);
    // ... and a line outside the marks taken out of a third
    const h = path.join(s.dir, HIDE), had = fs.readFileSync(h, "utf8"), less = had.replace(/import \{ Big \} from "big\.js";\r?\n/, ""); assert.notEqual(less, had); fs.writeFileSync(h, less);
    await set("JavaScriptActions$JavaScriptAction", "NanoflowCommons.GetStraightLineDistance", (d) => [[d.$ID, "documentation", "SPB-299: the ticket's new description"]]); await wait(8);
    app("start"); assert.equal(source(), 50); app("stop"); const two = must("set-aside.mjs", []).out; assert.match(two, /^NOT THE TICKET'S 47 generated/); assert.match(two, /LOST OUTSIDE THE MARKS[^]*GetStraightLineDistance\.js: .*unit = "KILOMETER"/); assert.equal(fs.readFileSync(h, "utf8"), less);
    must("gate-result.mjs", ["code-reviewer", "green"]); app("start"); app("stop"); must("close-app.ps1", []); must("gate-result.mjs", ["qa-tester", "green"]);
    // the server refuses the first push; commit.mjs run again pushes that commit
    // (a lock on the branch: Studio Pro pushes to a folder without running its hooks)
    const hook = path.join(s.git("remote", "get-url", "origin"), "refs/heads/ticket", `${T}.lock`); assert.ok(!fs.existsSync(hook)); fs.mkdirSync(path.dirname(hook), { recursive: true }); fs.writeFileSync(hook, ""); unhook = () => fs.rmSync(hook, { force: true });
    if (via !== "git") await reopen(); const dir = via === "git" ? AUTO : path.join(s.vcSuite(), "skills/autonomous/scripts"), done = via === "git" ? null : s.watch(); let c, c1;
    try { c1 = run("commit.mjs", ["--via", via], dir); unhook(); assert.equal(c1.status, 1); assert.match(c1.out, /it pushes that commit and makes no other|which only pushes that commit/); assert.match(c1.out, /SET ASIDE 47 generated/); c = run("commit.mjs", ["--via", via], dir); } finally { unhook(); if (done) say(`sign-in boxes declined by the watcher: ${done()}`); }
    assert.match(c.out, /an earlier try's commit, pushed now/);
    const files = s.git("diff", "--name-status", from, "HEAD").split("\n"); say(`the commit holds:\n      ${files.join("\n      ")}`); const st = s.git("status", "--porcelain", "-uall"); say(`left in the checkout: ${st || "nothing"}`); say(`.gitignore: ${s.git("diff", from, "HEAD", "--", ".gitignore").split("\n").filter((l) => /^[+-]/.test(l)).join(" | ") || "unchanged"}`);
    assert.equal(c.status, 0, c.out); assert.match(c.out, /SET ASIDE 47 generated/); assert.deepEqual(files.filter((l) => /source\//.test(l)), [`M\t${DIST}`, `M\t${HIDE}`, `M\t${WAIT}`]); assert.equal(s.git("rev-list", "--count", `${from}..HEAD`), "1");
    assert.match(s.git("show", `HEAD:${WAIT}`), /SPB-299 ticket/); assert.match(s.git("show", `HEAD:${DIST}`), /SPB-299: the ticket's new description/); assert.doesNotMatch(s.git("show", `HEAD:${HIDE}`), /big\.js/); assert.equal(st, "");
    assert.equal(s.git("ls-remote", "origin", `refs/heads/ticket/${T}`).split(/\s/)[0], s.git("rev-parse", "HEAD"));
    const kept = path.join(s.ws, ".claude/state/autonomous/tickets", `${T}-set-aside`); say(`copies kept: ${fs.readdirSync(kept, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length} in ${kept}`);
    // the next run on the app: a new Studio Pro writes them again, and the app starts
    if (s.isOpen()) s.close(); await reopen(); app("start"); say(`after the commit, in a new Studio Pro: ${source()} source files rewritten`); app("stop");
    say(`PASS ${v} ${via}`); delete s.env.MENDIX_AUTONOMOUS_RUN; s.close(); say(await s.restore(base));
  }
} catch (e) { bad = 1; say(`STOPPED ${e.stack}`); }
finally {
  unhook(); delete s.env.MENDIX_AUTONOMOUS_RUN;
  if (s.isOpen()) say(`last stop: ${s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(port)]).out.split("\n").at(-1)}`);
  if (s.isOpen()) say(s.ps(path.join(import.meta.dirname, "close-failed-build.ps1"), ["-Mpr", s.mpr]).out);
  s.close(); say(await s.restore(base)); s.portBack(); fs.rmSync(stateFile); fs.writeFileSync(settingsFile, settings);
  for (const d of ["work", ".claude/state/autonomous"]) fs.rmSync(path.join(s.ws, d), { recursive: true, force: true });
}
process.exit(bad);
