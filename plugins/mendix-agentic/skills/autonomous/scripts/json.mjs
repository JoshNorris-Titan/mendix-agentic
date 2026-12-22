// JSON structures through Studio Pro's model service (model.mjs), the same way on every version (SPB-028).
// MCP can't do this everywhere: on 11.12.x it refuses JSON structures outright (create, read, change, error check),
// and on 11.15 it creates one but never shows the fields back. So the tree is built here (json-tree.mjs, Studio Pro
// 11.15's own rules) and written and read through the model service, which works on 11.12.6, 11.12.2 and 11.15.
//   create <Module.Name> <sample.json | ->   a new structure from a sample (a file, or - for standard input)
//   update <Module.Name> <sample.json | ->   a new sample for an existing structure; lists the fields added and removed,
//                                             and the import/export mappings that use it (check those afterwards)
//   show <Module.Name>                       the fields, one per line: path, name, type
//   mapping <Module.JSON_X> [--import <Module.IMM_X>] [--export <Module.EMM_X>] [--module M] [--root Name]
//                                             non-persistent mapping entities (one per object, an association from
//                                             each child to its parent) and the mappings on them (json-mapping.mjs);
//                                             --root names the top entity (default: the structure's name without JSON_)
// Samples with null values, empty lists, or a list whose items disagree on a type are refused: give a fuller sample.
// Every write is read back and compared; a mismatch fails. Writes need the build approved. Check with `mx check` after:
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

// ---------- mappings (SPB-029) ----------
const IMPORT = "ImportMappings$ImportMapping", EXPORT = "ExportMappings$ExportMapping";
const findUnit = async (m, type, qname) => (await m.query({ elements: { type, query: qname } }))?.elements?.find((u) => u.$QualifiedName?.toLowerCase() === qname.toLowerCase()) ?? null;

// every mapping of a type, by name ignoring case: the query may match the exact name only
async function mappingNamed(m, type, qname) {
  const hit = await findUnit(m, type, qname);
  if (hit) return hit;
  return (await m.list(type) ?? []).find((u) => (u.$QualifiedName ?? `${u.$ModuleName}.${u.name}`).toLowerCase() === qname.toLowerCase()) ?? null;
}
const NAME = /^[A-Za-z][A-Za-z0-9_]*$/;

