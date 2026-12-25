// the fixed scripts: save-app.ps1, the commit over the connection or in the window, close-app.ps1
import path from "node:path"; import fs from "node:fs";
export default async ({ s, w, ui, say, change, flow, git, disk, save, has, wait, F, G, AUTO }) => {
  const sa = (...x) => { const r = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-StateDir", path.join(s.ws, ".claude/state"), ...x]); say(`save-app.ps1 ${x.join(" ")} exit ${r.status}: ${r.out}\n      ${fs.readFileSync(path.join(s.ws, ".claude/state/save-attempt.json"), "utf8").replace(/\s+/g, " ")}`); };
  if (!/SUB_Number_Double/.test(ui("look"))) { ui("go:SUB_Number_Double"); s.close(); await s.open(); ui("look"); }
  say("--- 1. changed through the model service, its tab open; save-app.ps1, then what a commit asks"); await flow("$Number * 3"); await disk("$Number * 3", 10); sa(); ui("asks"); await disk("$Number * 3", 0);
  say("--- 2. nothing unsaved"); sa();
  say("--- 3. the same, -ForCommit after a Save All that had something to save"); await flow("$Number * 4"); await change("spb301-3", G); sa("-ForCommit"); ui("asks");
  say("--- 4. close-app.ps1 with it unsaved"); await flow("$Number * 5"); await disk("$Number * 5", 10); const r = s.ps(path.join(AUTO, "close-app.ps1"), []); say(`close-app.ps1 exit ${r.status}: ${r.out}`); await disk("$Number * 5", 0); git();
};
