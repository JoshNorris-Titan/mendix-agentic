// JSON structure probe (SPB-027). Changes the app: every document goes into a throwaway module (default ZZ_Json),
// deleted at the end through the model service. Run only on the throwaway or a proof copy, never on a real checkout.
//   node probe-json-structures.mjs <port> --app <token name> --dir <app folder> [--module ZZ_Json] [--out <file.json>] [--keep | --clean]
// --keep leaves the documents in place (run mx check on a copy, then rerun with --clean, which only deletes them).
//
// --app is the model-service token's name, read as-is from %LOCALAPPDATA%\mendix-agentic\<name>.model-token
// (lib/model-token.mjs): a workspace's autonomous.app, or for one of the plan's proof copies the name its open-app.ps1
// gave the token (planning/tools/apps.mjs tokenAppFor: the workspace's autonomous.app, else the apps.json key). This
// script ships in the plugin, where planning/ isn't, so it can't look the name up in apps.json itself.
// --dir is the app folder, searched for the new unit on disk.
//
// MCP attempts, each recorded with the call, the reply, the MCP read-back, the model-service read-back of the tree,
// ped_check_errors (11.15: by name prefix, so a later document named with that prefix is included too; 11.12.x:
// returns "No errors found" for a type its read calls unknown, so it is not a real check there) and whether the unit is on disk:
//   1 mcp-create-snippet     create with only jsonSnippet
//   2 mcp-set-snippet        change jsonSnippet on that structure
//   3 mcp-add-elements       create with jsonSnippet, then add a tree in Studio Pro's shape with ped_update_document
//   4 mcp-ctor-elements      create with jsonSnippet and a tree whose names differ from what Studio Pro derives
//                            (so the read-back shows whether the constructor's tree or the snippet's wins)
// Model-service attempt:
//   5 ms-create              POST /model/units with jsonSnippet and the full tree in Studio Pro's shape
// Attempt 3 is "refused" when its add is refused even though its create worked. Outcomes: tree-built (tree read back equals the expected one), tree-other (a tree, but not that one), tree-empty
// (the model service shows no elements), refused, read-error. `mcpShowsTree` records whether the MCP read returned
// an `elements` key at all, separately from whether a tree exists.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { connect, resultText } from "../../../lib/mcp-rpc.mjs";
import { readModelToken } from "../../../lib/model-token.mjs";

const argv = process.argv.slice(2);
const port = argv[0];
const opt = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i > 0 ? argv[i + 1] : dflt; };
const mod = opt("module", "ZZ_Json");
const app = opt("app");
const dir = opt("dir");
const out = opt("out");
if (!port || !app || !dir) { console.error("usage: node probe-json-structures.mjs <port> --app <token name> --dir <app folder> [--module M] [--out file.json]"); process.exit(2); }

const { init, rpc } = await connect(port, { client: "mendix-agentic-probe", timeoutMs: 180000 });
const tools = (await rpc("tools/list")).tools;
const checkTakesFilters = JSON.stringify(tools.find((t) => t.name === "ped_check_errors")?.inputSchema ?? {}).includes('"filters"');
const log = { port, app, studioPro: init?.serverInfo, module: mod, started: new Date().toISOString(), attempts: [] };

// ---------- MCP ----------
async function call(tool, args) {
  const t = Date.now();
  try {
    const res = await rpc("tools/call", { name: tool, arguments: args });
    const text = resultText(res);
    return { ok: !res.isError && !/^(ERROR|Error)|operations failed|^\s*ERROR:/m.test(text), text, ms: Date.now() - t };
  } catch (e) { return { ok: false, text: `CALL FAILED ${e.message}`, ms: Date.now() - t }; }
}
const parse = (t) => { try { return JSON.parse(t); } catch { const i = t.indexOf("{"); try { return JSON.parse(t.slice(i)); } catch { return null; } } };
const T = "JsonStructures$JsonStructure";
const doc = (name) => ({ documentType: T, documentName: `${mod}.${name}` });
const errorCheck = (name) => call("ped_check_errors", checkTakesFilters
  ? { filters: { documentType: T, documentNamePrefix: `${mod}.${name}` } }
  : { documents: [doc(name)] });

// ---------- model service ----------
const { port: msPort, token } = readModelToken(app);
async function ms(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${msPort}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, body: json ?? text };
}
const msUnit = async (type, qname) => (await ms("POST", "/model/query", { elements: { type, query: qname } })).body?.elements?.[0] ?? null;

