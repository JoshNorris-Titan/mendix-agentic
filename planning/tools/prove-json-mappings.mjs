// SPB-028 live check: json.mjs's mappingsUsing() against a copy's real import/export mappings, through its model
// service (token from open-app.ps1). Read-only. Usage: node prove-json-mappings.mjs <app> <Module.JsonStructure> [--out f.json]
import fs from "node:fs";
import path from "node:path";
import { mappingsUsing } from "../../plugins/mendix-agentic/skills/autonomous/scripts/json.mjs";
const [app, qname] = process.argv.slice(2);
const oi = process.argv.indexOf("--out");
const [port, token] = fs.readFileSync(path.join(process.env.LOCALAPPDATA, "spb-box", `${app}.model-token`), "utf8").trim().split(" ");
const m = { list: async (type) => (await fetch(`http://127.0.0.1:${port}/model/units?documentType=${encodeURIComponent(type)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60000) })).json() };
const found = await mappingsUsing(m, qname);
const out = { app, structure: qname, mappingsUsing: found, at: new Date().toISOString() };
console.log(JSON.stringify(out));
if (oi > 0) fs.writeFileSync(process.argv[oi + 1], JSON.stringify(out, null, 2));
