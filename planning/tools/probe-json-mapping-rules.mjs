// SPB-029 evidence for the mapping rules: on a throwaway or proof copy, make good mappings with json.mjs's
// createMappings (import, then export in a second call, which must reuse the entities), then broken variants that
// each break one rule, and record Studio Pro's own check on each. `mx check` on a copy then judges them all.
//   node probe-json-mapping-rules.mjs <app> --out <file.json> [--keep | --clean]
// Module ZZ_MapRules is made over MCP first. Variants (export unless named):
//   bad_create   an item with objectHandling Create            ("Export Object Mappings cannot have ObjectHandling set to 'Create'")
//   bad_owner    a single nested object's association owned by the child   (CE0295 "Association ... is not allowed")
//   bad_nolist   the list level left out                        ("no child mapping matching schema element")
//   bad_implist  import with an unmapped list level            ("No entity selected")
// Also: Studio Pro's check on a mapping name that doesn't exist, and an MCP create and read of a mapping.
import fs from "node:fs";
import crypto from "node:crypto";
import { copyClient } from "./copy-client.mjs";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { createStructure, createMappings } from "../../plugins/mendix-agentic/skills/autonomous/scripts/json.mjs";

const [app] = process.argv.slice(2);
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const a = JSON.parse(fs.readFileSync(new URL("./apps.json", import.meta.url), "utf8")).apps[app];
const m = copyClient(app);
const MOD = "ZZ_MapRules";
const { rpc } = await connect(a.port, { client: "spb-029-rules", timeoutMs: 120000 });
const mcp = async (name, args) => resultText(await rpc("tools/call", { name, arguments: args })).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
const filters = JSON.stringify((await rpc("tools/list")).tools.find((t) => t.name === "ped_check_errors")?.inputSchema ?? {}).includes('"filters"');
const check = (type, qn) => mcp("ped_check_errors", filters ? { filters: { documentType: type, documentNamePrefix: qn } } : { documents: [{ documentType: type, documentName: qn }] });
const IMP = "ImportMappings$ImportMapping", EXP = "ExportMappings$ExportMapping";
const log = { app, started: new Date().toISOString(), steps: {} };
const ids = (v) => Array.isArray(v) ? v.map(ids) : v && typeof v === "object" ? { ...Object.fromEntries(Object.entries(v).filter(([k]) => !["$ID", "$UnitID", "$BaseTypes", "$ModuleName", "$QualifiedName", "$ContainerID"].includes(k)).map(([k, x]) => [k, ids(x)])), ...(v.$Type && { $ID: crypto.randomUUID() }) } : v;
const SAMPLE = JSON.stringify({ orderNumber: "A-100", customer: { name: "Ann" }, lines: [{ sku: "X1", quantity: 2 }] });

