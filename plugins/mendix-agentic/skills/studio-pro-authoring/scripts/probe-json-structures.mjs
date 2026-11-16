// JSON structure probe (SPB-027). Changes the app: every document goes into a throwaway module (default
// ZZ_Json) that is deleted afterwards. Run only on the throwaway or a proof copy, never on a real checkout.
//   node probe-json-structures.mjs <port> [--module ZZ_Json] [--suffix A] [--out <file.json>]
//
// Attempts, each recorded with the call, the reply, the read-back of /elements and the error check:
//   1 create-snippet       create a structure with only jsonSnippet; does Studio Pro build the element tree?
//   2 set-snippet          change jsonSnippet on that structure; does the tree follow?
//   3 create-then-elements create with jsonSnippet, then add an explicit element tree with ped_update_document
//   4 create-with-elements create with jsonSnippet and an elements tree in the constructor
// Outcomes: tree-built (elements match the sample), tree-empty, tree-partial, refused, read-error.
import fs from "node:fs";
import { connect, resultText } from "../../../lib/mcp-rpc.mjs";

const argv = process.argv.slice(2);
const port = argv[0];
const opt = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i > 0 ? argv[i + 1] : dflt; };
const mod = opt("module", "ZZ_Json");
const sfx = opt("suffix", "");
const out = opt("out");
if (!port) { console.error("usage: node probe-json-structures.mjs <port> [--module M] [--suffix S] [--out file.json]"); process.exit(2); }

const { init, rpc } = await connect(port, { client: "mendix-agentic-probe", timeoutMs: 180000 });
const tools = (await rpc("tools/list")).tools;
const checkTakesFilters = JSON.stringify(tools.find((t) => t.name === "ped_check_errors")?.inputSchema ?? {}).includes('"filters"');
const log = { port, studioPro: init?.serverInfo, module: mod, started: new Date().toISOString(), attempts: [] };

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

// the sample from integrations.md, and the tree Studio Pro should derive from it
const SAMPLE = '{"orderNumber":"A-100","lines":[{"sku":"X1","quantity":2}]}';
const SAMPLE2 = '{"orderNumber":"A-100","placed":"2026-01-01T10:00:00Z","total":12.5,"lines":[{"sku":"X1","quantity":2}]}';
const EXPECT1 = ["(Object)", "orderNumber:String", "lines:Array", "lines/(Object)", "lines/sku:String", "lines/quantity:Integer"];

// flatten a read-back tree into "name:type" lines so versions compare
function flatten(el, prefix = "", acc = []) {
  if (!el || typeof el !== "object") return acc;
  const kids = el.children ?? [];
  for (const k of Array.isArray(kids) ? kids : []) {
    const name = k.exposedName || "";
    const kind = k.elementType === "Value" ? (k.primitiveType ?? "?") : (k.elementType ?? "?");
    acc.push(name ? `${prefix}${name}:${kind}` : `${prefix}(${kind})`);
    flatten(k, name ? `${prefix}${name}/` : prefix, acc);
  }
  return acc;
}
async function readTree(name) {
  const r = await call("ped_read_document", { ...doc(name), paths: ["/"] });
  const j = r.ok ? parse(r.text) : null;
  let root = j;
  // unwrap: results[0].result, or the document itself
  if (root?.results) root = root.results[0]?.result;
  if (root?.result) root = root.result;
  const elements = root?.elements ?? [];
  const flat = [];
  for (const e of Array.isArray(elements) ? elements : []) {
    flat.push(`(${e.elementType ?? "?"})`);
    flatten(e, "", flat);
  }
  return { ok: r.ok, raw: r.text, snippet: root?.jsonSnippet, flat };
}
const errorCheck = () => call("ped_check_errors", checkTakesFilters
  ? { filters: { documentType: T, documentNamePrefix: mod } }
  : { documents: [{ documentType: "JsonStructures$JsonStructure", documentName: mod }] });

