/**
 * `npm run seed:ds` — one sample binding for every list whose data source is a flow the mirror
 * cannot run, so a fresh mirror shows the list's written empty state instead of an "unresolved"
 * marker (seen on 11.15.0, 2026-10-22: a list on `Admin.Account_Overview` fed by `Admin.DS_Account_Rows`).
 *
 * Reads `fixtures/model/*.json` (written by `npm run generate`). For each list widget (list view,
 * or a pluggable widget's data source) fed by a microflow or nanoflow, it adds
 * `"microflows": { "<Module.Flow>": [] }` to `fixtures/data/sample.json` when that flow is neither
 * generated (`src/flows/generated/index.ts`) nor already bound. A data view's flow is left alone:
 * it needs an object, which only real sample data can give. Existing bindings are never changed.
 *
 * The empty list is a placeholder, not sample data: when the page enters Gate 3, replace `[]` with
 * the `$id`s of real sample objects (src/data/dataset.ts → Binding).
 *
 *   node scripts/seed-ds.mjs           add the missing bindings
 *   node scripts/seed-ds.mjs --check   list them; exit 1 when any is missing
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const UI = resolve(fileURLToPath(import.meta.url), "..", "..");
const check = process.argv.includes("--check");
const modelDir = join(UI, "fixtures", "model");
const sampleFile = join(UI, "fixtures", "data", "sample.json");

const generatedIndex = join(UI, "src", "flows", "generated", "index.ts");
const generated = new Set(
  existsSync(generatedIndex)
    ? [...readFileSync(generatedIndex, "utf8").matchAll(/import \{ (\w+) \} from "\.\/(\w+)\/\1\.ts";/g)].map((m) => `${m[2]}.${m[1]}`)
    : [],
);

/** Every list fed by a flow in one page fixture: [widget name, flow]. */
function flowLists(node, out = []) {
  if (Array.isArray(node)) {
    for (const n of node) flowLists(n, out);
    return out;
  }
  if (!node || typeof node !== "object") return out;
  const ds = node.dataSource;
  if (ds && typeof ds === "object" && node.$Type !== "Pages$DataView") {
    const flow =
      ds.$Type === "Pages$MicroflowSource" ? ds.microflowSettings?.microflow : ds.$Type === "Pages$NanoflowSource" ? ds.nanoflowSettings?.nanoflow : undefined;
    if (typeof flow === "string" && flow) out.push([node.name ?? node.$Type, flow]);
  }
  for (const v of Object.values(node)) flowLists(v, out);
  return out;
}

const sample = JSON.parse(readFileSync(sampleFile, "utf8"));
const bound = sample.microflows ?? {};
const missing = new Map();
const pages = existsSync(modelDir) ? readdirSync(modelDir).filter((f) => f.endsWith(".json")) : [];
for (const f of pages) {
  const page = f.slice(0, -5);
  for (const [widget, flow] of flowLists(JSON.parse(readFileSync(join(modelDir, f), "utf8")))) {
    if (generated.has(flow) || Object.prototype.hasOwnProperty.call(bound, flow)) continue;
    if (!missing.has(flow)) missing.set(flow, []);
    missing.get(flow).push(`${page}.${widget}`);
  }
}

for (const [flow, uses] of missing) console.log(`${check ? "MISSING" : "ADDED  "} ${flow} = []  (${uses.join(", ")})`);
if (check) {
  console.log(`seed:ds: ${missing.size} list flow(s) without a binding, ${pages.length} page(s) read`);
  process.exit(missing.size ? 1 : 0);
}
if (missing.size) {
  sample.microflows = { ...bound, ...Object.fromEntries([...missing.keys()].sort().map((k) => [k, []])) };
  writeFileSync(sampleFile, `${JSON.stringify(sample, null, 2)}\n`);
}
console.log(`seed:ds: ${missing.size} binding(s) added, ${pages.length} page(s) read`);
