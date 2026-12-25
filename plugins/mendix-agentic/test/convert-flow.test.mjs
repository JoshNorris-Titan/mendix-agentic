// mendix-nanoflows' convert-flow.mjs: the checks it makes before Studio Pro is touched, and the convert-ui.ps1 paths
// it relies on (the interactive -Mpr mode, the usages warning). The live conversions are proved on the throwaway app
// (SPB-021's evidence), not here. Run with: node --test plugins/mendix-agentic/test/convert-flow.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pressBegan, verdict, parseArgs, newNameFor, plan, TYPE } from "../skills/mendix-nanoflows/convert-flow.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const flows = [
  { id: "a", type: TYPE.microflow, module: "Main", name: "MF_Save" },
  { id: "b", type: TYPE.nanoflow, module: "Main", name: "NF_Load" },
  { id: "c", type: TYPE.microflow, module: "Main", name: "MF_Load" },
  { id: "d", type: TYPE.microflow, module: "Other", name: "MF_Save2" },
  { id: "e", type: TYPE.nanoflow, module: "Main", name: "ACT_Open" },
];

test("arguments: app folder, Module.Flow and a direction are all required", () => {
  assert.deepEqual(parseArgs(["--app-dir", "C:/app", "Main.MF_Save", "nanoflow"]), { dir: path.resolve("C:/app"), qname: "Main.MF_Save", to: "nanoflow" });
  for (const bad of [["Main.MF_Save", "nanoflow"], ["--app-dir", "x", "MF_Save", "nanoflow"], ["--app-dir", "x", "Main.MF_Save", "page"], ["--app-dir", "x"]])
    assert.throws(() => parseArgs(bad), /Usage/);
});

test("the new name: Studio Pro swaps an MF_/NF_ prefix and keeps any other name", () => {
  assert.equal(newNameFor("MF_Save", "nanoflow"), "NF_Save");
  assert.equal(newNameFor("NF_Load", "microflow"), "MF_Load");
  assert.equal(newNameFor("ACT_Open", "microflow"), "ACT_Open");
});

test("a flow is converted only from the other kind, in its own module", () => {
  assert.equal(plan(flows, "Main.MF_Save", "nanoflow").src.id, "a");
  assert.equal(plan(flows, "Main.ACT_Open", "microflow").newName, "ACT_Open");
  assert.throws(() => plan(flows, "Main.NF_Load", "nanoflow"), /REFUSED: Main\.NF_Load is already a nanoflow/);
  assert.throws(() => plan(flows, "Main.MF_Save2", "nanoflow"), /REFUSED: no microflow Main\.MF_Save2/);
  assert.throws(() => plan(flows, "Main.MF_Nope", "nanoflow"), /REFUSED: no microflow/);
});

test("a name clash refuses, since Studio Pro would pick another name", () => {
  assert.throws(() => plan(flows, "Main.NF_Load", "microflow"), /REFUSED: Main\.MF_Load already exists/);
});

test("convert-ui.ps1: -Mpr skips only the hands-off gate, and the usages warning is never answered with Convert", () => {
  const ui = fs.readFileSync(path.join(ROOT, "skills/autonomous/scripts/convert-ui.ps1"), "utf8");
  assert.match(ui, /if \(\$Mpr\) \{ \$p = Get-MprStudioPro \$Mpr \}\s*else \{\s*\$gate = & node \(Join-Path \$PSScriptRoot 'gate\.mjs'\) developer/);
  const usages = ui.slice(ui.indexOf("$show = Find-In $d 'Show usages'"), ui.indexOf("exit 3"));
  assert.ok(usages.length > 0, "the usages branch is there");
  assert.match(usages, /Press \$show/);
  assert.doesNotMatch(usages, /Press \$yes/);
  // the usages branch comes before the branch that answers a convert question with Yes
  assert.ok(ui.indexOf("$show = Find-In $d 'Show usages'") < ui.indexOf("Press $yes; \"answered"));
});

test("convert-flow.mjs runs the hazard scan before a convert to microflow, and saves before reading", () => {
  const src = fs.readFileSync(path.join(ROOT, "skills/mendix-nanoflows/convert-flow.mjs"), "utf8");
  const main = src.slice(src.indexOf("async function main()"));
  const at = (s) => { const i = main.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at("save(mpr)") < at("readFlows(dir)"));
  assert.ok(at("scan-nanoflows.py") < at("convert-ui.ps1"));
  // judged on this flow's own unit, not every same-named nanoflow
  assert.match(main, /String\(x\.unit\)\.includes\(p\.src\.id\)/);
  assert.match(main, /if \(mine\.blockers\?\.length\) throw new Error\(`REFUSED/);
});

test("a failure once Convert was being pressed is settled by the read-back, never called 'nothing was converted' (SPB-258 last review)", () => {
  assert.deepEqual(["pressing 'Convert to nanoflow' on M.F", "searched\ninvoked 'Convert to nanoflow' on M.F", "right-clicked the row 'pressing'", ""].map(pressBegan), [true, true, false, false]);
  const v = (o) => verdict({ to: "nanoflow", from: "microflow", qname: "M.MF_X", newQname: "M.NF_X", others: [], ...o }), made = { id: "n1" };
  assert.deepEqual(v({ made, gone: true }), { ok: true, text: "read back: M.NF_X is a new nanoflow (n1); the microflow M.MF_X is gone; no other flow changed" });
  const press = "pressing 'Convert to nanoflow' on M.MF_X", late = v({ err: "timed out", out: press, made, gone: true }); assert.equal(late.ok, true); assert.match(late.text, /didn't end cleanly \(timed out\), but it went through/);
  const asked = v({ err: "Studio Pro showed 'X'", out: `${press}\ninvoked 'Convert to nanoflow'`, made, gone: true }); assert.equal(asked.ok, false); assert.match(asked.text, /^Studio Pro showed 'X' \(but the flow was converted/);
  const not = v({ err: "timed out", out: press, made: undefined, gone: false }); assert.equal(not.ok, false); assert.match(not.text, /hasn't been converted so far/);
  assert.match(v({ err: "timed out", out: press, made, gone: false }).text, /^timed out; after the convert: a new nanoflow M\.NF_X exists; the old microflow is STILL THERE$/);
  const main = fs.readFileSync(path.join(ROOT, "skills/mendix-nanoflows/convert-flow.mjs"), "utf8").replace(/\r\n/g, "\n"); assert.match(main, /if \(err && !pressBegan\(out\)\) throw new Error\(`\$\{err\} \(nothing was converted\)`\);/); assert.equal(main.match(/nothing was converted\)/g).length, 1);
  const ui = fs.readFileSync(path.join(ROOT, "skills/autonomous/scripts/convert-ui.ps1"), "utf8"); assert.match(ui, /\n"pressing '\$wantName' on \$Module\.\$Name"[^\n]*\nPress \$want /, "said just before the press");
});