// mapping entities in the structure's module (or `module`), then an import and/or export mapping on them.
// Everything is checked before anything is written; when a later step fails, what this call made is removed again.
// Entities a previous call made for the same structure (same names, attributes and associations) are reused, so the
// export mapping can come later than the import one.
export async function createMappings(m, structureQ, { importName, exportName, module, rootName } = {}) {
  const { planMapping, entityElement, associationElement } = await import("./json-mapping.mjs");
  if (!importName && !exportName) throw new Error("give --import <Module.Name>, --export <Module.Name>, or both");
  const structure = await findStructure(m, structureQ);
  if (!structure) throw new Error(`no JSON structure ${structureQ}`);
  const mod = module ?? structureQ.split(".")[0];
  const root = rootName ?? (structureQ.split(".")[1].replace(/^JSON_?/i, "") || "Root");
  if (!NAME.test(root)) throw new Error(`--root must be a name (a letter, then letters, digits or _), not "${root}"`);
  const plan = planMapping(structure, { module: mod, rootName: root });
  if (plan.refusals.length) throw new Error(`REFUSED: this structure can't be mapped by the command:\n- ${plan.refusals.join("\n- ")}`);

  // the mapping names: Module.Name, an existing module, not taken (ignoring case)
  const wanted = [[importName, IMPORT, plan.importTree], [exportName, EXPORT, plan.exportTree]].filter(([qn]) => qn);
  const modules = new Set((await m.list("Projects$Module") ?? []).map((u) => u.name));
  for (const [qn, type] of wanted) {
    const [mm, name] = splitName(qn);
    if (!NAME.test(name)) throw new Error(`${qn}: a mapping name is a letter, then letters, digits or _`);
    if (!modules.has(mm) && !(await m.query({ elements: { type: "Projects$Module", query: mm } }))?.elements?.some((u) => u.name === mm)) throw new Error(`no module ${mm} (for ${qn})`);
    const taken = await mappingNamed(m, IMPORT, qn) ?? await mappingNamed(m, EXPORT, qn);
    if (taken) throw new Error(`${taken.$QualifiedName ?? qn} already exists`);
  }

  const dmSummary = (await m.list("DomainModels$DomainModel")).find((u) => u.$ModuleName === mod);
  if (!dmSummary) throw new Error(`no module ${mod}`);
  const dm = await m.get(dmSummary.$ID);
  const sameName = (x, n) => x.name.toLowerCase() === n.toLowerCase();
  const existing = plan.entities.filter((e) => dm.entities.some((x) => sameName(x, e.name)));
  // reuse only an exact earlier set: every entity with the same attributes and types, every association the same way round
  const attrsOf = (x) => (x.attributes ?? []).map((t) => `${t.name}:${t.type?.$Type}`).sort().join(",");
  const planAttrs = (e) => e.attributes.map((t) => `${t.name}:${entityElement(e, { x: 0, y: 0 }).attributes.find((y) => y.name === t.name).type.$Type}`).sort().join(",");
  const idByName = Object.fromEntries(dm.entities.map((x) => [x.name, x.$ID]));
  const reuse = existing.length === plan.entities.length
    && plan.entities.every((e) => { const x = dm.entities.find((y) => y.name === e.name); return x && attrsOf(x) === planAttrs(e) && x.generalization?.persistable === false; })
    && plan.associations.every((a) => dm.associations.some((x) => x.name === a.name && x.parent === idByName[a.owner] && x.child === idByName[a.target]));
  if (existing.length && !reuse) throw new Error(`${mod} already has ${existing.map((e) => e.name).join(", ")}, not as this structure needs them; pass --root <Name> or --module <Module> for a new set`);
  if (!reuse) {
    const aClash = plan.associations.filter((a) => dm.associations.some((x) => sameName(x, a.name)));
    if (aClash.length) throw new Error(`${mod} already has the association(s) ${aClash.map((a) => a.name).join(", ")}`);
  }

  const made = { elements: [], units: [] };
  async function undo() {
    for (const u of made.units.reverse()) await m.remove?.(u).catch(() => {});
    if (made.elements.length) await m.ops(dm.$ID, made.elements.map((id) => ({ type: "removeElement", unitId: dm.$ID, elementId: id }))).catch(() => {});
  }
  try {
    if (!reuse) {
      // the entities and associations, in one write; laid out in a row to the right of what's there
      const x0 = Math.max(0, ...dm.entities.map((e) => e.location?.x ?? 0)) + 250;
      const ops = [], idOf = {}, want = {};
      plan.entities.forEach((e, i) => {
        const el = withIds(entityElement(e, { x: x0 + (i % 4) * 220, y: Math.floor(i / 4) * 200 }));
        idOf[e.name] = el.$ID; want[e.name] = el;
        ops.push({ type: "createElement", element: el }, { type: "insertElement", unitId: dm.$ID, targetId: dm.$ID, propertyName: "entities", index: dm.entities.length + i, elementId: el.$ID });
      });
      const assocEls = plan.associations.map((a, i) => {
        const el = withIds(associationElement(a, idOf[a.owner], idOf[a.target]));
        ops.push({ type: "createElement", element: el }, { type: "insertElement", unitId: dm.$ID, targetId: dm.$ID, propertyName: "associations", index: dm.associations.length + i, elementId: el.$ID });
        return el;
      });
      made.elements.push(...assocEls.map((e) => e.$ID), ...Object.values(idOf));
      await m.ops(dm.$ID, ops);
      // read back: every entity non-persistent with its attributes and types, every association the right way round
      const after = await m.get(dm.$ID);
      const bad = [];
      for (const e of plan.entities) {
        const x = after.entities.find((y) => y.$ID === idOf[e.name]);
        if (!x) bad.push(`entity ${e.name} missing`);
        else if (attrsOf(x) !== attrsOf(want[e.name]) || x.generalization?.persistable !== false) bad.push(`entity ${e.name} isn't as written`);
      }
      for (const el of assocEls) {
        const x = after.associations.find((y) => y.$ID === el.$ID);
        if (!x || x.parent !== el.parent || x.child !== el.child) bad.push(`association ${el.name} ${x ? "runs the wrong way" : "missing"}`);
      }
      if (bad.length) throw new Error(`READ-BACK MISMATCH in ${mod}'s domain model: ${bad.join("; ")}`);
    }

    const out = [];
    const common = { documentation: "", excluded: false, exportLevel: "Hidden", mappingSourceReference: null, xmlSchema: "", jsonStructure: structure.$QualifiedName,
      rootElementName: "", importedWebService: "", serviceName: "", operationName: "", messageDefinition: "", messageDefinition2: "", publicName: "" };
    const extras = { [IMPORT]: { parameterType: { $Type: "DataTypes$UnknownType" }, useSubtransactionsForMicroflows: false }, [EXPORT]: { parameterName: "", isHeader: false, nullValueOption: "LeaveOutElement" } };
    for (const [qn, type, tree] of wanted) {
      const [mm, name] = splitName(qn);
      await m.create(withIds({ $Type: type, name, ...common, ...extras[type], rootMappingElements: [tree] }), mm);
      let u = null;
      for (let i = 0; i < 20 && !u; i++) { u = await findUnit(m, type, qn); if (!u) await new Promise((r) => setTimeout(r, 500)); }
      if (!u) throw new Error(`READ-BACK MISMATCH: ${qn} isn't there after the write`);
      made.units.push(u.$ID);
      if (JSON.stringify(normalize(u.rootMappingElements)) !== JSON.stringify(normalize([tree]))) throw new Error(`READ-BACK MISMATCH: ${qn}'s links aren't the ones written`);
      out.push(qn);
    }
    return { entities: plan.entities, associations: plan.associations, mappings: out, reused: reuse };
  } catch (e) {
    await undo();
    throw new Error(`${e.message}\n(everything this call made was removed again)`);
  }
}

