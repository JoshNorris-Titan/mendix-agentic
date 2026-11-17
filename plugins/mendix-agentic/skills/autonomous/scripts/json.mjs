// JSON structures through Studio Pro's model service (model.mjs), the same way on every version (SPB-028).
// MCP can't do this everywhere: on 11.12.x it refuses JSON structures outright (create, read, change, error check),
// and on 11.15 it creates one but never shows the fields back. So the tree is built here (json-tree.mjs, Studio Pro
// 11.15's own rules) and written and read through the model service, which works on 11.12.6, 11.12.2 and 11.15.
//   create <Module.Name> <sample.json | ->   a new structure from a sample (a file, or - for standard input)
//   update <Module.Name> <sample.json | ->   a new sample for an existing structure; lists the fields added and removed,
//                                             and the import/export mappings that use it (check those afterwards)
//   show <Module.Name>                       the fields, one per line: path, name, type
// Samples with null values, empty lists, or a list whose items disagree on a type are refused: give a fuller sample.
// Every write is read back and compared; a mismatch fails. Writes need Gate 3 open. Check with `mx check` after:
// on 11.12.x Studio Pro's own error check doesn't know JSON structures.
// Usage: node json.mjs [--app <app>] <command> ...
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildTree, diffFields, flatten, normalize } from "./json-tree.mjs";

export const T = "JsonStructures$JsonStructure";

// `m` is a model-service client: query(q), create(unit, moduleName), ops(unitId, operations), list(type)
export async function findStructure(m, qname, waitMs = 0) {
  const until = Date.now() + waitMs;
  for (;;) {
    // ignoring case: Shop.json_order and Shop.JSON_Order can't both exist
    const hit = (await m.query({ elements: { type: T, query: qname } }))?.elements?.find((u) => u.$QualifiedName?.toLowerCase() === qname.toLowerCase());
    if (hit || Date.now() >= until) return hit ?? null;
    await new Promise((r) => setTimeout(r, 500));
  }
}
function treeOrRefuse(sample) {
  const { elements, refusals } = buildTree(sample);
  if (refusals.length) throw new Error(`REFUSED: the sample can't make a reliable structure:\n- ${refusals.join("\n- ")}`);
  return elements;
}
const withIds = (v) => Array.isArray(v) ? v.map(withIds)
  : v && typeof v === "object" ? { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withIds(x)])), ...(v.$Type && { $ID: crypto.randomUUID() }) } : v;
function checkReadBack(what, unit, sample, elements) {
  if (!unit) throw new Error(`READ-BACK MISMATCH: ${what} isn't there after the write`);
  if (unit.jsonSnippet !== sample) throw new Error(`READ-BACK MISMATCH: ${what}'s sample isn't the one written`);
  if (JSON.stringify(normalize(unit.elements)) !== JSON.stringify(normalize(elements))) throw new Error(`READ-BACK MISMATCH: ${what}'s fields aren't the ones written`);
}
const splitName = (qname) => { const [mod, name, extra] = qname.split("."); if (!mod || !name || extra !== undefined) throw new Error(`give the structure as Module.Name, not ${qname}`); return [mod, name]; };

export async function createStructure(m, qname, sample) {
  const [mod, name] = splitName(qname);
  const elements = treeOrRefuse(sample);
  if (await findStructure(m, qname)) throw new Error(`${qname} already exists; use update to give it a new sample`);
  // the query may match the exact name only; the list catches the same name in another case
  const clash = (await m.list(T) ?? []).find((u) => (u.$QualifiedName ?? `${u.$ModuleName}.${u.name}`).toLowerCase() === qname.toLowerCase());
  if (clash) throw new Error(`${clash.$QualifiedName ?? `${clash.$ModuleName}.${clash.name}`} already exists (names ignore case); use update, or pick another name`);
  const unit = withIds({ $Type: T, name, documentation: "", excluded: false, exportLevel: "Hidden", jsonSnippet: sample, elements });
  await m.create(unit, mod);
  const made = await findStructure(m, qname, 10000);
  checkReadBack(qname, made, sample, elements);
  return { unit: made, fields: flatten(made.elements) };
}

