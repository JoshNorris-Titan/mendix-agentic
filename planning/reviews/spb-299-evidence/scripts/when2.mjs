// When does Studio Pro rewrite generated action files, and does its own commit write them again? node when.mjs <version>
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process"; import { pathToFileURL } from "node:url";
const ROOT = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/agent-a3d62cac43ed38b69";
const { Session, AUTO, wait } = await import(pathToFileURL(`${ROOT}/planning/tools/prove-version/session.mjs`));
const { Writer } = await import(pathToFileURL(`${ROOT}/planning/tools/prove-version/writer.mjs`));
const { open: openVc } = await import(pathToFileURL(`${ROOT}/plugins/mendix-agentic/lib/vc-connection.mjs`));
const v = process.argv[2], s = new Session(v), t0 = Date.now();
const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s ${m}`);
const mine = path.join(s.ws, "running"); fs.writeFileSync(mine, String(process.pid), { flag: "wx" }); process.on("exit", () => fs.rmSync(mine, { force: true }));
const base = s.baseline(), stateFile = path.join(s.ws, "baseline.json"); fs.writeFileSync(stateFile, JSON.stringify(base));
const changed = () => execFileSync("git", ["-C", s.dir, "status", "--porcelain", "-uall"], { encoding: "utf8" }).split("\n").filter(Boolean);
const look = (m) => { const c = changed(), src = c.filter((l) => /(java|javascript)source\//.test(l)); say(`${m}: ${src.length} source files changed; others: ${c.filter((l) => !src.includes(l)).map((l) => l.trim()).join(", ") || "none"}`); return src.map((l) => l.slice(3).trim()); };
const back = (fl) => { if (fl.length) s.git("restore", "--source=HEAD", "--staged", "--worktree", "--", ...fl); };
const port = s.port + 400;
const run = (a) => { const r = s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", a, "-Port", String(port), "-TimeoutSec", "400"]); say(`run-app ${a}: ${r.out.split("\n").at(-1)}`); if (r.status !== 0) throw new Error(r.out); };
try {
  say(`opened in ${await s.open()} s`); await wait(10); look("after opening");
  const st = await s.model.get((await s.model.list("Settings$ProjectSettings"))[0].$ID), conf = st.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings").configurations.find((c) => c.name === "Default");
  await s.model.ops(st.$ID, [["runtimePortNumber", port], ["adminPortNumber", port + 100], ["applicationRootUrl", `http://localhost:${port}/`]].map(([propertyName, value]) => ({ type: "setProperty", unitId: st.$ID, targetId: conf.$ID, propertyName, value })));
  await wait(8); look("after a model change, not run");
  const commit = async (m) => {
    const before = s.git("rev-parse", "HEAD"), vc = await openVc(s.port, { mpr: s.mpr }); let said;
    if (vc) { const done = s.watch(); try { said = (await vc.commit(m)).text + " | " + (await vc.push()).text; } finally { say(`sign-in boxes declined: ${done()}`); } }
    else said = s.ps(path.join(s.vcSuite(), "skills/autonomous/scripts/sp-commit.ps1"), ["-App", s.app, "-Message", m]).out;
    say(`${vc ? "connection" : "window"} commit "${m}": ${said}`);
    say(`commit made: ${s.git("rev-parse", "HEAD") !== before}; it holds: ${s.git("show", "--name-status", "--format=", "HEAD").replace(/\n/g, ", ").slice(0, 700)}`); look("after the commit");
  };
  run("start"); let f = look("after the first start"); run("stop"); s.close(); look("closed"); back(f); look("put back while closed");
  say(`opened again in ${await s.open()} s`); await wait(10); look("after opening again"); await commit("A: put back while closed, then opened");
  run("start"); f = look("started in the same Studio Pro, after its commit"); run("stop");
  await new Writer(s).documentation("Microflows$Microflow", "MyFirstModule.SUB_Order_Target", "B"); await wait(8);
  back(f); look("put back while open, committing straight away"); await commit("B: put back while Studio Pro, which built them, is open");
  s.close(); look("closed"); say(`opened again in ${await s.open()} s`); run("start"); back(look("started in a new Studio Pro")); run("stop");
} catch (e) { say(`STOPPED ${e.stack}`); process.exitCode = 1; }
finally {
  if (s.isOpen()) { const r = s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(port)]); say(`last stop: ${r.out.split("\n").at(-1)}`); }
  if (s.isOpen()) say(s.ps(path.join(import.meta.dirname, "close-failed-build.ps1"), ["-Mpr", s.mpr]).out);
  s.close(); say(s.restore(base)); s.portBack(); fs.rmSync(stateFile);
}
