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
const changed = () => s.git("status", "--porcelain", "-uall").split("\n").filter(Boolean);
const look = (m) => { const c = changed(), src = c.filter((l) => /(java|javascript)source\//.test(l)); say(`${m}: ${src.length} source files changed; others: ${c.filter((l) => !src.includes(l)).map((l) => l.trim()).join(", ") || "none"}`); return src.map((l) => l.slice(3).trim()); };
const back = (fl) => { if (fl.length) s.git("restore", "--source=HEAD", "--staged", "--worktree", "--", ...fl); };
const port = s.port + 400;
const run = (a) => { const r = s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", a, "-Port", String(port), "-TimeoutSec", "400"]); say(`run-app ${a}: ${r.out.split("\n").at(-1)}`); if (r.status !== 0) throw new Error(r.out); };
try {
  say(`opened in ${await s.open()} s`); await wait(10); look("after opening");
  const st = await s.model.get((await s.model.list("Settings$ProjectSettings"))[0].$ID), conf = st.settingsParts.find((x) => x.$Type === "Settings$ConfigurationSettings").configurations.find((c) => c.name === "Default");
  await s.model.ops(st.$ID, [["runtimePortNumber", port], ["adminPortNumber", port + 100], ["applicationRootUrl", `http://localhost:${port}/`]].map(([propertyName, value]) => ({ type: "setProperty", unitId: st.$ID, targetId: conf.$ID, propertyName, value })));
  await wait(8); look("after a model change, not run");
  run("start"); let f = look("after the first start"); fs.writeFileSync(path.join(import.meta.dirname, `list-${v}.txt`), f.join("\n"));
  back(f); look("put back while the app runs"); await wait(20); look("20 s later");
  run("stop"); f = look("after stop"); back(f);
  run("start"); f = look("after the second start"); run("stop"); back(f); look("put back, committing straight away");
  const before = s.git("rev-parse", "HEAD"); let said;
  const vc = await openVc(s.port, { mpr: s.mpr });
  if (vc) { const done = s.watch(); try { said = (await vc.commit("Probe: commit after put back")).text + " | " + (await vc.push()).text; } finally { say(`sign-in boxes declined: ${done()}`); } }
  else said = s.ps(path.join(s.vcSuite(), "skills/autonomous/scripts/sp-commit.ps1"), ["-App", s.app, "-Message", "Probe: commit after put back"]).out;
  say(`${vc ? "connection" : "window"} commit: ${said}`);
  say(`commit made: ${s.git("rev-parse", "HEAD") !== before}; it holds: ${s.git("show", "--name-status", "--format=", "HEAD").replace(/\n/g, ", ").slice(0, 600)}`);
  look("after the commit");
  if (s.names.includes("compile_java")) { let t; try { t = (await s.raw("compile_java", {})).text; } catch (e) { t = e.message; } say(`compile_java: ${t.slice(0, 150)}`); back(look("after compile_java")); }
  s.close(); look("closed"); say(`opened again in ${await s.open()} s`); await wait(10); look("after opening again");
} catch (e) { say(`STOPPED ${e.stack}`); process.exitCode = 1; }
finally {
  if (s.isOpen()) { const r = s.ps(path.join(AUTO, "run-app.ps1"), ["-Action", "stop", "-Port", String(port)]); say(`last stop: ${r.out.split("\n").at(-1)}`); }
  s.close(); say(s.restore(base)); s.portBack(); fs.rmSync(stateFile);
}
