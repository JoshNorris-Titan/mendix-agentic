// round two, the final code: -ForCommit where the Sign In box is declined unseen (as the version runs do), so that the errors Warning and the real Commit window
// are what it meets; then a real commit through sp-commit.ps1
import path from "node:path";
export default async ({ s, w, ui, say, flow, git, disk, wait }) => {
  if (!/SUB_Number_Double/.test(ui("look"))) { ui("go:SUB_Number_Double"); s.close(); await s.open(); ui("look"); }
  const own = path.join(s.vcSuite(), "skills/autonomous/scripts"), head = () => `HEAD: ${s.git("log", "-1", "--format=%h %s")}; server: ${s.git("ls-remote", "origin", "refs/heads/main").slice(0, 8)}`;
  const sa = () => { const t = Date.now(), r = s.ps(path.join(own, "save-app.ps1"), ["-Mpr", s.mpr, "-ForCommit"]); say(`save-app.ps1 -ForCommit exit ${r.status} in ${((Date.now() - t) / 1000).toFixed(0)} s: ${r.out}\n      ${head()}`); };
  const commit = () => { const r = s.ps(path.join(own, "sp-commit.ps1"), ["-Message", "spb-301 round two"], 400); say(`sp-commit.ps1 exit ${r.status}: ${r.out}\n      ${head()}`); };
  await flow("$Nothing * 3"); await wait(10); const c = w.check(["Microflow:MyFirstModule.SUB_Number_Double"]); say(`Studio Pro's own check: ${c.clean ? "CLEAN" : "errors"}`);
  say("--- 1. errors and a document taken for unsaved"); sa(); say("--- 2. errors, nothing unsaved: the Warning is the first window"); sa(); ui("look");
  await flow("$Number * 3"); await disk("$Number * 3", 10); await wait(8);
  say("--- 3. no errors, the document taken for unsaved: the real Commit window after the question"); sa(); say("--- 4. nothing unsaved: the real Commit window first"); sa(); ui("look"); git();
  say("--- 5. the real commit"); commit(); say(`it holds: ${s.git("show", "--name-only", "--format=", "HEAD").replace(/\n/g, ", ").slice(0, 300)}`); git();
};