try {
  if (process.argv.includes("--clean")) {
    for (const type of [IMP, EXP, "JsonStructures$JsonStructure"]) for (const u of (await m.list(type)).filter((x) => x.$ModuleName === MOD)) await m.remove(u.$ID);
    const id = await m.moduleId(MOD).catch(() => null);
    if (id) await m.remove(id);
    log.moduleLeft = (await mcp("list_modules", {})).includes(`"${MOD}"`);
    console.log(`clean: ${MOD} left: ${log.moduleLeft}`);
  } else {
    log.steps.mcpCreate = await mcp("ped_create_document", { documents: [{ documentType: IMP, moduleName: "ZZ_Nowhere", documentName: "IMM_X", documentContent: { $Type: IMP } }] });
    log.steps.mcpRead = await mcp("ped_read_document", { documentType: IMP, documentName: "ZZ_Nowhere.IMM_X", paths: ["/"] });
    log.steps.checkMissing = await check(IMP, "ZZ_Nowhere.IMM_DoesNotExist");
    log.steps.module = await mcp("ped_create_module", { moduleName: MOD });
    await createStructure(m, `${MOD}.JSON_Order`, SAMPLE);
    log.steps.import = await createMappings(m, `${MOD}.JSON_Order`, { importName: `${MOD}.IMM_Order` });
    log.steps.export = await createMappings(m, `${MOD}.JSON_Order`, { exportName: `${MOD}.EMM_Order` });
    if (!log.steps.export.reused) throw new Error("the export call should have reused the import's entities");
    const good = async (type, qn) => (await m.query({ elements: { type, query: qn } })).elements[0];
    const exp = await good(EXP, `${MOD}.EMM_Order`), imp = await good(IMP, `${MOD}.IMM_Order`);
    const dm = (await m.list("DomainModels$DomainModel")).find((u) => u.$ModuleName === MOD);
    const dmu = await m.get(dm.$ID);
    // bad_owner needs an association owned by the child: Customer -> Order
    const idOf = Object.fromEntries(dmu.entities.map((e) => [e.name, e.$ID]));
    const assoc = ids({ $Type: "DomainModels$Association", name: "Customer_OrderBad", documentation: "", exportLevel: "Hidden", type: "Reference", owner: "Default", storageFormat: "Column", parent: idOf.Customer, child: idOf.Order, parentConnection: { x: 50, y: 0 }, childConnection: { x: 50, y: 100 },
      deleteBehavior: { $Type: "DomainModels$AssociationDeleteBehavior", parentErrorMessage: null, childErrorMessage: null, parentDeleteBehavior: "DeleteMeButKeepReferences", childDeleteBehavior: "DeleteMeButKeepReferences" } });
    await m.ops(dm.$ID, [{ type: "createElement", element: assoc }, { type: "insertElement", unitId: dm.$ID, targetId: dm.$ID, propertyName: "associations", index: dmu.associations.length, elementId: assoc.$ID }]);
    const variant = async (name, base, type, change) => {
      const raw = structuredClone(base); change(raw.rootMappingElements[0]); const u = ids(raw); u.name = name;
      await m.create(u, MOD);
      await new Promise((r) => setTimeout(r, 3000));
      log.steps[name] = await check(type, `${MOD}.${name}`);
      console.log(`${name}: ${log.steps[name].split("\n").slice(2).join(" | ") || log.steps[name]}`);
    };
    const find = (el, path) => el.jsonPath === path ? el : (el.children ?? []).map((c) => find(c, path)).find(Boolean);
    await variant("EMM_bad_create", exp, EXP, (r) => { find(r, "(Object)|lines|(Object)").objectHandling = "Create"; find(r, "(Object)|lines|(Object)").objectHandlingBackup = "Create"; });
    await variant("EMM_bad_owner", exp, EXP, (r) => { find(r, "(Object)|customer").association = `${MOD}.Customer_OrderBad`; });
    await variant("EMM_bad_nolist", exp, EXP, (r) => { r.children = r.children.flatMap((c) => c.elementType === "Array" ? c.children : [c]); });
    await variant("IMM_bad_implist", imp, IMP, (r) => { const item = find(r, "(Object)|lines|(Object)"); r.children = r.children.map((c) => c === item ? { ...structuredClone(item), $Type: item.$Type, elementType: "Array", jsonPath: "(Object)|lines", exposedName: "Lines", entity: "", association: "", minOccurs: 0, maxOccurs: 1, children: [item] } : c); });
    log.steps.goodImportCheck = await check(IMP, `${MOD}.IMM_Order`);
    log.steps.goodExportCheck = await check(EXP, `${MOD}.EMM_Order`);
    console.log(`MCP create: ${log.steps.mcpCreate.split("\n").pop()}\nMCP read: ${log.steps.mcpRead}\ncheck on a missing mapping: ${log.steps.checkMissing}`);
  }
} catch (e) { log.error = e.message; console.log(`ERROR ${e.message}`); process.exitCode = 1; }
log.ended = new Date().toISOString();
if (opt("out")) fs.writeFileSync(opt("out"), JSON.stringify(log, null, 2));
process.exit();
