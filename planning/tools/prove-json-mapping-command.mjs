// SPB-029 live proof of json.mjs's mapping command logic (createMappings) on a throwaway or proof copy.
//   node prove-json-mapping-command.mjs <app> --out <file.json> [--keep | --clean]
// The module ZZ_MapCmd is made over MCP first (ped_create_module). Steps: JSON structure from a rich sample, then the
// mapping entities and both mappings, read back, the unit files on disk, and Studio Pro's own error check where it
// knows mappings (11.15; on 11.12.x it doesn't, and mx check is the judge). --clean deletes the module's documents
// one at a time, then the module.
import fs from "node:fs";
import path from "node:path";
import { copyClient } from "./copy-client.mjs";
import { connect, resultText } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";
import { createStructure, createMappings } from "../../plugins/mendix-agentic/skills/autonomous/scripts/json.mjs";

const [app] = process.argv.slice(2);
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const a = JSON.parse(fs.readFileSync(new URL("./apps.json", import.meta.url), "utf8")).apps[app];
const dir = path.dirname(a.mpr);
const m = copyClient(app);
const MOD = "ZZ_MapCmd";
const { rpc } = await connect(a.port, { client: "spb-029-proof", timeoutMs: 120000 });
const mcp = async (name, args) => resultText(await rpc("tools/call", { name, arguments: args })).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "").trim();
const filters = JSON.stringify((await rpc("tools/list")).tools.find((t) => t.name === "ped_check_errors")?.inputSchema ?? {}).includes('"filters"');
const log = { app, started: new Date().toISOString(), steps: [] };
const step = async (name, fn) => { try { const r = await fn(); log.steps.push({ name, ok: true, result: r }); console.log(`${name}: ok`); return r; } catch (e) { log.steps.push({ name, ok: false, error: e.message }); console.log(`${name}: FAILED ${e.message.slice(0, 500)}`); return null; } };
const SAMPLE = JSON.stringify({ orderNumber: "A-100", id: 7, placed: "2026-01-01T10:00:00Z", total: 12.5, paid: true, big: 3000000000,
  customer: { name: "Ann", address: { city: "Tulsa" } }, lines: [{ sku: "X1", quantity: 2, tags: ["gift"] }], tags: ["rush"] });

try {
  if (process.argv.includes("--clean")) {
    for (const type of ["ImportMappings$ImportMapping", "ExportMappings$ExportMapping", "JsonStructures$JsonStructure"])
      for (const u of (await m.list(type)).filter((x) => x.$ModuleName === MOD)) await step(`delete ${u.$QualifiedName}`, () => m.remove(u.$ID));
    const id = await m.moduleId(MOD).catch(() => null);
    if (id) await step("delete module", () => m.remove(id));
    log.moduleLeft = (await mcp("list_modules", {})).includes(`"${MOD}"`);
  } else {
    if ((await mcp("list_modules", {})).includes(`"${MOD}"`)) throw new Error(`${MOD} exists; run --clean first`);
    await step("module (MCP)", () => mcp("ped_create_module", { moduleName: MOD }));
    await step("JSON structure", async () => (await createStructure(m, `${MOD}.JSON_Order`, SAMPLE)).fields);
    const r = await step("mapping entities and mappings", async () => {
      const x = await createMappings(m, `${MOD}.JSON_Order`, { importName: `${MOD}.IMM_Order`, exportName: `${MOD}.EMM_Order` });
      return { entities: x.entities.map((e) => `${e.name}(${e.attributes.map((t) => `${t.name}:${t.type}`).join(", ")})`), associations: x.associations.map((s) => s.name), mappings: x.mappings };
    });
    if (r) console.log(JSON.stringify(r, null, 1));
    for (const [type, qn] of [["ImportMappings$ImportMapping", `${MOD}.IMM_Order`], ["ExportMappings$ExportMapping", `${MOD}.EMM_Order`]]) {
      const u = (await m.query({ elements: { type, query: qn } }))?.elements?.[0];
      const f = u && path.join(dir, "mprcontents", u.$ID.slice(0, 2), u.$ID.slice(2, 4), `${u.$ID}.mxunit`);
      (log.units ??= {})[qn] = u ? { id: u.$ID, onDisk: fs.existsSync(f) } : null;
      // Studio Pro's check can be stale straight after a write (SPB-029): wait, then check
      await new Promise((res) => setTimeout(res, 3000));
      await step(`ped_check_errors ${qn}`, () => mcp("ped_check_errors", filters ? { filters: { documentType: type, documentNamePrefix: qn } } : { documents: [{ documentType: type, documentName: qn }] }));
    }
    console.log(JSON.stringify(log.units));
    for (const s of log.steps.filter((x) => x.name.startsWith("ped_check"))) console.log(s.name, "->", s.result ?? s.error);
  }
} catch (e) { log.error = e.message; console.log(`ERROR ${e.message}`); process.exitCode = 1; }
log.ended = new Date().toISOString();
if (opt("out")) fs.writeFileSync(opt("out"), JSON.stringify(log, null, 2));
process.exit();