// ---------- samples and the trees Studio Pro derives (shape from SPB-027's 11.15.0 read-back) ----------
const SAMPLE = '{"orderNumber":"A-100","lines":[{"sku":"X1","quantity":2}]}';
const SAMPLE2 = '{"orderNumber":"A-100","placed":"2026-01-01T10:00:00Z","total":12.5,"lines":[{"sku":"X1","quantity":2}]}';
const el = (o) => ({ $Type: "JsonStructures$JsonElement", children: [], primitiveType: "Unknown", isDefaultType: false, minOccurs: 0, maxOccurs: 1, nillable: true, exposedItemName: "", maxLength: -1, fractionDigits: -1, totalDigits: -1, errorMessage: "", warningMessage: "", originalValue: "", ...o });
const val = (p, exp, prim, orig) => el({ elementType: "Value", primitiveType: prim, path: p, exposedName: exp, maxLength: prim === "String" ? 0 : -1, originalValue: orig });
const lines = (item = "Line", arr = "Lines") => el({ elementType: "Array", path: "(Object)|lines", exposedName: arr, children: [
  el({ elementType: "Object", path: "(Object)|lines|(Object)", exposedName: item, maxOccurs: -1, children: [
    val("(Object)|lines|(Object)|sku", "Sku", "String", '"X1"'), val("(Object)|lines|(Object)|quantity", "Quantity", "Integer", "2")] })] });
const root = (kids) => el({ elementType: "Object", path: "(Object)", exposedName: "Root", minOccurs: 1, children: kids });
const TREE1 = [root([val("(Object)|orderNumber", "OrderNumber", "String", '"A-100"'), lines()])];
const TREE2 = [root([val("(Object)|orderNumber", "OrderNumber", "String", '"A-100"'),
  val("(Object)|placed", "Placed", "DateTime", '"2026-01-01T10:00:00.0000000Z"'), val("(Object)|total", "Total", "Decimal", "12.5"), lines()])];
const TREE_ODD = [root([val("(Object)|orderNumber", "OrderNo", "String", '"A-100"'), lines("LineItem", "OrderLines")])];

// compare trees on what a person sees: every property except the $ bookkeeping ($Type kept)
const norm = (v) => Array.isArray(v) ? v.map(norm) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith("$") || k === "$Type").sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, norm(x)])) : v;
const flat = (els, acc = [], pre = "") => { for (const e of els ?? []) { acc.push(`${pre}${e.exposedName}:${e.elementType === "Value" ? e.primitiveType : e.elementType}`); flat(e.children, acc, `${pre}${e.exposedName}/`); } return acc; };
const withIds = (v) => Array.isArray(v) ? v.map(withIds) : v && typeof v === "object" ? { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withIds(x)])), ...(v.$Type && { $ID: crypto.randomUUID() }) } : v;

function onDisk(unitId) {
  if (!unitId) return null;
  const f = path.join(dir, "mprcontents", unitId.slice(0, 2), unitId.slice(2, 4), `${unitId}.mxunit`);
  return fs.existsSync(f) ? { file: f, bytes: fs.statSync(f).size, modified: fs.statSync(f).mtime.toISOString() } : { file: f, missing: true };
}

async function attempt(name, docName, steps, expectTree) {
  const replies = [];
  for (const s of steps) {
    const r = s.ms ? await (async () => { const t = Date.now(); const x = await ms(...s.ms); return { ok: x.status === 200, text: JSON.stringify(x.body).slice(0, 3000), status: x.status, ms: Date.now() - t }; })()
      : await call(...s);
    replies.push({ call: s.ms ? { method: s.ms[0], path: s.ms[1], body: s.ms[2] } : { tool: s[0], args: s[1] }, ...r, text: r.text.slice(0, 3000) });
    if (!r.ok) break;
  }
  const accepted = replies.every((r) => r.ok);
  const mcpRead = await call("ped_read_document", { ...doc(docName), paths: ["/"] });
  const mcpJson = mcpRead.ok ? parse(mcpRead.text) : null;
  const mcpShowsTree = JSON.stringify(mcpJson ?? {}).includes('"elements"');
  const unit = await msUnit(T, `${mod}.${docName}`);
  const check = await errorCheck(docName);
  const disk = onDisk(unit?.$ID);
  let outcome;
  if (!accepted) outcome = "refused";
  else if (!unit) outcome = "read-error";
  else if (!unit.elements?.length) outcome = "tree-empty";
  else outcome = JSON.stringify(norm(unit.elements)) === JSON.stringify(norm(expectTree)) ? "tree-built" : "tree-other";
  const entry = { name, docName, replies, accepted, mcpRead: mcpRead.text.slice(0, 3000), mcpShowsTree, snippet: unit?.jsonSnippet,
    tree: flat(unit?.elements), expectedTree: flat(expectTree), modelServiceUnit: unit, errorCheck: { args: checkTakesFilters ? "filters" : "documents", text: check.text.slice(0, 3000) }, disk, outcome };
  log.attempts.push(entry);
  console.log(`\n=== ${name}: ${outcome} (MCP shows tree: ${mcpShowsTree})\n${replies.map((r) => `${r.call.tool ?? r.call.method + " " + r.call.path}: ${r.ok ? "ok" : "FAILED"} ${r.text.slice(0, 250)}`).join("\n")}\ntree: ${entry.tree.join(" | ") || "(none)"}\nerror check: ${check.text.slice(0, 200)}\ndisk: ${JSON.stringify(disk)}`);
}

