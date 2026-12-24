// Page writes: the before-value records and the checks the error check can't do.
// Before every pg_patch_page, and every script that updates or deletes a page, the suite reads the page and keeps it in
// .claude/state/pages/<Module.Page>/ (hooks/model-preflight.mjs), and compares straight after
// (hooks/after-page-write.mjs). This script is the manual side of the same records.
//
//   node page-guard.mjs list [Module.Page]          records kept, newest first
//   node page-guard.mjs check Module.Page [record]  live page vs a record (default: the
//                                                   oldest one since the checkout's last commit)
//   node page-guard.mjs grid-styling Module.Page    design properties inside Data grid 2
//                                                   columns now: the list to keep before a write
//   node page-guard.mjs revert <record> [--root]    prints the pg_patch_page call that puts the
//                                                   page back as the record has it (applies nothing):
//                                                   only the parts that changed since, read from the
//                                                   live page; --root (or no connection) gives the
//                                                   whole-page replace. Actions that call a nanoflow go back by
//                                                   a script of their own (11.17, 11.18): run revert again after
//                                                   the patch and it prints that
//   node page-guard.mjs self-test                   proves the comparison can go red
//
// Exit 0 clean, 1 findings (or a failed self-test), 2 usage or connection trouble.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { findWorkspace, readProject } from "./lib/workspace.mjs";
import { connect } from "./lib/mcp.mjs";
import { extractFacts, compareFacts, gridStyling } from "./lib/page-facts.mjs";
import { revertPatches, applyPatches, stable, revertReport, revertPlan, widgetIds } from "./lib/page-revert.mjs";
import { readObjects } from "../../../lib/lisp.mjs";

const [cmd, a1, a2] = process.argv.slice(2);
const root = findWorkspace();
const project = readProject(root);
const checkoutDir = root ? project.checkoutDir : null;
const recordsDir = root ? path.join(root, ".claude", "state", "pages") : null;

function records(page) {
  if (!recordsDir || !fs.existsSync(recordsDir)) return [];
  const pages = page ? [page] : fs.readdirSync(recordsDir);
  const out = [];
  for (const p of pages) {
    const d = path.join(recordsDir, p);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) if (f.endsWith(".json") && !f.endsWith(".after.json")) out.push({ page: p, file: path.join(d, f), stamp: f.slice(0, -5) });
  }
  return out.sort((x, y) => y.stamp.localeCompare(x.stamp));
}

// Records since the checkout's last commit belong to the work in hand.
function sinceLastCommit() {
  try { return Number(execFileSync("git", ["-C", checkoutDir, "log", "-1", "--format=%ct"], { encoding: "utf8" }).trim()) * 1000; } catch { return 0; }
}

async function readLive(page, mcp) {
  const [moduleName, pageName] = page.split(".");
  mcp ??= await connect(project.mcpPort);
  return JSON.parse(await mcp.call("pg_read_page", { moduleName, pageName, depth: 200 }));
}

const SAMPLE = {
  title: "Orders", layout: "Atlas_Core.Atlas_Default", parameters: [], variables: [],
  widgets: [{ $Type: "Pages$Content", slot: "Main", widgets: [
    { $Type: "Pages$DivContainer", name: "cntHead", appearance: { class: "app-row", designProperties: {} }, widgets: [
      { $Type: "Pages$DynamicText", name: "txtTitle", "ct:content": { $Type: "Pages$ClientTemplate", "t:template": { $Type: "Texts$Text", translations: [{ $Type: "Texts$Translation", languageCode: "en_US", text: "Orders for {1}" }] }, parameters: [] }, appearance: { class: "", designProperties: {} } },
      { $Type: "Pages$ActionButton", name: "btnNew", "ct:caption": "New order", action: { $Type: "Pages$MicroflowAction", microflowSettings: { microflow: "Orders.ACT_Order_New" } }, appearance: { class: "", designProperties: {} } },
    ] },
    { $Type: "Pages$TextBox", name: "inpRef", attributeRef: { attribute: "Orders.Order.Reference" }, appearance: { class: "", designProperties: { Spacing: "Large" } },
      onChangeAction: { $Type: "Pages$MicroflowClientAction", microflowSettings: { microflow: "Orders.OCH_Order_Reference" } },
      editable: "Conditional", conditionalEditabilitySettings: { $Type: "Pages$ConditionalEditabilitySettings", conditions: [], expression: "$currentObject/Status = 'Draft'" } },
    { $Type: "Pages$DynamicText", name: "txtSummary", "ct:content": { $Type: "Pages$ClientTemplate", "t:template": { $Type: "Texts$Text", translations: [{ $Type: "Texts$Translation", languageCode: "en_US", text: "Order {1}" }] },
      parameters: [{ $Type: "Pages$ClientTemplateParameter", attributeRef: { $Type: "DomainModels$AttributeRef", attribute: "Orders.Order.Number" } }] }, appearance: { class: "", designProperties: {} } },
    { $Type: "CustomWidgets$CustomWidget", name: "dgOrders", widgetId: "com.mendix.widget.web.datagrid.Datagrid", appearance: { class: "", designProperties: {} }, object: { columns: [
      { $Type: "CustomWidgets$WidgetObject", content: [{ $Type: "Pages$DynamicText", name: "txtBadge", "ct:content": "Open", appearance: { class: "", designProperties: { Style: "Badge" } } }] },
    ] } },
  ] }],
};

