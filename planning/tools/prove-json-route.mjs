// SPB-028 live proof: the suite's JSON route (json.mjs) on a throwaway or proof copy, through its model service.
// Uses the copy's token from open-app.ps1 (%LOCALAPPDATA%\spb-box\<app>.model-token), not the suite's approvals:
// copies have no plan to approve. Never run it on a real checkout.
//   node prove-json-route.mjs <app> --out <file.json> [--keep | --clean]
// Steps: (module ZZ_JsonRoute made over MCP beforehand) create JSON_Proof from a rich sample, update it to a
// second sample (fields added and removed), show it, check the unit file is on disk. --keep stops there so mx check
// can run on a copy; --clean deletes the module.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createStructure, updateStructure, showStructure, findStructure } from "../../plugins/mendix-agentic/skills/autonomous/scripts/json.mjs";

const [app] = process.argv.slice(2);
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
const apps = JSON.parse(fs.readFileSync(new URL("./apps.json", import.meta.url), "utf8")).apps;
if (!apps[app]) { console.error("usage: node prove-json-route.mjs <app from apps.json> --out f.json [--keep|--clean]"); process.exit(2); }
const dir = path.dirname(apps[app].mpr);
const [port, token] = fs.readFileSync(path.join(process.env.LOCALAPPDATA, "spb-box", `${app}.model-token`), "utf8").trim().split(" ");
async function req(method, p, body) {
  const r = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { "content-type": "application/json", Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${t.slice(0, 300)}`);
  try { return JSON.parse(t); } catch { return t; }
}
const MOD = "ZZ_JsonRoute";
const moduleUnit = async () => (await req("POST", "/model/query", { elements: { type: "Projects$Module", query: MOD } }))?.elements?.find((u) => u.name === MOD);
const m = {
  query: (q) => req("POST", "/model/query", q),
  list: (type) => req("GET", `/model/units?documentType=${encodeURIComponent(type)}`),
  async create(unit, mod) { const c = await moduleUnit(); if (!c || mod !== MOD) throw new Error(`no module ${mod}`); return req("POST", "/model/units", { unitJson: unit, containerId: c.$ID }); },
  async ops(unitId, operations) { const contextId = crypto.randomUUID(); await req("POST", "/model/operations", { contextId, operations }); await req("PUT", `/model/unit/by-id/${unitId}`, { contextId }); },
};
const log = { app, started: new Date().toISOString(), steps: [] };
const step = async (name, fn) => { try { const r = await fn(); log.steps.push({ name, ok: true, result: r }); console.log(`${name}: ok`); return r; } catch (e) { log.steps.push({ name, ok: false, error: e.message }); console.log(`${name}: FAILED ${e.message}`); throw e; } };

const SAMPLE1 = JSON.stringify({ orderNumber: "A-100", id: 7, placed: "2026-01-01T10:00:00Z", total: 12.5, paid: true, big: 3000000000,
  customer: { name: "Ann", address: { city: "Tulsa" } }, lines: [{ sku: "X1", quantity: 2 }, { sku: "X2", quantity: 1, note: "gift" }],
  tags: ["rush"], people: [{ name: "Bo" }], status: [{ code: "N" }] }, null, 2);
const SAMPLE2 = JSON.stringify({ orderNumber: "A-100", id: 7, placed: "2026-01-01T10:00:00Z", total: 12.5, currency: "USD",
  customer: { name: "Ann", email: "a@example.com" }, lines: [{ sku: "X1", quantity: 2, price: 9.99 }], tags: ["rush"] });

try {
  if (process.argv.includes("--clean")) {
    const c = await moduleUnit();
    if (c) await step("delete module", () => req("DELETE", `/model/unit/by-id/${c.$ID}`));
    log.moduleLeft = !!(await moduleUnit());
  } else {
    // the module is made over MCP first (ped_create_module): the model service can't make modules
    if (!(await moduleUnit())) throw new Error(`no module ${MOD}: create it over MCP (ped_create_module) first`);
    if (await findStructure(m, `${MOD}.JSON_Proof`)) throw new Error(`${MOD}.JSON_Proof is left from a run; run --clean first`);
    const made = await step("create JSON_Proof (sample 1)", () => createStructure(m, `${MOD}.JSON_Proof`, SAMPLE1));
    log.created = made.fields;
    const upd = await step("update JSON_Proof (sample 2)", () => updateStructure(m, `${MOD}.JSON_Proof`, SAMPLE2));
    log.update = { added: upd.added, removed: upd.removed, mappings: upd.mappings };
    log.shown = await step("show JSON_Proof", () => showStructure(m, `${MOD}.JSON_Proof`));
    const u = await findStructure(m, `${MOD}.JSON_Proof`);
    const f = path.join(dir, "mprcontents", u.$ID.slice(0, 2), u.$ID.slice(2, 4), `${u.$ID}.mxunit`);
    log.unitId = u.$ID;
    log.disk = fs.existsSync(f) ? { file: f, bytes: fs.statSync(f).size, nameInFile: fs.readFileSync(f).includes(Buffer.from("JSON_Proof")), hasCurrency: fs.readFileSync(f).includes(Buffer.from("Currency")) } : { file: f, missing: true };
    console.log(`disk: ${JSON.stringify(log.disk)}`);
    console.log(`added: ${upd.added.length}, removed: ${upd.removed.length}`);
  }
} catch (e) { log.error = e.message; process.exitCode = 1; }
log.ended = new Date().toISOString();
if (opt("out")) fs.writeFileSync(opt("out"), JSON.stringify(log, null, 2));
