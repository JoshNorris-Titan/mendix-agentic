// JSON structures through the model service (SPB-028): the tree builder against trees Studio Pro 11.15.0 built
// itself (fixtures/json-structures/studio-pro-11.15.0.json, taken on a machine in US Central time, which shows in
// date-times that carry an offset), the refusals, and json.mjs's create/update/show against a fake model service.
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
process.env.TZ = "America/Chicago"; // the fixtures' date-times with an offset were converted to this zone
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "autonomous", "scripts");
const tree = await import(pathToFileURL(path.join(SCRIPTS, "json-tree.mjs")).href);
const json = await import(pathToFileURL(path.join(SCRIPTS, "json.mjs")).href);
const FIX = JSON.parse(fs.readFileSync(path.join(PLUGIN, "test", "fixtures", "json-structures", "studio-pro-11.15.0.json"), "utf8")).structures;
const same = (a, b) => JSON.stringify(tree.normalize(a)) === JSON.stringify(tree.normalize(b));

// the samples whose Studio Pro tree would lose a type or muddle a list: refused on purpose
const REFUSED = { NullsAndEmpty: /null hides|empty list/, MixedValues: /must hold one type/, MixedItems: /make them agree/ };

test("json tree: every fixture sample builds exactly the tree Studio Pro 11.15.0 built, or is refused on purpose", () => {
  const names = Object.keys(FIX);
  assert.ok(names.length >= 28, `fixtures: ${names.length}`);
  for (const name of names) {
    const { elements, refusals } = tree.buildTree(FIX[name].sample);
    if (REFUSED[name]) { assert.match(refusals.join("\n"), REFUSED[name], name); continue; }
    assert.deepEqual(refusals, [], name);
    assert.ok(same(elements, FIX[name].elements), `${name}: tree differs from Studio Pro's`);
  }
});

test("json tree: names follow Studio Pro (Humanizer singulars, reserved words, numbering ignoring case)", () => {
  const items = (sample) => tree.buildTree(sample).elements[0].children.map((a) => a.children[0].exposedName);
  assert.deepEqual(items('{"people":[{"x":1}],"data":[{"x":1}],"status":[{"x":1}],"statuses":[{"x":1}],"ids":[{"x":1}],"leaves":[{"x":1}]}'),
    ["Person", "Datum", "StatusItem", "Status_2", "_Id", "Leaf"]);
  assert.equal(tree.exposedName("first-name"), "First_name");
  assert.equal(tree.exposedName("ID"), "_ID");
  assert.equal(tree.exposedName("2fa"), "_2fa");
  assert.equal(tree.exposedName("class"), "_class");
  assert.equal(tree.exposedName("value"), "Value");
  for (const [w, s] of [["matrices", "matrix"], ["quizzes", "quiz"], ["news", "news"], ["series", "series"], ["Children", "Child"], ["orderLines", "orderLine"]]) assert.equal(tree.singularize(w), s, w);
});

test("json tree: types and values follow Studio Pro (Integer/Long/Decimal, dates, strings)", () => {
  const v = (s) => Object.fromEntries(tree.buildTree(s).elements[0].children.map((e) => [e.path.split("|")[1], `${e.primitiveType} ${e.originalValue}`]));
  assert.deepEqual(v('{"a":2147483647,"b":2147483648,"c":99999999999999999999,"d":1.5e3,"e":0.10,"f":true,"g":"x\\"y","h":"2026-01-01","i":"2026-01-01T10:00:00Z","j":"2026-01-01T10:00:00"}'), {
    a: "Integer 2147483647", b: "Long 2147483648", c: "Decimal 99999999999999999999", d: "Decimal 1500", e: "Decimal 0.10",
    f: "Boolean true", g: 'String "x\\"y"', h: 'String "2026-01-01"', i: 'DateTime "2026-01-01T10:00:00.0000000Z"', j: 'DateTime "2026-01-01T10:00:00.0000000"' });
});

test("json tree: dates Newtonsoft can't parse stay text; odd forms come out as Newtonsoft writes them", () => {
  for (const s of ["2026-02-30T10:00:00Z", "2026-13-01T10:00:00", "2026-01-01T24:00:00", "0000-01-01T00:00:00", "2025-02-29T00:00:00Z"]) assert.equal(tree.dateTimeText(s), null, s);
  assert.equal(tree.dateTimeText("2024-02-29T00:00:00Z"), "2024-02-29T00:00:00.0000000Z");
  assert.equal(tree.dateTimeText("0050-01-01T00:00:00"), "0050-01-01T00:00:00.0000000");
  assert.equal(tree.dateTimeText("/Date(1700000000000)/"), "2023-11-14T22:13:20.0000000Z");
  assert.equal(tree.dateTimeText("/Date(1700000000000+0200)/"), "2023-11-14T16:13:20.0000000-06:00"); // local (Chicago)
});

test("json tree: refuses samples that lose a type, muddle a list or aren't JSON", () => {
  const r = (s) => tree.buildTree(s).refusals.join("\n");
  assert.match(r('{"a":null}'), /null hides/);
  assert.match(r('{"a":[]}'), /empty list/);
  assert.match(r('{"a":[1,"x"]}'), /must hold one type/);
  assert.match(r('{"a":[{"b":1},{"b":"x"}]}'), /make them agree/);
  assert.match(r('{"a":[{"b":1},[1]]}'), /mix of object and array/);
  assert.match(r('{"a":1,"a":2}'), /appears twice/);
  assert.match(r('{"a":[{"b":1,"b":2}]}'), /"b" appears twice/);
  assert.match(r('[{"b":1,"b":2}]'), /"b" appears twice/);
  assert.match(r('"just a string"'), /object or list at the top/);
  assert.match(r('{"a":"line\nbreak"}'), /raw control character/);
  assert.match(r('{"a":1,}'), /invalid JSON/);
  assert.equal(r('{"a":[{"b":1},{"b":2,"c":"x"}]}'), "", "items that agree merge, as Studio Pro does");
});

