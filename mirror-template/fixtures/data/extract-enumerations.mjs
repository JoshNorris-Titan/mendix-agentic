/**
 * Extracts the app's enumerations (value names + en_US captions) into fixtures/data/enumerations.json.
 *
 *   node fixtures/data/extract-enumerations.mjs [checkout]
 *
 * Why this exists: enumeration captions are not in any other fixture (`ped_read_document` pulled the
 * domain models only) and S4 may not call the Studio Pro MCP server. The checkout's model units
 * (`mprcontents/**\/*.mxunit`, one BSON document per unit, the LAST SAVE of the model) hold them,
 * so this reads those files — read-only — with the mirror's BSON reader (src/model/bson.ts).
 *
 * Module names are not in a unit file (they live in the .mpr's unit table), so an enumeration's
 * qualified name comes from src/model/units.ts, which reads that table (read-only) and walks each
 * unit's container chain to its module. Only the qualified names the mirror needs are written:
 * every enumeration an attribute in fixtures/domain/ uses, plus every enumeration named by a
 * getCaption(…) in the compiled pages. Matching by short name alone broke on 2026-10-01, when
 * ENUM_FilterYesNo came to exist in both Core and Main.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// Erasable-only TypeScript: plain Node (>= 22.18) strips the types.
import { compiledFileNames } from "../../src/expr/compiled-files.ts";
import { readUnitIndex } from "../../src/model/units.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const UI = resolve(HERE, "..", "..");
const config = JSON.parse(readFileSync(join(UI, "mirror.config.json"), "utf8"));
const checkout = resolve(process.argv[2] ?? process.env[config.checkoutOverrideEnv ?? "MIRROR_CHECKOUT"] ?? config.checkout);

const englishOf = (text) => {
  const items = (text?.Items ?? []).filter((x) => x && typeof x === "object");
  return (items.find((t) => t.LanguageCode === "en_US") ?? items[0])?.Text ?? "";
};

const index = readUnitIndex(checkout);
/** Qualified name → { file, values }, for every enumeration unit in a module. */
const byQualifiedName = new Map();
let newest = 0;
for (const [q, unit] of index.documentsOfType("Enumerations$Enumeration")) {
  if (!q.includes(".")) continue; // outside every module: not addressable by a qualified name
  const doc = index.read(unit);
  newest = Math.max(newest, statSync(unit.file).mtimeMs);
  const values = (doc.Values ?? []).filter((v) => v && typeof v === "object").map((v) => ({ value: v.Name, caption: englishOf(v.Caption) }));
  if (byQualifiedName.has(q)) throw new Error(`enumeration ${q} is in two units; the model cannot hold that`);
  byQualifiedName.set(q, { file: unit.file.slice(checkout.length + 1).replace(/\\/g, "/"), values });
}

// The qualified names the mirror needs.
const needed = new Set();
// Core and Email_Connector since ST-17 (2026-09-27): the rebuilt Core admin lists show their enumerations.
for (const mod of ["Main", "Administration", "Core", "Email_Connector"]) {
  const d = JSON.parse(readFileSync(join(UI, "fixtures", "domain", `${mod}.json`), "utf8"));
  for (const e of d.entities) for (const a of e.attributes) if (a.type.enumeration) needed.add(a.type.enumeration);
}
// Behind the W10 guard: with the pre-bundle pages gone, the getCaption scan would find nothing.
const pagesDir = join(checkout, "deployment", "web", "pages");
for (const f of compiledFileNames(join(checkout, "deployment", "web"), "pages")) {
  const src = readFileSync(join(pagesDir, f), "utf8");
  for (const m of src.matchAll(/"name": "getCaption", "parameters": \[ \{[^\]]*?\}, \{ "type": "literal", "value": "([^"]+)" \}/g)) needed.add(m[1]);
}
// Enumerations the fixture pages compare against in expressions (Module.ENUM_X.Value literals).
for (const f of readdirSync(join(UI, "fixtures", "expr"))) {
  const src = readFileSync(join(UI, "fixtures", "expr", f), "utf8");
  for (const m of src.matchAll(/\b([A-Z][A-Za-z0-9_]*\.[A-Za-z0-9_]+)\.[A-Za-z0-9_]+\b/g)) if (/\.ENUM_|\.Enum_/.test(m[1])) needed.add(m[1]);
}

const enumerations = {};
const missing = [];
for (const q of [...needed].sort()) {
  const found = byQualifiedName.get(q);
  if (!found) { missing.push(q); continue; }
  enumerations[q] = found.values;
}

const out = {
  $comment:
    "Enumeration values and en_US captions, extracted read-only from the checkout's mprcontents (the LAST SAVE of the model) " +
    "by fixtures/data/extract-enumerations.mjs. Keyed by qualified name, resolved through the .mpr's unit table (see the script).",
  source: { checkout, extractedAt: new Date().toISOString(), newestEnumerationUnitMtime: new Date(newest).toISOString() },
  ...(missing.length ? { missing } : {}),
  enumerations,
};
writeFileSync(join(HERE, "enumerations.json"), `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${Object.keys(enumerations).length} enumerations${missing.length ? `; not found: ${missing.join(", ")}` : ""}`);
