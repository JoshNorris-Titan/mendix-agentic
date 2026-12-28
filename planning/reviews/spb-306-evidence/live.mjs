// SPB-312/306/315 on a real Studio Pro. args: any of stall, clash:<n>, signin, save
import fs from "node:fs"; import path from "node:path"; import { spawn } from "node:child_process"; import { pathToFileURL } from "node:url";
const T = "C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-312-combine-boxes/", AUTO = T + "plugins/mendix-agentic/skills/autonomous/scripts/";
const P = T + "planning/tools/prove-version/parts/", { vc, colleague, file: put, onServer } = await import(pathToFileURL(P + "screen.mjs")), { clash } = await import(pathToFileURL(P + "rare.mjs"));
const F = "MyFirstModule.SUB_Order_Target", MF = "Microflows$Microflow", pause = (n) => new Promise((r) => setTimeout(r, n * 1000));
export default async ({ s, w, say, step, args, reopen, S }) => {
  const rec = () => { const stop = path.join(S, `rec-${Date.now()}`), out = `${stop}.txt`; spawn("powershell", ["-NoProfile", "-File", path.join(S, "rec.ps1"), "-Mpr", s.mpr, "-Stop", stop, "-Out", out], { stdio: "ignore", windowsHide: true }); return () => { fs.writeFileSync(stop, ""); try { return fs.readFileSync(out, "utf8"); } catch { return ""; } }; };
  const seen = async (name, f) => { const r = rec(); await pause(3); const t0 = Date.now(); say(`## ${name}`); try { await f(); } catch (e) { say(`   ${name} FAILED: ${e.message}`); } say(`   ${((Date.now() - t0) / 1000).toFixed(0)} s; windows:\n${r()}`); };
  const suite = s.vcSuite.bind(s), stalled = (o) => { const d = suite(o), f = path.join(d, "skills/autonomous/scripts/sp-merge.ps1"); let t = fs.readFileSync(f, "utf8");
    // the failed run's state, made on purpose: the commit is made and no combine begins ("Commit locally" pressed for "Commit and combine")
    const a = "Pick-Radio $d $combine; $press = $cc;"; if (t.split(a).length !== 2) throw new Error("no place for the stall"); t = t.replace(a, () => "Pick-Radio $d $combine; $press = Find-CommitLocally $d $cc;"); fs.writeFileSync(f, t); return d; };
  const run = (check) => clash.run({ s, w }, async (id, f) => (check.includes(id) ? step(`clash/${id}`, async () => (await f()).said) : null));
  for (const a of args) {
    const [what, n] = a.split(":");
    if (what === "stall") { s.vcSuite = stalled; for (const c of ["combine", "clash"]) await seen(`the rebase never begins, ${c}`, () => run([c])); s.vcSuite = suite; }
    if (what === "clash") for (let i = 1; i <= Number(n || 1); i++) await seen(`real run ${i}`, () => run(["combine", "clash"]));
    if (what === "signin") for (let i = 0; i < Number(n || 1); i++) { // the suite as it ships, with the proof's own watcher off
      const watch = s.watch; s.watch = () => () => 0;
      await seen("commit over the connection (vc.mjs), the suite's own decliner", async () => { await w.documentation(MF, F, `signin ${Date.now()}`); await pause(8); const r = vc(s, "commit", "Sign In box", { direct: true }); say(`   exit ${r.status}: ${r.out}`); say(`   server has it: ${onServer(s) === s.git("rev-parse", "HEAD")}`); });
      await seen("Claude's own vc_commit and vc_push through the hooks", async () => {
        const { sharing } = await import(pathToFileURL(P + "screen.mjs")); await sharing.run({ s, w }, async (id, f) => (id === "route" ? step("sharing/route", async () => (await f()).said) : null)); });
      s.watch = watch; }
    if (what === "save") {
      const ui = (d) => { const r = s.ps(path.join(S, "ui-step.ps1"), ["-Mpr", s.mpr, "-Do", d], 200); say(`ui ${d}: ${r.out}`); return r.out; }, N = "MyFirstModule.SUB_Number_Double";
      if (!/SUB_Number_Double/.test(ui("look"))) { ui("go:SUB_Number_Double"); await reopen(); ui("look"); }
      const x = await s.model.get((await s.model.list(MF)).find((u) => u.$QualifiedName === N).$ID), end = x.objectCollection.objects.find((o) => o.$Type === "Microflows$EndEvent");
      await s.model.ops(x.$ID, [{ type: "setProperty", unitId: x.$ID, targetId: end.$ID, propertyName: "returnValue", value: "$Number * 3" }]); await pause(10); ui("look");
      const r = s.ps(AUTO + "save-app.ps1", ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state")]); say(`plain save-app.ps1, exit ${r.status}: ${r.out}`);
      const m = r.out.match(/-File "([^"]+)" -Mpr "([^"]+)" -ForCommit/); if (!m) throw new Error("no command in it"); const c = s.ps(m[1], ["-Mpr", m[2], "-ForCommit"]); say(`the command it gives, exit ${c.status}: ${c.out}`);
    }
  }
};
