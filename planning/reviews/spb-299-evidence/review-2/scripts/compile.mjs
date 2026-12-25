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
  await reopen(); const call = (args) => run("mcp-call.mjs", [String(s.port), "compile_java", JSON.stringify(args)]);
  say(`opened: ${source()} source files changed`); for (const a of [{}]) call(a); say(`after compile_java: ${source()} source files changed`);
  await wait(10); say(`10 s later: ${source()}`); say(s.git("status", "--porcelain", "-uall"));
} catch (e) { bad = 1; say(`STOPPED ${e.stack}`); }
finally {
  unhook(); delete s.env.MENDIX_AUTONOMOUS_RUN;
  if (s.isOpen()) say(`last stop: ${s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(port)]).out.split("\n").at(-1)}`);
  if (s.isOpen()) say(s.ps(path.join(import.meta.dirname, "close-failed-build.ps1"), ["-Mpr", s.mpr]).out);
  s.close(); say(await s.restore(base)); s.portBack(); fs.rmSync(stateFile); fs.writeFileSync(settingsFile, settings);
  for (const d of ["work", ".claude/state/autonomous"]) fs.rmSync(path.join(s.ws, d), { recursive: true, force: true });
}
process.exit(bad);