// The same page as 11.18 reads it: the layout and the widgets under a layout call, a text's languages as pairs.
const pairs = (v) => (Array.isArray(v) ? v.map(pairs) : v && typeof v === "object"
  ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "translations" ? x.map((t) => [t.languageCode, t.text]) : pairs(x)])) : v);
const asOn1118 = ({ title, layout, widgets, ...rest }) => ({ $Type: "Pages$Page", ...rest, title: { $Type: "Texts$Text", translations: [["en_US", title]] },
  layoutCall: { $Type: "Pages$LayoutCall", layout, arguments: widgets.map((c) => ({ $Type: "Pages$LayoutCallArgument", parameter: `${layout}.${c.slot}`, widgets: pairs(c.widgets) })) } });

function selfTest(SAMPLE, form) {
  const base = extractFacts(SAMPLE), main = (p) => (p.layoutCall ? p.layoutCall.arguments[0] : p.widgets[0]).widgets;
  const setTitle = (p) => { if (p.layoutCall) p.title.translations[0][1] = "Other"; else p.title = "Other"; };
  const fails = [];
  console.log(`  ${form}`);
  const cases = [
    ["a lost widget", (p) => main(p)[0].widgets.splice(1, 1), "LOST"],
    ["a lost caption", (p) => { main(p)[0].widgets[1]["ct:caption"] = ""; }, "CAPTION"],
    ["an emptied text (as Studio Pro stores it)", (p) => { const t = main(p)[0].widgets[0]["ct:content"]["t:template"].translations; if (Array.isArray(t[0])) t[0][1] = ""; else t[0].text = ""; }, "CAPTION"],
    ["a lost binding", (p) => { delete main(p)[1].attributeRef; }, "BINDING"],
    ["a changed action", (p) => { main(p)[0].widgets[1].action.microflowSettings.microflow = "Orders.ACT_Other"; }, "ACTION"],
    ["a changed page title", setTitle, "CAPTION"],
    ["reordered sections", (p) => { const w = main(p); [w[0], w[1]] = [w[1], w[0]]; }, "ORDER"],
    ["lost styling", (p) => { main(p)[1].appearance.designProperties = {}; }, "STYLE"],
    ["styling stripped inside a data grid", (p) => { main(p)[3].object.columns[0].content[0].appearance.designProperties = {}; }, "GRID-STYLE"],
    ["a lost attribute inside a text's {1}", (p) => { main(p)[2]["ct:content"].parameters = []; }, "BINDING"],
    ["a lost on-change action on a field", (p) => { delete main(p)[1].onChangeAction; }, "ACTION"],
    ["an on-change action set to do nothing", (p) => { main(p)[1].onChangeAction = { $Type: "Pages$NoClientAction" }; }, "ACTION"],
    ["a changed editability condition", (p) => { main(p)[1].conditionalEditabilitySettings.expression = "true"; }, "EDITABLE"],
    ["a field made always editable", (p) => { main(p)[1].editable = "Always"; delete main(p)[1].conditionalEditabilitySettings; }, "EDITABLE"],
  ];
  for (const [label, mutate, kind] of cases) {
    const p = structuredClone(SAMPLE);
    mutate(p);
    const found = compareFacts(base, extractFacts(p));
    if (found.some((f) => f.kind === kind)) console.log(`  SELF-TEST OK   ${label} is reported (${kind})`);
    else { console.log(`  SELF-TEST FAIL ${label} went unreported (got ${found.map((f) => f.kind).join(", ") || "nothing"})`); fails.push(label); }
  }
  const quiet = compareFacts(base, extractFacts(structuredClone(SAMPLE)));
  if (quiet.length) { console.log(`  SELF-TEST FAIL an unchanged page reported ${quiet.length} finding(s)`); fails.push("quiet"); }
  else console.log("  SELF-TEST OK   an unchanged page is quiet");
  const grid = gridStyling(base);
  if (grid.length === 1 && grid[0].widget === "txtBadge") console.log("  SELF-TEST OK   grid styling lists the badge inside the data grid only");
  else { console.log(`  SELF-TEST FAIL grid styling listed ${JSON.stringify(grid)}`); fails.push("grid"); }
  // A targeted undo puts the page back exactly, touching only what changed.
  const after = structuredClone(SAMPLE);
  setTitle(after);
  main(after)[0].widgets.push({ $Type: "Pages$DynamicText", name: "txtNew", appearance: { class: "", designProperties: {} } });
  delete main(after)[1].onChangeAction;
  const r = revertPatches(SAMPLE, after);
  const applied = applyPatches(after, r.ops);
  if (!r.root && r.ops.every((o) => o.path) && stable(applied) === stable(SAMPLE)) console.log(`  SELF-TEST OK   a targeted undo puts the page back with ${r.ops.length} operation(s), none on the whole page`);
  else { console.log(`  SELF-TEST FAIL the targeted undo gave ${JSON.stringify(r.ops.map((o) => `${o.op} ${o.path}`))}`); fails.push("revert"); }
  return fails.length ? 1 : 0;
}

