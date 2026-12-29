// Re-test of the data-grid styling trap on the Studio Pro version in front of you. Changes the
// page it is given: run it only on the throwaway app or a proof copy, with Josh's approval.
//   node probe-grid-styling.mjs <port> <Module.Page>
// The page needs a Data grid 2 with a named widget inside a column's content. For the second
// test, that widget (or another inside the grid) needs a design property set by hand in Studio
// Pro first, since the connection can't set one there.
//
// 1. WRITE: sets a design property on the widget inside the grid and on a widget outside it,
//    and reads both back. Known on 11.12.2 and 11.12.6: outside sticks; inside reports success
//    and saves nothing.
// 2. STRIP: when widgets inside the grid already carry design properties, adds one text widget
//    at the end of the page (outside the grid), re-reads, and reports which survived, then
//    removes the text again.
// Everything it wrote is put back at the end (what it can: stripped grid styling can't be).
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [port, qname] = process.argv.slice(2);
if (!port || !qname || !qname.includes(".")) {
  console.error("usage: node probe-grid-styling.mjs <port> <Module.Page>");
  process.exit(2);
}
const [moduleName, pageName] = qname.split(".");
const callScript = path.join(path.dirname(fileURLToPath(import.meta.url)), "mcp-call.mjs");
const call = (tool, args) => {
  const out = execFileSync("node", [callScript, port, tool, JSON.stringify(args)], { encoding: "utf8", timeout: 180000 });
  return out.slice(out.indexOf("\n") + 1).trim();
};
const read = () => JSON.parse(call("pg_read_page", { moduleName, pageName, depth: 200 }));
const patch = (patches) => call("pg_patch_page", { moduleName, pageName, patches });
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

// Every named widget with its JSON pointer, whether it sits inside a Data grid 2, and its type.
function widgets(page) {
  const out = [];
  const walk = (n, ptr, inGrid) => {
    if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${ptr}/${i}`, inGrid));
    if (!isObj(n)) return;
    if (typeof n.name === "string" && n.name && isObj(n.appearance)) out.push({ name: n.name, ptr, inGrid, type: String(n.$Type || "").replace(/^.*\$/, ""), dp: n.appearance.designProperties || {} });
    const grid = inGrid || /datagrid\.Datagrid$/i.test(String(n.widgetId || ""));
    for (const [k, v] of Object.entries(n)) if (k !== "appearance" && (isObj(v) || Array.isArray(v))) walk(v, `${ptr}/${k.replace(/~/g, "~0").replace(/\//g, "~1")}`, grid);
  };
  walk(page, "", false);
  return out;
}

// A real option for the widget's type, from Atlas's design-properties.json over the connection.
let atlas = null;
function optionFor(type) {
  if (!atlas) {
    try { atlas = JSON.parse(call("read_file", { path: "/themesource/atlas_core/web/design-properties.json" })); } catch { atlas = {}; }
  }
  const key = { ActionButton: "Button" }[type] || type;
  for (const p of atlas[key] || atlas.Widget || []) {
    if ((p.type === "ToggleButtonGroup" || p.type === "Dropdown") && p.options && p.options[0]) return { [`option:${p.name}`]: p.options[0].name };
  }
  return null;
}

const page0 = read();
const all = widgets(page0);
const inside = all.filter((w) => w.inGrid);
const outside = all.filter((w) => !w.inGrid && w.type !== "Content");
if (!inside.length) { console.log(`RESULT cannot run: ${qname} has no named widget inside a Data grid 2`); process.exit(2); }
console.log(`== ${qname}: ${inside.length} named widget(s) inside a grid, ${outside.length} outside`);

// 1. WRITE
const target = inside.find((w) => !Object.keys(w.dp).length && optionFor(w.type)) || null;
const control = outside.find((w) => !Object.keys(w.dp).length && optionFor(w.type)) || null;
if (target && control) {
  const ti = optionFor(target.type);
  const co = optionFor(control.type);
  const r = patch([
    { op: "replace", path: `${target.ptr}/appearance/designProperties`, value: ti },
    { op: "replace", path: `${control.ptr}/appearance/designProperties`, value: co },
  ]);
  const after = widgets(read());
  const got = (w) => JSON.stringify((after.find((a) => a.ptr === w.ptr) || {}).dp || {});
  console.log(`WRITE  patch answered: ${r.split("\n")[0]}`);
  console.log(`WRITE  outside the grid (${control.name}): sent ${JSON.stringify(co)}, read back ${got(control)} -> ${got(control) === JSON.stringify(co) ? "STICKS" : "DROPPED"}`);
  console.log(`WRITE  inside the grid (${target.name}): sent ${JSON.stringify(ti)}, read back ${got(target)} -> ${got(target) === JSON.stringify(ti) ? "STICKS" : "DROPPED SILENTLY"}`);
  patch([
    { op: "replace", path: `${target.ptr}/appearance/designProperties`, value: {} },
    { op: "replace", path: `${control.ptr}/appearance/designProperties`, value: {} },
  ]);
} else {
  console.log("WRITE  not run: needs an unstyled named widget both inside and outside a grid");
}

// 2. STRIP
const styled = widgets(read()).filter((w) => w.inGrid && Object.keys(w.dp).length);
if (!styled.length) {
  console.log("STRIP  not run: no widget inside the grid has a design property. Set one by hand in Studio Pro (any widget in a column's content) and run again.");
} else {
  // the main content's widgets: under the layout call on 11.18, at the top before
  const call = page0.layoutCall?.arguments?.[0]?.widgets, main = call ?? page0.widgets?.[0]?.widgets;
  const slot = Array.isArray(main) ? (call ? "/layoutCall/arguments/0/widgets" : "/widgets/0/widgets") : null;
  if (!slot) { console.log("STRIP  not run: no main content slot"); process.exit(1); }
  const n = main.length;
  patch([{ op: "add", path: `${slot}/-`, value: { $Type: "Pages$DynamicText", name: "txtZZGridProbe", "ct:content": "probe", renderMode: "Text", nativeTextStyle: "Text", appearance: { $Type: "Pages$Appearance", class: "", style: "", dynamicClasses: "", designProperties: {} } } }]);
  const after = widgets(read());
  for (const w of styled) {
    const a = after.find((x) => x.name === w.name);
    const same = a && JSON.stringify(a.dp) === JSON.stringify(w.dp);
    console.log(`STRIP  ${w.name} (inside the grid): before ${JSON.stringify(w.dp)}, after an unrelated add ${a ? JSON.stringify(a.dp) : "(widget gone)"} -> ${same ? "SURVIVED" : "STRIPPED"}`);
  }
  patch([{ op: "remove", path: `${slot}/${n}` }]);
  console.log("STRIP  the probe text was removed again");
}
console.log("RESULT done: record the WRITE and STRIP lines in reference/tested-limits.md under this Studio Pro version");
