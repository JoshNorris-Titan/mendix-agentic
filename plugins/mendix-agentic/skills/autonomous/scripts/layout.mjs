// Layouts with no person, through the model service (model.mjs). The MCP connection can't create, read or edit
// layouts at all; this can (SPB-041).
//   new <Module.Name> [--placeholders Main,Header]   a responsive layout holding those placeholders (default: Main)
//   copy <From.Layout> <Module.Name>                 a copy of an existing layout, its whole widget tree included
//   add-placeholder <Module.Layout> <Name>           a placeholder added at the end of the layout's top level
//   show <Module.Layout>                             the widget tree, one line per widget
// Every write is read back and compared; a mismatch fails (model.mjs expect()).
// Usage: node layout.mjs [--app <app>] <command> ...   Writes need Gate 4 open (model.mjs).
// Check with `mx check` afterwards; Studio Pro's Errors pane isn't enough (SPB-056).
import crypto from "node:crypto";
import { expect, model } from "./model.mjs";

const id = () => crypto.randomUUID();
const appearance = () => ({ $ID: id(), $Type: "Pages$Appearance", class: "", style: "", designProperties: [], dynamicClasses: "" });
const placeholder = (name) => ({ $ID: id(), $Type: "Pages$Placeholder", name, appearance: appearance(), tabIndex: 0 });
// the shape Studio Pro itself gave a new layout (SPB-016, evidence/write-6), with placeholders in it
const newLayout = (name, placeholders) => ({
  $ID: id(), $Type: "Pages$Layout", name, documentation: "", excluded: false, exportLevel: "Hidden", canvasWidth: 800, canvasHeight: 600,
  appearance: appearance(),
  content: { $ID: id(), $Type: "Pages$WebLayoutContent", layoutCall: null, layoutType: "Responsive", widgets: placeholders.map(placeholder) },
});

function tree(el, depth = 0, lines = []) {
  if (Array.isArray(el)) { el.forEach((x) => tree(x, depth, lines)); return lines; }
  if (!el || typeof el !== "object") return lines;
  const isWidget = el.$Type && el.$Type.startsWith("Pages$") && el.$Type !== "Pages$Appearance" && "name" in el;
  if (isWidget) lines.push(`${"  ".repeat(depth)}${el.$Type.replace("Pages$", "")} ${el.name}${el.appearance?.class ? ` .${el.appearance.class}` : ""}`);
  for (const [k, v] of Object.entries(el)) if (k !== "appearance" && typeof v === "object") tree(v, depth + (isWidget ? 1 : 0), lines);
  return lines;
}

const args = process.argv.slice(2);
let app = (await import("./approvals.mjs")).cfg.app; // the configured app (the workspace's, config.mjs)
const ai = args.indexOf("--app");
if (ai >= 0) { app = args[ai + 1]; args.splice(ai, 2); }
const [cmd, a, b] = args;
const m = model(app);
try {
  if (cmd === "new") {
    const [mod, name] = a.split(".");
    const pi = args.indexOf("--placeholders");
    const names = pi >= 0 ? args[pi + 1].split(",") : ["Main"];
    await m.create(newLayout(name, names), mod);
    const got = await m.byName("Pages$Layout", a);
    expect(`${a}'s placeholders`, got.content.widgets.map((w) => w.name), names);
    console.log(`created ${a} (${got.$ID})`);
  } else if (cmd === "copy") {
    const src = await m.byName("Pages$Layout", a);
    const [mod, name] = b.split(".");
    await m.create({ ...src, name }, mod);
    const got = await m.byName("Pages$Layout", b);
    expect(`${b}'s widget tree`, tree(got.content), tree(src.content));
    console.log(`copied ${a} to ${b} (${got.$ID})`);
  } else if (cmd === "add-placeholder") {
    const unit = await m.byName("Pages$Layout", a);
    const ph = placeholder(b);
    await m.ops(unit.$ID, [{ type: "createElement", element: ph },
      { type: "insertElement", unitId: unit.$ID, targetId: unit.content.$ID, propertyName: "widgets", index: unit.content.widgets.length, elementId: ph.$ID }]);
    const after = await m.byName("Pages$Layout", a);
    expect(`${a}'s top-level widgets`, after.content.widgets.map((w) => w.name), [...unit.content.widgets.map((w) => w.name), b]);
    console.log(`added placeholder ${b} to ${a}`);
  } else if (cmd === "show") {
    console.log(tree((await m.byName("Pages$Layout", a)).content).join("\n") || "(no widgets)");
  } else {
    throw new Error("Usage: see the header of layout.mjs");
  }
} catch (e) { console.error(e.message); process.exit(1); }
