// SPB-029 probe: import and export mappings on a JSON structure, on a throwaway or proof copy. Never a real checkout.
//   node probe-json-mappings.mjs <app from apps.json> --out <file.json> [--keep | --clean]
// Uses MCP for the module and entities (domain model writes work on every version) and the model service for the
// structure (json.mjs) and the mappings. Records, per step: the call, the reply, the read-back, and the error checks.
// Sample: {"orderNumber":"A-100","lines":[{"sku":"X1","quantity":2}],"tags":["rush"]}
// Entities (non-persistent, module ZZ_Map): Order(OrderNumber), Line(Sku, Quantity), Tag(Value);
// associations Line_Order (Line -> Order) and Tag_Order (Tag -> Order): an item points to its parent.
// Mappings: IMM_Order (import) and EMM_Order (export), arrays left unmapped, items on the association to the root.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { createStructure, findStructure } from "../../plugins/mendix-agentic/skills/autonomous/scripts/json.mjs";

const [app] = process.argv.slice(2);
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const apps = JSON.parse(fs.readFileSync(new URL("./apps.json", import.meta.url), "utf8")).apps;
const a = apps[app];
if (!a) { console.error("usage: node probe-json-mappings.mjs <app> --out f.json [--keep|--clean]"); process.exit(2); }
const dir = path.dirname(a.mpr);
const [msPort, token] = fs.readFileSync(path.join(process.env.LOCALAPPDATA, "spb-box", `${app}.model-token`), "utf8").trim().split(" ");
async function req(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${msPort}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(120000) });
  const t = await r.text(); if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${t.slice(0, 600)}`);
  try { return JSON.parse(t); } catch { return t; }
}
const MOD = "ZZ_Map";
const q = async (type, name) => (await req("POST", "/model/query", { elements: { type, query: name } }))?.elements?.find((u) => (u.$QualifiedName ?? u.name) === name || u.name === name);
const m = {
  query: (x) => req("POST", "/model/query", x),
  list: (type) => req("GET", `/model/units?documentType=${encodeURIComponent(type)}`),
  async create(unit, mod) { const c = await q("Projects$Module", mod); return req("POST", "/model/units", { unitJson: unit, containerId: c.$ID }); },
};
const { rpc } = await connect(a.port, { client: "spb-029-probe", timeoutMs: 120000 });
const mcp = async (name, args) => { const r = await rpc("tools/call", { name, arguments: args }); const text = resultText(r); return { ok: !r.isError && !/^(ERROR|Error)|failed|ERROR:/m.test(text), text }; };
const tools = (await rpc("tools/list")).tools;
const checkTakesFilters = JSON.stringify(tools.find((t) => t.name === "ped_check_errors")?.inputSchema ?? {}).includes('"filters"');

const log = { app, version: a.version ?? "11.12.6", started: new Date().toISOString(), steps: [] };
const step = async (name, fn) => {
  try { const r = await fn(); log.steps.push({ name, ok: true, result: r }); console.log(`${name}: ok`); return r; }
  catch (e) { log.steps.push({ name, ok: false, error: e.message }); console.log(`${name}: FAILED ${e.message.slice(0, 400)}`); return null; }
};
const ids = (v) => Array.isArray(v) ? v.map(ids) : v && typeof v === "object" ? { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ids(x)])), ...(v.$Type && { $ID: crypto.randomUUID() }) } : v;

const SAMPLE = '{"orderNumber":"A-100","lines":[{"sku":"X1","quantity":2}],"tags":["rush"]}';
const TY = { String: "DataTypes$StringType", Integer: "DataTypes$IntegerType" };

// a mapping tree, import or export, mirroring the JSON tree
function mappingTree(kind) {
  const P = kind === "import" ? "ImportMappings$Import" : "ExportMappings$Export";
  const common = { documentation: "", xmlPath: "", nillable: true, isDefaultType: false };
  const obj = (o) => ({ $Type: `${P}ObjectMappingElement`, mappingMicroflowCall: null, children: [], ...common, minOccurs: 0, maxOccurs: 1, entity: "", association: "",
    objectHandling: kind === "import" ? "Create" : "Parameter", objectHandlingBackup: kind === "import" ? "Create" : "Error", objectHandlingBackupAllowOverride: false, ...o });
  const val = (jsonPath, exposedName, prim, attribute) => ({ $Type: `${P}ValueMappingElement`, type: { $Type: TY[prim] }, documentation: "", elementType: "Value", jsonPath, xmlPath: "",
    minOccurs: 0, maxOccurs: 1, nillable: true, exposedName, isKey: false, isXmlAttribute: false, xmlPrimitiveType: prim, isContent: false, attribute, converter: "",
    maxLength: prim === "String" ? 0 : -1, fractionDigits: -1, totalDigits: -1, originalValue: "" });
  const root = obj({ elementType: "Object", jsonPath: "(Object)", exposedName: "Root", minOccurs: 1, entity: `${MOD}.Order`,
    ...(kind === "export" && { objectHandling: "Parameter", objectHandlingBackup: "Error" }) });
  root.children.push(val("(Object)|orderNumber", "OrderNumber", "String", `${MOD}.Order.OrderNumber`));
  const lines = obj({ elementType: "Array", jsonPath: "(Object)|lines", exposedName: "Lines" });
  lines.children.push(obj({ elementType: "Object", jsonPath: "(Object)|lines|(Object)", exposedName: "Line", maxOccurs: -1, entity: `${MOD}.Line`, association: `${MOD}.Line_Order`,
    children: [val("(Object)|lines|(Object)|sku", "Sku", "String", `${MOD}.Line.Sku`), val("(Object)|lines|(Object)|quantity", "Quantity", "Integer", `${MOD}.Line.Quantity`)] }));
  const tags = obj({ elementType: "Array", jsonPath: "(Object)|tags", exposedName: "Tags" });
  tags.children.push(obj({ elementType: "Wrapper", jsonPath: "(Object)|tags|(Wrapper)", exposedName: "Tag", maxOccurs: -1, entity: `${MOD}.Tag`, association: `${MOD}.Tag_Order`,
    children: [val("(Object)|tags|(Wrapper)|(Value)", "Value", "String", `${MOD}.Tag.Value`)] }));
  root.children.push(lines, tags);
  return root;
}
const mappingUnit = (kind, name) => ids({
  $Type: kind === "import" ? "ImportMappings$ImportMapping" : "ExportMappings$ExportMapping", name, documentation: "", excluded: false, exportLevel: "Hidden",
  rootMappingElements: [mappingTree(kind)], mappingSourceReference: null, xmlSchema: "", jsonStructure: `${MOD}.JSON_Order`, rootElementName: "",
  importedWebService: "", serviceName: "", operationName: "", messageDefinition: "", messageDefinition2: "", publicName: "",
  ...(kind === "import" ? { parameterType: { $Type: "DataTypes$UnknownType" }, useSubtransactionsForMicroflows: false } : { parameterName: "", isHeader: false, nullValueOption: "LeaveOutElement" }),
});

try {
  if (process.argv.includes("--clean")) {
    const c = await q("Projects$Module", MOD);
    if (c) await step("delete module", () => req("DELETE", `/model/unit/by-id/${c.$ID}`));
    log.moduleLeft = (await mcp("list_modules", {})).text.includes(`"${MOD}"`);
  } else {
    if ((await mcp("list_modules", {})).text.includes(`"${MOD}"`)) throw new Error(`${MOD} exists; run --clean first`);
    await step("module (MCP)", async () => { const r = await mcp("ped_create_module", { moduleName: MOD }); if (!r.ok) throw new Error(r.text); return r.text; });
    const dm = { documentType: "DomainModels$DomainModel", documentName: MOD };
    const ent = (name, attrs) => ({ path: "/entities", operation: { type: "add", value: { $Type: "DomainModels$Entity", name, persistable: false, attributes: attrs.map(([n, t]) => ({ name: n, type: t })) } } });
    await step("entities (MCP)", async () => { const r = await mcp("ped_update_document", { ...dm, operations: [ent("Order", [["OrderNumber", "String"]]), ent("Line", [["Sku", "String"], ["Quantity", "Integer"]]), ent("Tag", [["Value", "String"]])] }); if (!r.ok) throw new Error(r.text); return r.text; });
    await step("associations (MCP)", async () => {
      const es = JSON.parse((await mcp("ped_read_document", { ...dm, paths: ["/entities"] })).text.replace(/^[^{[]*/, ""));
      const list = es.results?.[0]?.result ?? es;
      const at = (n) => list.findIndex((e) => e.name === n);
      const assoc = (name, from, to) => ({ path: "/associations", operation: { type: "add", value: { $Type: "DomainModels$Association", name, parentEntity: `$id(/entities/${at(from)})`, childEntity: `$id(/entities/${at(to)})` } } });
      const r = await mcp("ped_update_document", { ...dm, operations: [assoc("Line_Order", "Line", "Order"), assoc("Tag_Order", "Tag", "Order")] }); if (!r.ok) throw new Error(r.text); return r.text;
    });
    await step("JSON structure (json.mjs, model service)", async () => (await createStructure(m, `${MOD}.JSON_Order`, SAMPLE)).fields);
    for (const [kind, name] of [["import", "IMM_Order"], ["export", "EMM_Order"]]) {
      await step(`${kind} mapping over MCP (constructor)`, async () => { const r = await mcp("ped_create_document", { documents: [{ documentType: kind === "import" ? "ImportMappings$ImportMapping" : "ExportMappings$ExportMapping", moduleName: MOD, documentName: `${name}_Mcp`, documentContent: { $Type: kind === "import" ? "ImportMappings$ImportMapping" : "ExportMappings$ExportMapping" } }] }); if (!r.ok) throw new Error(r.text); return r.text; });
      await step(`${kind} mapping (model service)`, async () => (await req("POST", "/model/units", { unitJson: mappingUnit(kind, name), containerId: (await q("Projects$Module", MOD)).$ID })).$QualifiedName);
      const type = kind === "import" ? "ImportMappings$ImportMapping" : "ExportMappings$ExportMapping";
      await step(`${kind} mapping read-back`, async () => {
        const u = (await req("POST", "/model/query", { elements: { type, query: `${MOD}.${name}` } }))?.elements?.[0];
        if (!u) throw new Error("not found");
        const flat = []; const walk = (e, d) => { flat.push(`${" ".repeat(d)}${e.$Type.split("$")[1]} ${e.jsonPath} entity=${e.entity ?? ""} assoc=${e.association ?? ""} attr=${e.attribute ?? ""}`); (e.children ?? []).forEach((c) => walk(c, d + 1)); };
        u.rootMappingElements.forEach((e) => walk(e, 0));
        const file = path.join(dir, "mprcontents", u.$ID.slice(0, 2), u.$ID.slice(2, 4), `${u.$ID}.mxunit`);
        return { id: u.$ID, tree: flat, onDisk: fs.existsSync(file) };
      });
      await step(`${kind} mapping: MCP read`, async () => (await mcp("ped_read_document", { documentType: type, documentName: `${MOD}.${name}`, paths: ["/"] })).text.slice(0, 600));
      await step(`${kind} mapping: ped_check_errors`, async () => (await mcp("ped_check_errors", checkTakesFilters ? { filters: { documentType: type, documentNamePrefix: `${MOD}.${name}` } } : { documents: [{ documentType: type, documentName: `${MOD}.${name}` }] })).text.slice(0, 1500));
    }
    if (!process.argv.includes("--keep")) { const c = await q("Projects$Module", MOD); if (c) await step("delete module", () => req("DELETE", `/model/unit/by-id/${c.$ID}`)); }
  }
} catch (e) { log.error = e.message; console.log(`ERROR ${e.message}`); process.exitCode = 1; }
log.ended = new Date().toISOString();
if (opt("out")) fs.writeFileSync(opt("out"), JSON.stringify(log, null, 2));
process.exit();
