// Is Convert offered in a Marketplace module, and what changes that? A microflow of our own in it, the module's own flows, with
// Imported module as it is, off through the model service, the same after a reopen, and off in the module's own settings.
import path from "node:path";
import { SUITE, wait } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/session.mjs";
import { fresh } from "file:///C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-308-version-questions/planning/tools/prove-version/parts/everyday.mjs";
export default async ({ s, w, say, step, args, reopen, S, V }) => {
  const mod = async (n) => (await s.model.query({ elements: { type: "Projects$Module", query: n } })).elements.find((u) => u.name === n);
  const flag = async (n) => { const m = await mod(n), u = await s.model.get(m.$ID); return JSON.stringify(Object.fromEntries(Object.entries(u).filter(([k, v]) => !/^\$/.test(k) && typeof v !== "object"))); };
  const settings = async (n) => (await s.model.list("Projects$ModuleSettings")).find((u) => u.$ModuleName === n);
  const tool = path.join(SUITE, "skills/mendix-nanoflows/convert-flow.mjs"), go = (n, k) => { const r = s.node(tool, ["--app-dir", s.dir, n, k], { timeout: 600 }); say(`$ convert-flow ${n} ${k}: exit ${r.status}\n${r.out}`); return r.status; };
  for (const n of ["FeedbackModule", "Administration"]) { say(`${n}: ${await flag(n)}`); const st = await settings(n); say(`${n} settings unit: ${st ? JSON.stringify(await s.model.get(st.$ID)).slice(0, 700) : "none"}`); }
  const flows = (await s.model.list("Microflows$Microflow")).filter((u) => u.$ModuleName === "Administration").map((u) => u.name); say(`Administration's flows: ${flows.join(", ")}`);
  if (args[0] === "connection") return;

  for (const n of ["Administration", "FeedbackModule"]) await step(`our own flow in ${n}`, () => fresh(s, w, "MyFirstModule.SUB_Order_Target").then((seed) => s.model.create({ ...seed, name: "MF_Ours" }, n)).then(() => "made")); await wait(8);
  if (args[0] !== "settings") {
    say("### as it is"); go("Administration.MF_Ours", "nanoflow"); go("FeedbackModule.MF_Ours", "nanoflow");
    for (const n of ["FeedbackModule", "Administration"]) { const m = await mod(n); await step(`Imported module off in ${n}, model service`, () => s.model.ops(m.$ID, [{ type: "setProperty", unitId: m.$ID, targetId: m.$ID, propertyName: "fromAppStore", value: false }]).then(() => flag(n))); }
    await wait(8); await reopen(); for (const n of ["FeedbackModule", "Administration"]) say(`${n} after the reopen: ${await flag(n)}`);
    say("### off through the model service, reopened"); if (go("FeedbackModule.MF_Ours", "nanoflow") === 0) go("FeedbackModule.NF_Ours", "microflow"); if (go("FeedbackModule.SUB_Feedback_Sanitize", "nanoflow") === 0) go("FeedbackModule.SUB_Feedback_Sanitize", "microflow"); if (go("Administration.MF_Ours", "nanoflow") === 0) go("Administration.NF_Ours", "microflow");
  } else {
    const own = (await s.model.get((await settings("MyFirstModule")).$ID)).importState; say(`importState of our own module: ${JSON.stringify(own)}`);
    // Administration: that setting alone, through the model service
    const a = await settings("Administration"), state = async (n) => JSON.stringify((await s.model.get((await settings(n)).$ID)).importState);
    await step(`Administration's importState set to ${JSON.stringify(own)}, model service`, () => s.model.ops(a.$ID, [{ type: "setProperty", unitId: a.$ID, targetId: a.$ID, propertyName: "importState", value: own }]).then(() => state("Administration"))); await wait(8);
    if (go("Administration.MF_Ours", "nanoflow") === 0) go("Administration.NF_Ours", "microflow");
    // FeedbackModule: the tick in the module's own settings window
    const n = "FeedbackModule", st = await settings(n), ui = (...x) => { const r = s.ps(path.join(S, "module-settings.ps1"), ["-Mpr", s.mpr, ...x], 300); say(`$ module-settings ${x.join(" ")}: exit ${r.status}\n${r.out}`); return r.status; };
    ui("-DocId", st.$ID, "-Search", "Settings", "-Shot", path.join(S, `module-settings-${V}.png`));
    ui("-DocId", st.$ID, "-Search", "Settings", "-Uncheck", "Imported module", "-Shot", path.join(S, `module-settings-${V}-2.png`));
    await wait(8); say(`${n} now: importState ${await state(n)} ${await flag(n)}`);
    if (go(`${n}.MF_Ours`, "nanoflow") === 0) go(`${n}.NF_Ours`, "microflow"); if (go(`${n}.SUB_Feedback_Sanitize`, "nanoflow") === 0) go(`${n}.SUB_Feedback_Sanitize`, "microflow");
    await reopen(); if (go("Administration.MF_Ours", "nanoflow") === 0) go("Administration.NF_Ours", "microflow");
  }
  say(`CHECK ${JSON.stringify(s.mxCheck())}`);
};