// ---------- run ----------
if (argv.includes("--clean")) { await cleanup(); finish(); }
const mods = await call("list_modules", {});
// the probe owns its module: refuse one that already exists, so --clean only ever deletes what a probe made
if (new RegExp(`"${mod}"`).test(mods.text)) { log.blocked = `module ${mod} already exists; pick another --module or run --clean if a probe left it`; finish(); }
{
  const r = await call("ped_create_module", { moduleName: mod });
  log.moduleCreate = r;
  if (!r.ok) { log.blocked = `module not created: ${r.text}`; finish(); }
}
// a module MCP has just created can take a moment to show up in the model service (seen on 11.12.2)
let modUnit = null;
for (let i = 0; i < 10 && !modUnit; i++) { modUnit = await msUnit("Projects$Module", mod); if (!modUnit) await new Promise((r) => setTimeout(r, 1000)); }
log.moduleLookupTries = modUnit ? "found" : "not found after 10 s";
if (!modUnit) { log.blocked = "module not found through the model service"; finish(); }
const create = (name, content) => ["ped_create_document", { documents: [{ documentType: T, moduleName: mod, documentName: name, documentContent: { $Type: T, ...content } }] }];

await attempt("1 mcp-create-snippet", "JSON_Order", [create("JSON_Order", { jsonSnippet: SAMPLE })], TREE1);
await attempt("2 mcp-set-snippet", "JSON_Order", [["ped_update_document", { ...doc("JSON_Order"), operations: [{ path: "/jsonSnippet", operation: { type: "set", value: SAMPLE2 } }] }]], TREE2);
await attempt("3 mcp-add-elements", "JSON_OrderAdd", [create("JSON_OrderAdd", { jsonSnippet: SAMPLE }), ["ped_update_document", { ...doc("JSON_OrderAdd"), operations: [{ path: "/elements", operation: { type: "add", value: TREE1[0] } }] }]], TREE1);
await attempt("4 mcp-ctor-elements", "JSON_OrderCtor", [create("JSON_OrderCtor", { jsonSnippet: SAMPLE, elements: TREE_ODD })], TREE1);
log.ctorNote = "attempt 4's tree uses names Studio Pro would not derive (OrderNo, OrderLines, LineItem): tree-built means the snippet's tree won; a tree with those names means the constructor's tree was kept";
const msUnitJson = withIds({ $Type: T, name: "JSON_OrderMs", documentation: "", excluded: false, exportLevel: "Hidden", jsonSnippet: SAMPLE2, elements: TREE2 });
await attempt("5 ms-create", "JSON_OrderMs", [{ ms: ["POST", "/model/units", { unitJson: msUnitJson, containerId: modUnit.$ID }] }], TREE2);

if (argv.includes("--keep")) { log.kept = true; finish(); }
await cleanup();
finish();

// ---------- clean up through the model service ----------
async function cleanup() {
log.cleanup = [];
for (const n of ["JSON_Order", "JSON_OrderAdd", "JSON_OrderCtor", "JSON_OrderMs"]) {
  const u = await msUnit(T, `${mod}.${n}`);
  if (u) log.cleanup.push({ doc: n, status: (await ms("DELETE", `/model/unit/by-id/${u.$ID}`)).status });
}
const m2 = await msUnit("Projects$Module", mod);
if (m2) log.cleanup.push({ module: mod, status: (await ms("DELETE", `/model/unit/by-id/${m2.$ID}`)).status });
log.moduleLeft = new RegExp(`"${mod}"`).test((await call("list_modules", {})).text);
}

function finish() {
  log.ended = new Date().toISOString();
  console.log("\n--- summary");
  for (const a of log.attempts) console.log(`${a.name.padEnd(22)} ${a.outcome.padEnd(11)} mcpShowsTree=${a.mcpShowsTree} onDisk=${a.disk ? !a.disk.missing : "-"} check=${(a.errorCheck?.text ?? "").slice(0, 40)}`);
  if (log.cleanup) console.log(`cleanup: ${JSON.stringify(log.cleanup)}; ${mod} left: ${log.moduleLeft}`);
  if (log.blocked) console.log(`BLOCKED: ${log.blocked}`);
  if (out) fs.writeFileSync(out, JSON.stringify(log, null, 2));
  process.exit(log.blocked ? 1 : 0);
}