// what to tell a session when the model service isn't there (Studio Pro opened by hand, or no modelPort set)
export const NO_SERVICE = (reason) => `${reason}
JSON structures go through Studio Pro's model service, which runs only when the suite opened Studio Pro.
- Check that .claude/mendix-project.json has autonomous.modelPort (setup.mjs sets it; the default is mcpPort + 1000).
- If Studio Pro is open but wasn't opened by the suite (or was opened before suite 2.21.0, whose own launch,
  the open-studio-pro skill, first turned the service on): when it has no unsaved work, close it and reopen it through the
  suite; when it has unsaved work, ask Josh first.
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
      show: async () => console.log((await showStructure(m, qname)).join("\n")),
      mapping: async () => {
        const o = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
        const r = await createMappings(m, qname, { importName: o("import"), exportName: o("export"), module: o("module"), rootName: o("root") });
        console.log(`Mapping entities (non-persistent): ${r.entities.map((e) => `${e.name}(${e.attributes.map((a) => `${a.name}:${a.type}`).join(", ")})`).join("; ")}`);
        console.log(`Associations: ${r.associations.map((a) => `${a.name} (${a.owner} -> ${a.target})`).join(", ") || "none"}`);
        console.log(`Mappings: ${r.mappings.join(", ")}. Run mx check: Studio Pro's own check can miss problems straight after a write.`);
      } }[cmd];
    if (!run || !qname) throw new Error("Usage: see the header of json.mjs");
    await run().catch((e) => { throw /didn't answer \(/.test(e.message) ? new Error(NO_SERVICE(e.message)) : e; });
  } catch (e) { console.error(e.message); process.exit(1); }
}