test("json tree: diffFields lists the fields added and removed", () => {
  const a = tree.buildTree('{"a":1,"b":{"c":"x"}}').elements, b = tree.buildTree('{"a":1,"d":true}').elements;
  assert.deepEqual(tree.diffFields(a, b), { added: ["(Object)|d D Boolean"], removed: ["(Object)|b B Object", "(Object)|b|c C String"] });
});

// a fake model service with the calls json.mjs makes: query, create, ops (setProperty, removeElement,
// createElement + insertElement on the unit's elements) and list
function fakeModel({ dropOnCreate = false } = {}) {
  const units = new Map(), mappings = [];
  const qn = (u) => `${u.$ModuleName}.${u.name}`;
  const byQ = (q) => [...units.values()].find((u) => qn(u) === q);
  return {
    units, mappings,
    async query({ elements: { type, query } }) { const u = byQ(query); return { elements: u && type === json.T ? [{ ...structuredClone(u), $QualifiedName: qn(u) }] : [] }; },
    async create(unit, mod) {
      const u = structuredClone({ ...unit, $ModuleName: mod });
      if (dropOnCreate) u.elements = [];
      units.set(u.$ID, u);
    },
    async ops(id, ops) {
      const u = units.get(id), made = new Map();
      for (const o of ops) {
        if (o.type === "setProperty") u[o.propertyName] = o.value;
        else if (o.type === "removeElement") u.elements = u.elements.filter((e) => e.$ID !== o.elementId);
        else if (o.type === "createElement") made.set(o.element.$ID, structuredClone(o.element));
        else if (o.type === "insertElement") u.elements.splice(o.index, 0, made.get(o.elementId));
      }
    },
    async list(type) { return type === json.T ? [...units.values()].map((u) => ({ ...u, $QualifiedName: qn(u) })) : mappings.filter((x) => x.type === type); },
  };
}

test("json.mjs: create writes the tree, reads it back, and refuses a second create", async () => {
  const m = fakeModel();
  const r = await json.createStructure(m, "Shop.JSON_Order", FIX.S1.sample);
  assert.ok(same(r.unit.elements, FIX.S1.elements));
  assert.equal(r.unit.jsonSnippet, FIX.S1.sample);
  await assert.rejects(json.createStructure(m, "Shop.JSON_Order", FIX.S1.sample), /already exists; use update/);
  await assert.rejects(json.createStructure(m, "Shop.JSON_Bad", '{"a":null}'), /REFUSED[\s\S]*null hides/);
  await assert.rejects(json.createStructure(m, "JSON_NoModule", FIX.S1.sample), /Module\.Name/);
});

test("json.mjs: a write that doesn't read back as written fails", async () => {
  await assert.rejects(json.createStructure(fakeModel({ dropOnCreate: true }), "Shop.JSON_Order", FIX.S1.sample), /READ-BACK MISMATCH.*fields/);
});

test("json.mjs: update replaces the tree, lists fields added and removed, and names the mappings that use it", async () => {
  const m = fakeModel();
  await json.createStructure(m, "Shop.JSON_Order", FIX.S1.sample);
  m.mappings.push({ type: "ImportMappings$ImportMapping", $QualifiedName: "Shop.IMM_Order", jsonStructure: "Shop.JSON_Order" },
    { type: "ExportMappings$ExportMapping", $QualifiedName: "Shop.EMM_Other", jsonStructure: "Shop.JSON_Other" });
  const r = await json.updateStructure(m, "Shop.JSON_Order", FIX.S2.sample);
  assert.ok(same(r.unit.elements, FIX.S2.elements));
  assert.deepEqual(r.added, ["(Object)|placed Placed DateTime", "(Object)|total Total Decimal"]);
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.mappings, ["Shop.IMM_Order"]);
  assert.deepEqual(await json.showStructure(m, "Shop.JSON_Order"), tree.flatten(FIX.S2.elements));
  await assert.rejects(json.updateStructure(m, "Shop.JSON_Missing", FIX.S2.sample), /no JSON structure .* use create/);
  await assert.rejects(json.createStructure(m, "Shop.json_order", FIX.S1.sample), /already exists/, "names compare ignoring case");
  m.list = async () => { throw new Error("boom"); };
  await assert.rejects(json.updateStructure(m, "Shop.JSON_Order", FIX.S1.sample), /couldn't be listed[\s\S]*check them by hand/);
});

test("json.mjs: with no model service the command says how to get one, and never to use MCP", () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-json-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude"));
    fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ mcpPort: 7796, studioProVersion: "11.12.2", autonomous: { modelPort: 8796 } }));
    fs.mkdirSync(path.join(ws, "main"));
    fs.writeFileSync(path.join(ws, "main", "Demo.mpr"), "index");
    fs.writeFileSync(path.join(ws, "sample.json"), FIX.S1.sample);
    const r = spawnSync("node", [path.join(SCRIPTS, "json.mjs"), "create", "Shop.JSON_Order", path.join(ws, "sample.json")],
      { cwd: ws, encoding: "utf8", env: { ...process.env, MENDIX_WORKSPACE: ws, LOCALAPPDATA: ws } });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /no model service token/);
    assert.match(r.stderr, /autonomous\.modelPort/);
    assert.match(r.stderr, /no unsaved work, close it and reopen it with\s+open-app\.ps1/);
    assert.match(r.stderr, /Don't fall back to MCP/);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});