export async function updateStructure(m, qname, sample) {
  splitName(qname);
  const elements = treeOrRefuse(sample);
  const old = await findStructure(m, qname);
  if (!old) throw new Error(`no JSON structure ${qname}; use create`);
  const root = withIds(elements[0]);
  const ops = [{ type: "setProperty", unitId: old.$ID, targetId: old.$ID, propertyName: "jsonSnippet", value: sample },
    ...old.elements.map((e) => ({ type: "removeElement", unitId: old.$ID, elementId: e.$ID })),
    { type: "createElement", element: root },
    { type: "insertElement", unitId: old.$ID, targetId: old.$ID, propertyName: "elements", index: 0, elementId: root.$ID }];
  await m.ops(old.$ID, ops);
  const now = await findStructure(m, qname, 10000);
  checkReadBack(qname, now, sample, elements);
  return { unit: now, ...diffFields(old.elements, now.elements), mappings: await mappingsUsing(m, qname) };
}

// the import and export mappings built on a structure: after a change, their removed fields break. The unit list
// carries each mapping's jsonStructure (checked live on 11.12.6, SPB-028). A list that fails is reported, never
// taken as "no mappings".
export async function mappingsUsing(m, qname) {
  const out = [];
  for (const type of ["ImportMappings$ImportMapping", "ExportMappings$ExportMapping"]) {
    let units;
    try { units = await m.list(type); } catch (e) { throw new Error(`the structure was changed, but the ${type.split("$")[1]}s couldn't be listed to check which use it (${e.message}); check them by hand`); }
    for (const u of units ?? []) if (u.jsonStructure?.toLowerCase() === qname.toLowerCase()) out.push(u.$QualifiedName ?? `${u.$ModuleName}.${u.name}`);
  }
  return out;
}

export async function showStructure(m, qname) {
  const u = await findStructure(m, qname);
  if (!u) throw new Error(`no JSON structure ${qname}`);
  return flatten(u.elements);
}

// what to tell a session when the model service isn't there (Studio Pro opened by hand, or no modelPort set)
export const NO_SERVICE = (reason) => `${reason}
JSON structures go through Studio Pro's model service, which runs only when the suite opened Studio Pro.
- Check that .claude/mendix-project.json has autonomous.modelPort (setup.mjs sets it; the default is mcpPort + 1000).
- If Studio Pro is open but wasn't opened by the suite: when it has no unsaved work, close it and reopen it with
  open-app.ps1; when it has unsaved work, ask Josh first.
- Don't fall back to MCP: on 11.12.x it refuses JSON structures, and on 11.15 it can't read their fields back.`;

const cli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (cli) {
  const args = process.argv.slice(2);
  const ai = args.indexOf("--app");
  const appArg = ai >= 0 ? args.splice(ai, 2)[1] : null;
  const [cmd, qname, file] = args;
  try {
    const { model } = await import("./model.mjs");
    const app = appArg ?? (await import("./approvals.mjs")).cfg.app;
    let m;
    try { m = model(app); } catch (e) { throw new Error(NO_SERVICE(e.message)); }
    const sample = () => { if (!file) throw new Error("give the sample: a file, or - for standard input"); return fs.readFileSync(file === "-" ? 0 : file, "utf8").replace(/^﻿/, ""); };
    const run = { create: async () => { const r = await createStructure(m, qname, sample()); console.log(`${qname} created with ${r.fields.length} fields:\n${r.fields.join("\n")}`); },
      update: async () => {
        const r = await updateStructure(m, qname, sample());
        console.log(`${qname} updated. Added: ${r.added.length ? `\n  ${r.added.join("\n  ")}` : "none"}\nRemoved: ${r.removed.length ? `\n  ${r.removed.join("\n  ")}` : "none"}`);
        if (r.mappings.length) console.log(`Mappings that use it (check them${r.removed.length ? "; removed fields break them" : ""}): ${r.mappings.join(", ")}`);
      },
      show: async () => console.log((await showStructure(m, qname)).join("\n")) }[cmd];
    if (!run || !qname) throw new Error("Usage: see the header of json.mjs");
    await run().catch((e) => { throw /didn't answer \(/.test(e.message) ? new Error(NO_SERVICE(e.message)) : e; });
  } catch (e) { console.error(e.message); process.exit(1); }
}
