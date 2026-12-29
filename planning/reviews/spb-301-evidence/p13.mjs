// round two: the order of a commit's windows in an app whose errors Studio Pro has found itself (its own error check), with nothing unsaved and with a document taken for unsaved
export default async ({ s, w, ui, say, change, flow, wait, AUTO }) => {
  const path = await import("node:path"), sa = () => { const r = s.ps(path.join(AUTO, "save-app.ps1"), ["-Mpr", s.mpr, "-ForCommit"]); say(`save-app.ps1 -ForCommit exit ${r.status}: ${r.out}`); };
  if (!/SUB_Number_Double/.test(ui("look"))) { ui("go:SUB_Number_Double"); s.close(); await s.open(); ui("look"); }
  await flow("$Nothing * 3"); await wait(10); const c = w.check(["Microflow:MyFirstModule.SUB_Number_Double"]); say(`Studio Pro's own check: ${c.clean ? "CLEAN" : "errors"}: ${c.out.slice(0, 500)}`);
  say("--- 1. errors and a document taken for unsaved"); ui("seq"); sa();
  say("--- 2. errors, nothing unsaved"); ui("seq"); sa();
};
