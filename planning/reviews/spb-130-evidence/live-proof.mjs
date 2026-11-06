// SPB-130 live proof on the throwaway app (Studio Pro 11.12.6, MCP 7796, model service 8797).
//   node live-proof.mjs facts   the screen check before and after SPB-130 on a write that changes a
//                               text's {1}, a field's on-change action and its editability
//   node live-proof.mjs undo    page-guard revert (targeted) on that write, applied, then checked,
//                               and the whole page unit compared through the model service
//   node live-proof.mjs grid    a write elsewhere on a page with hand-set grid column styling,
//                               then the targeted undo: what comes back and what doesn't
// Pages: ZZ_SPB105.Item_SPB130 (made for this proof) and ZZ_SPB105.Item_Overview.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { req, find, pageUnit } from "./ms.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(here, "..", "..", "..", "plugins", "mendix-agentic", "skills", "studio-pro-authoring", "scripts");
const NEW = await import(pathToFileURL(path.join(SCRIPTS, "lib", "page-facts.mjs")).href);
const OLD = await import(pathToFileURL(path.join(here, "page-facts.before-spb130.mjs")).href);
const WS = "C:/Users/Josh/Mendix/spb-throwaway";
const call = (tool, args) => { const o = execFileSync("node", [path.join(SCRIPTS, "mcp-call.mjs"), "7796", tool, JSON.stringify(args)], { encoding: "utf8" }); return o.slice(o.indexOf("\n") + 1).trim(); };
const read = (pageName) => JSON.parse(call("pg_read_page", { moduleName: "ZZ_SPB105", pageName, depth: 200 }));
const patch = (pageName, patches) => call("pg_patch_page", { moduleName: "ZZ_SPB105", pageName, patches }).split("\n")[0];
const guard = (...args) => { try { return execFileSync("node", [path.join(SCRIPTS, "page-guard.mjs"), ...args], { encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: WS } }); } catch (e) { return (e.stdout || "") + (e.stderr || ""); } };
const strip = (n) => Array.isArray(n) ? n.map(strip) : n && typeof n === "object" ? Object.fromEntries(Object.entries(n).filter(([k]) => !["$ID", "$UnitID"].includes(k)).map(([k, v]) => [k, strip(v)])) : n;
const U = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function unitDiff(A, B) {
  const out = [];
  const walk = (x, y, p) => {
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (typeof x === "string" && typeof y === "string" && U.test(x) && U.test(y)) return; // ids Studio Pro regenerates on any write
    if (x && y && typeof x === "object" && typeof y === "object" && Array.isArray(x) === Array.isArray(y) && (!Array.isArray(x) || x.length === y.length)) {
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], `${p}/${k}`);
    } else out.push(`${p}: ${JSON.stringify(x)?.slice(0, 160)} -> ${JSON.stringify(y)?.slice(0, 160)}`);
  };
  walk(A, B, "");
  return out;
}
const unit = async (name) => strip((await pageUnit("ZZ_SPB105", name)).unit);
const record = (name, before) => {
  const f = path.join(here, `record-${name}-${Date.now()}.json`);
  fs.writeFileSync(f, JSON.stringify({ page: `ZZ_SPB105.${name}`, at: new Date().toISOString(), before }));
  return f;
};
const show = (label, findings) => { console.log(`${label}: ${findings.length} finding(s)`); for (const f of findings) console.log(`  ${f.kind.padEnd(9)} ${f.text}`); };

// The write: keep every caption, but change what the summary's {1} shows, drop the field's
// on-change action, and make the field always editable.
const WRITE = [
  { op: "replace", path: "/widgets/0/widgets/0/widgets/0/ct:content/parameters/0", value: { $Type: "Pages$ClientTemplateParameter", expression: "'x'", formattingInfo: { $Type: "Pages$FormattingInfo", decimalPrecision: 2, groupDigits: false, enumFormat: "Text", dateFormat: "Date" } } },
  { op: "replace", path: "/widgets/0/widgets/0/widgets/1/onChangeAction", value: { $Type: "Pages$NoClientAction" } },
  { op: "replace", path: "/widgets/0/widgets/0/widgets/1/editable", value: "Always" },
];