try {
  if (cmd === "self-test") process.exit(selfTest(SAMPLE, "as 11.12 to 11.17 read a page") | selfTest(asOn1118(SAMPLE), "as 11.18 reads it"));
  if (!root) { console.error("No .claude/mendix-project.json found from here up."); process.exit(2); }

  if (cmd === "list") {
    const rs = records(a1);
    if (!rs.length) console.log("No page records.");
    for (const r of rs) {
      const j = JSON.parse(fs.readFileSync(r.file, "utf8"));
      console.log(`${r.stamp}  ${r.page}  ${j.before ? "before-value kept" : `no before-value (${j.beforeError || "new page"})`}  ${path.relative(root, r.file)}`);
    }
    process.exit(0);
  }

  if (cmd === "check" && a1) {
    let file = a2;
    if (!file) {
      const since = sinceLastCommit();
      const rs = records(a1).filter((r) => { try { return Date.parse(JSON.parse(fs.readFileSync(r.file, "utf8")).at) >= since; } catch { return false; } });
      file = rs.length ? rs[rs.length - 1].file : null;
    }
    if (!file) { console.log(`No record of ${a1} since the checkout's last commit.`); process.exit(2); }
    const rec = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!rec.before) { console.log(`${path.relative(root, file)} has no before-value (${rec.beforeError || "new page"}).`); process.exit(2); }
    const findings = compareFacts(extractFacts(rec.before), extractFacts(await readLive(a1)));
    console.log(`== ${a1}: live page vs ${path.relative(root, file)} (${rec.at})`);
    for (const f of findings) console.log(`  ${f.kind.padEnd(10)} ${f.text}`);
    console.log(findings.length ? `${findings.length} change(s). Each must be intended.` : "No losses, no moves.");
    process.exit(findings.length ? 1 : 0);
  }

  if (cmd === "grid-styling" && a1) {
    const grid = gridStyling(extractFacts(await readLive(a1)));
    console.log(`== ${a1}: design properties inside Data grid 2 columns`);
    if (!grid.length) console.log("  none");
    for (const g of grid) console.log(`  ${g.widget}: ${Object.entries(g.designProperties).map(([k, v]) => `${k} = ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ")}`);
    process.exit(0);
  }

  if (cmd === "revert" && a1) {
    const rec = JSON.parse(fs.readFileSync(path.resolve(a1), "utf8"));
    if (!rec.before) { console.log("This record has no before-value: the page was new, or could not be read. Use git with Studio Pro closed."); process.exit(2); }
    // Undo only what changed: diff the record against the page now and put back each
    // changed part at its own path. --root, or a page that can't be read, gives the whole-page replace.
    let now = null, why = "", ids = null;
    try {
      const mcp = await connect(project.mcpPort);
      if ((await mcp.kind()) === "script") ids = {};
      if (a2 === "--root") why = "asked for with --root";
      else {
        now = await readLive(rec.page, mcp);
        // the ids are only needed for the script that comes after the patches
        const plan = ids && revertPlan(rec.before, now);
        if (plan && !plan.patches.ops.length && plan.sets.length) ids = await widgetIds(mcp, rec.page, plan.sets.map((s) => s.widget), readObjects);
      }
    } catch (e) { why ||= `the page could not be read now (${e.message.split("\n")[0]})`; }
    if (!now && /not found|does not exist|could not find/i.test(why)) console.log(`# ${rec.page} isn't there: create an empty page of that name first, then send this.`);
    for (const l of revertReport(rec, now, { why, file: path.resolve(a1), ids })) console.log(l);
    process.exit(0);
  }
} catch (e) {
  console.error(e.message);
  process.exit(2);
}
console.error("usage: page-guard.mjs list [Module.Page] | check Module.Page [record] | grid-styling Module.Page | revert <record> [--root] | self-test");
process.exit(2);
