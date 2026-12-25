// round two: what a commit shows first in an app with errors, with and without a document taken for unsaved; -ForCommit each time
import path from "node:path"; import fs from "node:fs";
export default async ({ s, ui, say, change, flow, disk, wait, AUTO }) => {
  const sa = (...x) => { const t = Date.now(), r = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state"), ...x]); say(`save-app.ps1 ${x.join(" ")} exit ${r.status} in ${((Date.now() - t) / 1000).toFixed(0)} s: ${r.out}\n      ${fs.readFileSync(path.join(s.ws, ".claude/state/save-attempt.json"), "utf8").replace(/\s+/g, " ")}`); };
  if (!/SUB_Number_Double/.test(ui("look"))) { ui("go:SUB_Number_Double"); s.close(); await s.open(); ui("look"); }
  say("--- 1. plain save-app.ps1, a document changed and taken for unsaved: no Commit opened"); await flow("$Number * 3"); await disk("$Number * 3", 10); sa();
  say("--- 2. -ForCommit"); sa("-ForCommit"); say("--- 3. -ForCommit again, nothing unsaved"); sa("-ForCommit");
  say("--- 4. an error made in it; -ForCommit"); await flow("$Nothing * 3"); await wait(20); sa("-ForCommit");
  say("--- 5. errors, nothing unsaved: what comes first"); ui("commitlook"); ui("settle"); sa("-ForCommit");
  say("--- 6. errors the commit already warned of, and the document changed again: what comes first"); await change("spb301-again"); await wait(10); ui("commitlook"); ui("settle");
  say("--- 7. -ForCommit then"); sa("-ForCommit"); ui("commitlook"); ui("settle");
};
