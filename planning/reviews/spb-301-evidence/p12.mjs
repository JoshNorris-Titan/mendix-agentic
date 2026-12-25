// round two, criterion 3: open document, model-service change, a commit refused, -ForCommit, then a real commit through sp-commit.ps1
import path from "node:path"; import fs from "node:fs";
export default async ({ s, ui, say, flow, git, disk, wait, AUTO }) => {
  if (!/SUB_Number_Double/.test(ui("look"))) { ui("go:SUB_Number_Double"); s.close(); await s.open(); ui("look"); }
  // the suite as shipped, but for the Sign In box, which is declined (no sign-in is saved on this machine)
  const own = path.join(s.vcSuite(), "skills/autonomous/scripts");
  const commit = () => { const r = s.ps(path.join(own, "sp-commit.ps1"), ["-App", s.app, "-Message", "spb-301 through sp-commit.ps1"], 400); say(`sp-commit.ps1 exit ${r.status}: ${r.out}\n      HEAD: ${s.git("log", "-1", "--format=%h %s")}; server: ${s.git("ls-remote", "origin", "refs/heads/main").slice(0, 8)}`); };
  await flow("$Number * 3"); await disk("$Number * 3", 10); git(); say("--- 1. commit with it taken for unsaved"); commit();
  const x = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-ForCommit"]); say(`--- 2. save-app.ps1 -ForCommit exit ${x.status}: ${x.out}`);
  say("--- 3. commit again"); commit(); say(`it holds: ${s.git("show", "--name-only", "--format=", "HEAD").replace(/\n/g, ", ").slice(0, 400)}`); git();
};
