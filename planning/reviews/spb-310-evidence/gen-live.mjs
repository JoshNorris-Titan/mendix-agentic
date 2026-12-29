// SPB-310: generated-files.mjs on a real app: opened anew, look, first start, commit; then a second open, look, start, commit (nothing left to do but what was left)
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
const ROOT = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-310-upgrade-tests";
const { Session, AUTO, SUITE, wait } = await import(pathToFileURL(`${ROOT}/planning/tools/prove-version/session.mjs`));
const v = process.argv[2], s = new Session(v), t0 = Date.now();
const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${m}`);
const mine = path.join(s.ws, "running"); fs.writeFileSync(mine, String(process.pid), { flag: "wx" }); process.on("exit", () => fs.rmSync(mine, { force: true }));
const base = s.baseline(), stateFile = path.join(s.ws, "baseline.json"); fs.writeFileSync(stateFile, JSON.stringify(base));
const changed = (m) => { const c = s.git("status", "--porcelain", "-uall").split("\n").filter(Boolean); say(`${m}: ${c.length} changed: ${c.map((l) => l.trim()).slice(0, 6).join(", ")}`); return c; };
const port = s.port + 400;
const run = (a) => { const r = s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", a, "-Port", String(port), "-TimeoutSec", "400"]); say(`run-app ${a}: ${r.out.split("\n").at(-1)}`); if (r.status !== 0) throw new Error(r.out); };
const gen = (cmd) => { const r = s.node(path.join(SUITE, "skills/upgrade-studio-pro/scripts/generated-files.mjs"), [cmd]); say(`generated-files ${cmd} -> exit ${r.status}\n${r.out}`); return r; };
const model = async () => { const st = await s.model.get((await s.model.list("Settings$ProjectSettings"))[0].$ID), conf = st.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings").configurations.find((c) => c.name === "Default");
  await s.model.ops(st.$ID, [["runtimePortNumber", port], ["adminPortNumber", port + 100], ["applicationRootUrl", `http://localhost:${port}/`]].map(([propertyName, value]) => ({ type: "setProperty", unitId: st.$ID, targetId: conf.$ID, propertyName, value }))); };
try {
  say(`opened in ${await s.open()} s`); await model(); await wait(15); changed("a port of its own");
  gen("look"); s.git("add", "-A"); s.git("commit", "-q", "-m", "a port for the proof"); changed("committed");
  gen("look"); run("start"); changed("after the first start"); gen("commit"); changed("after the commit");
  say(`the commit: ${s.git("show", "--stat=120", "--format=%s", "HEAD").split("\n").filter((l, i, a) => i < 3 || i > a.length - 3).join(" / ")}`); run("stop");
  s.close(); say(`opened again in ${await s.open()} s`); s.git("stash", "-q", "-u"); gen("look"); run("start"); changed("after a start of a newly opened Studio Pro"); gen("commit"); run("stop");
} catch (e) { say(`STOPPED ${e.stack}`); process.exitCode = 1; }
finally {
  if (s.isOpen()) { const r = s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(port)]); say(`last stop: ${r.out.split("\n").at(-1)}`); }
  s.close(); try { s.git("stash", "drop", "-q"); } catch {} say(await s.restore(base)); s.portBack(); fs.rmSync(stateFile);
}