const mode = process.argv[2];
if (mode === "facts" || mode === "undo") {
  const before = read("Item_SPB130");
  const rec = record("Item_SPB130", before);
  const unitBefore = await unit("Item_SPB130");
  console.log(`== write to ZZ_SPB105.Item_SPB130: ${patch("Item_SPB130", WRITE)}`);
  const after = read("Item_SPB130");
  show("screen check before SPB-130", OLD.compareFacts(OLD.extractFacts(before), OLD.extractFacts(after)));
  show("screen check after SPB-130", NEW.compareFacts(NEW.extractFacts(before), NEW.extractFacts(after)));
  if (mode === "undo") {
    const out = guard("revert", rec);
    console.log(`== page-guard revert ${path.basename(rec)}\n${out.split("\n").filter((l) => l.startsWith("#")).join("\n")}`);
    const callLine = JSON.parse(out.trim().split("\n").pop());
    console.log(`operations: ${callLine.patches.map((o) => `${o.op} ${o.path || "(whole page)"}`).join("; ")}`);
    console.log(`applied: ${patch("Item_SPB130", callLine.patches)}`);
    console.log(`== page-guard check\n${guard("check", "ZZ_SPB105.Item_SPB130", rec).trim()}`);
    const d = unitDiff(unitBefore, await unit("Item_SPB130"));
    console.log(`== whole page unit through the model service, before the write vs after the undo: ${d.length ? d.join("\n") : "identical"}`);
  }
} else if (mode === "grid") {
  // stands in for Josh setting Bold by hand in Studio Pro: the connection can't write it in a column
  const { id, unit: u } = await pageUnit("ZZ_SPB105", "Item_Overview");
  const w = find(u, (x) => x.name === "txtBadge")[0];
  if (!w.appearance.designProperties.length) {
    const dp = { $ID: crypto.randomUUID(), $Type: "Pages$DesignPropertyValue", key: "Weight", value: { $ID: crypto.randomUUID(), $Type: "Pages$OptionDesignPropertyValue", option: "Bold" } };
    const contextId = crypto.randomUUID();
    await req("POST", "/model/operations", { contextId, operations: [{ type: "createElement", element: dp }, { type: "insertElement", unitId: id, targetId: w.appearance.$ID, propertyName: "designProperties", index: 0, elementId: dp.$ID }] });
    await req("PUT", `/model/unit/by-id/${id}`, { contextId });
  }
  const before = read("Item_Overview");
  console.log(`txtBadge before: ${JSON.stringify(NEW.extractFacts(before).widgets.txtBadge.designProperties)}`);
  const rec = record("Item_Overview", before);
  const unitBefore = await unit("Item_Overview");
  console.log(`== write outside the grid (the title's text): ${patch("Item_Overview", [{ op: "replace", path: "/widgets/0/widgets/0/widgets/0/ct:content", value: "Items to review (probe)" }])}`);
  show("screen check after the write", NEW.compareFacts(NEW.extractFacts(before), NEW.extractFacts(read("Item_Overview"))));
  const out = guard("revert", rec);
  console.log(`== page-guard revert ${path.basename(rec)}\n${out.split("\n").filter((l) => l.startsWith("#")).join("\n")}`);
  const callLine = JSON.parse(out.trim().split("\n").pop());
  console.log(`operations: ${callLine.patches.map((o) => `${o.op} ${o.path || "(whole page)"}`).join("; ")}`);
  console.log(`applied: ${patch("Item_Overview", callLine.patches)}`);
  console.log(`== page-guard check\n${guard("check", "ZZ_SPB105.Item_Overview", rec).trim()}`);
  const d = unitDiff(unitBefore, await unit("Item_Overview"));
  console.log(`== whole page unit, before the write vs after the undo: ${d.length ? d.join("\n") : "identical"}`);
} else {
  console.error("usage: node live-proof.mjs facts | undo | grid");
  process.exit(2);
}