function classify(flat, expect) {
  if (!flat.length) return "tree-empty";
  const missing = expect.filter((e) => !flat.includes(e));
  return missing.length ? "tree-partial" : "tree-built";
}
async function attempt(name, docName, steps, expect) {
  const replies = [];
  for (const [tool, args] of steps) { const r = await call(tool, args); replies.push({ tool, args, ok: r.ok, text: r.text.slice(0, 3000), ms: r.ms }); if (!r.ok) break; }
  const accepted = replies.every((r) => r.ok);
  const tree = await readTree(docName);
  const check = await errorCheck();
  const outcome = !accepted ? "refused" : !tree.ok ? "read-error" : classify(tree.flat, expect);
  const entry = { name, docName, replies, accepted, snippet: tree.snippet, tree: tree.flat, expected: expect, readBack: tree.raw.slice(0, 8000), errorCheck: check.text.slice(0, 3000), outcome };
  log.attempts.push(entry);
  console.log(`\n=== ${name}: ${outcome}\n${replies.map((r) => `${r.tool}: ${r.ok ? "ok" : "FAILED"} ${r.text.slice(0, 300)}`).join("\n")}\ntree: ${tree.flat.join(" | ") || "(none)"}\nerror check: ${check.text.slice(0, 300)}`);
  return entry;
}

const mods = await call("list_modules", {});
if (!new RegExp(`\\b${mod}\\b`).test(mods.text)) {
  const r = await call("ped_create_module", { moduleName: mod });
  log.moduleCreate = r;
  if (!r.ok) { log.blocked = `module not created: ${r.text}`; finish(); }
}
const create = (name, content) => ["ped_create_document", { documents: [{ documentType: T, moduleName: mod, documentName: name, documentContent: { $Type: T, ...content } }] }];

const n1 = `JSON_Order${sfx}`;
await attempt("1 create-snippet", n1, [create(n1, { jsonSnippet: SAMPLE })], EXPECT1);
await attempt("2 set-snippet", n1, [["ped_update_document", { ...doc(n1), operations: [{ path: "/jsonSnippet", operation: { type: "set", value: SAMPLE2 } }] }]],
  [...EXPECT1, "placed:DateTime", "total:Decimal"]);

// an explicit tree, written the way Studio Pro would derive it from SAMPLE
const val = (name, path, prim, orig) => ({ $Type: "JsonStructures$JsonElement", elementType: "Value", primitiveType: prim, exposedName: name, path, originalValue: orig, minOccurs: 0, maxOccurs: 1, nillable: true });
const TREE = [{
  $Type: "JsonStructures$JsonElement", elementType: "Object", path: "(Object)", exposedName: "Root", minOccurs: 0, maxOccurs: 1, nillable: true,
  children: [
    val("orderNumber", "(Object)|orderNumber", "String", "A-100"),
    { $Type: "JsonStructures$JsonElement", elementType: "Array", path: "(Object)|lines", exposedName: "lines", minOccurs: 0, maxOccurs: 1, nillable: true,
      children: [{ $Type: "JsonStructures$JsonElement", elementType: "Object", path: "(Object)|lines|(Object)", exposedName: "linesItem", minOccurs: 0, maxOccurs: -1, nillable: true,
        children: [val("sku", "(Object)|lines|(Object)|sku", "String", "X1"), val("quantity", "(Object)|lines|(Object)|quantity", "Integer", "2")] }] },
  ],
}];
const EXPECT_TREE = ["(Object)", "orderNumber:String", "lines:Array", "lines/linesItem:Object", "lines/linesItem/sku:String", "lines/linesItem/quantity:Integer"];
const n3 = `JSON_OrderTree${sfx}`;
await attempt("3 create-then-elements", n3, [create(n3, { jsonSnippet: SAMPLE }), ["ped_update_document", { ...doc(n3), operations: [{ path: "/elements", operation: { type: "add", value: TREE[0] } }] }]], EXPECT_TREE);
const n4 = `JSON_OrderCtor${sfx}`;
await attempt("4 create-with-elements", n4, [create(n4, { jsonSnippet: SAMPLE, elements: TREE })], EXPECT_TREE);
finish();

function finish() {
  log.ended = new Date().toISOString();
  console.log("\n--- summary");
  for (const a of log.attempts) console.log(`${a.name.padEnd(26)} ${a.outcome}`);
  if (log.blocked) console.log(`BLOCKED: ${log.blocked}`);
  if (out) fs.writeFileSync(out, JSON.stringify(log, null, 2));
  process.exit(log.blocked ? 1 : 0);
}
