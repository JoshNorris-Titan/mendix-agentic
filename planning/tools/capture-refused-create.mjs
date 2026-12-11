// SPB-089: sends Studio Pro 11.12's ped_create_document a create it refuses and saves the whole JSON-RPC result as it
// came, for the after-tool hook's tests (plugins/mendix-agentic/test/fixtures/studio-pro-11.12/). Two calls:
//   refused   one Queues$Queue (a type 11.12's MCP can't create: "Creating documents failed (1 of 1)")
//   partial   that queue plus one enumeration it can make ("partially succeeded (1 of 2)"); the enumeration it
//             makes (ZZ089_Enum) is left for the caller to delete
//   both-failed  the queue plus an enumeration 11.12.6 refuses too ("Creating documents failed (2 of 2)")
// It also saves the tool's input schema, so a fixture shows what the 11.12 tool took.
// Throwaway only, never a real checkout.
//   node planning/tools/capture-refused-create.mjs <mcp port> <out dir> [refused,both-failed,partial] [--module MyFirstModule] [--tag 11.12.6]
import fs from "node:fs";
import path from "node:path";
import { connect } from "../../plugins/mendix-agentic/lib/mcp-rpc.mjs";

const argv = process.argv.slice(2);
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const module = flag("module", "MyFirstModule");
const tag = flag("tag", "11.12.6");
const [port, out] = argv;
if (!port || !out) { console.error("usage: capture-refused-create.mjs <mcp port> <out dir> [--module M] [--tag v]"); process.exit(2); }
fs.mkdirSync(out, { recursive: true });

const { init, rpc } = await connect(port, { client: "spb-089-capture" });
const tools = await rpc("tools/list", {});
const create = tools.tools.find((t) => t.name === "ped_create_document");
fs.writeFileSync(path.join(out, `ped_create_document.schema.${tag}.json`), JSON.stringify({ server: init.serverInfo, tool: create }, null, 1));

const queue = { documentType: "Queues$Queue", moduleName: module, documentName: "ZZ089_Queue", documentContent: { $Type: "Queues$Queue" } };
const flow = { documentType: "Enumerations$Enumeration", moduleName: module, documentName: "ZZ089_Enum",
  documentContent: { $Type: "Enumerations$Enumeration", values: [{ $Type: "Enumerations$EnumerationValue", name: "One", caption: "One" }] } };
// both-failed: the same pair with the enumeration's caption as a text object (11.12.6 wants a string): both refused
const badEnum = { ...flow, documentName: "ZZ089_EnumBad", documentContent: { ...flow.documentContent, values: [{ ...flow.documentContent.values[0], caption: { $Type: "Texts$Text", items: [] } }] } };
const only = argv[2] ? argv[2].split(",") : ["refused", "both-failed", "partial"];
const calls = Object.fromEntries(Object.entries({ refused: { documents: [queue] }, "both-failed": { documents: [queue, badEnum] }, partial: { documents: [queue, flow] } }).filter(([k]) => only.includes(k)));
for (const [name, args] of Object.entries(calls)) {
  const at = new Date().toISOString();
  let result, error;
  try { result = await rpc("tools/call", { name: "ped_create_document", arguments: args }); } catch (e) { error = e.message; }
  const file = path.join(out, `ped_create_document.${name}.${tag}.json`);
  fs.writeFileSync(file, JSON.stringify({ at, server: init.serverInfo, tool: "ped_create_document", arguments: args, result, error }, null, 1));
  console.log(`${name}: ${error ?? JSON.stringify(result).slice(0, 400)}\n  -> ${file}`);
}
