// studio-pro-authoring's mf-build.mjs: the return type's shape per Studio Pro version (SPB-055). 11.12.x refuses a
// string returnType ("Expected an object, got string") and takes {type, entity}; 11.15 takes the string with the entity
// in returnTypeEntity. The live sends are proved by planning/tools/prove-mf-build-queue.mjs on 11.12.2, 11.12.6 and
// 11.15.0 (SPB-051 and SPB-055 evidence), not here. SPB-099: a queued call's microflow must return Nothing (CE7033);
// mf-build reads it over the connection (a fake one here) and refuses before writing.
// Run with: node --test plugins/mendix-agentic/test/mf-build.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "skills", "studio-pro-authoring", "scripts", "mf-build.mjs");

// builds the outline in an empty folder (no workspace), so only --version decides the shape
function outline(spec, version) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const args = [SCRIPT, "--spec", path.join(dir, "spec.json"), "--out", dir, ...(version ? ["--version", version] : [])];
  execFileSync(process.execPath, args, { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  return JSON.parse(fs.readFileSync(path.join(dir, "outline.json"), "utf8")).documents[0].documentContent;
}
const voidFlow = { name: "X", module: "M", steps: [{ kind: "call", microflow: "M.T" }] };
const objectFlow = { name: "Y", module: "M", returnType: "Object", returnEntity: "M.E", steps: [{ kind: "end", value: "empty" }] };

test("11.12.2 and 11.12.6: the return type is an object, the entity inside it", () => {
  for (const v of ["11.12.2", "11.12.6"]) {
    assert.deepEqual(outline(voidFlow, v).returnType, { type: "Void" });
    const c = outline(objectFlow, v);
    assert.deepEqual(c.returnType, { type: "Object", entity: "M.E" });
    assert.equal("returnTypeEntity" in c, false);
  }
});

test("no version says so on stderr; a bare --version is refused", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(voidFlow));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: dir };
  const r = spawnSync(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--out", dir], { cwd: dir, encoding: "utf8", env });
  assert.equal(r.status, 0);
  assert.match(r.stderr, /NOTE: no Studio Pro version/);
  const bare = spawnSync(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--version", "--out", dir], { cwd: dir, encoding: "utf8", env });
  assert.equal(bare.status, 2);
  assert.match(bare.stdout, /--version takes a Studio Pro version/);
});

test("11.15.0, and no version at all: the return type stays a string, the entity beside it", () => {
  for (const v of ["11.15.0", undefined]) {
    assert.equal(outline(voidFlow, v).returnType, "Void");
    const c = outline(objectFlow, v);
    assert.equal(c.returnType, "Object");
    assert.equal(c.returnTypeEntity, "M.E");
  }
});

// ---- SPB-099: a queued call's microflow must return Nothing (CE7033), checked before anything is written ----------
const { queuedCalls, returnTypeOf, queuedCallProblems } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/mf-queue-check.mjs", import.meta.url).href);

test("queuedCalls finds queued calls in split branches too; returnTypeOf reads every shape a connection gives", () => {
  const steps = [{ kind: "call", microflow: "M.A" }, { kind: "call", microflow: "M.B", queue: "M.Q" },
    { kind: "split", expression: "true", then: [{ kind: "call", microflow: "M.C", queue: "M.Q", out: "X" }], else: [{ kind: "split", expression: "true", then: [], else: [{ kind: "call", microflow: "M.D", queue: "M.Q" }] }] }];
  assert.deepEqual(queuedCalls(steps), [{ microflow: "M.B", out: undefined }, { microflow: "M.C", out: "X" }, { microflow: "M.D", out: undefined }]);
  assert.equal(returnTypeOf({ microflowReturnType: { $Type: "DataTypes$VoidType" } }), "Void");
  assert.equal(returnTypeOf({ microflowReturnType: { $Type: "DataTypes$BooleanType" } }), "Boolean");
  assert.equal(returnTypeOf({ returnType: "Void" }), "Void");
  assert.equal(returnTypeOf({ returnType: { type: "Integer" } }), "Integer");
  assert.equal(returnTypeOf({ returnType: { $Type: "DataTypes$ObjectType", entity: "M.E" } }), "Object");
  assert.equal(returnTypeOf({ name: "X" }), null);
});

test("queuedCallProblems: Void passes; a value, an unreadable type, an unknown microflow or an out is refused", async () => {
  const docs = { "M.Void": { microflowReturnType: { $Type: "DataTypes$VoidType" } }, "M.Bool": { returnType: { type: "Boolean" } }, "M.Odd": { name: "Odd" } };
  const reads = [];
  const read = async (n) => { reads.push(n); if (!docs[n]) throw new Error(`Could not find '${n}'`); return docs[n]; };
  const spec = (calls) => ({ steps: calls.map((c) => ({ kind: "call", queue: "M.Q", ...c })) });
  assert.deepEqual(await queuedCallProblems(spec([{ microflow: "M.Void" }, { microflow: "M.Void" }]), read), []);
  assert.deepEqual(reads, ["M.Void"], "each called microflow is read once");
  const p = await queuedCallProblems(spec([{ microflow: "M.Bool" }, { microflow: "M.Odd" }, { microflow: "M.Gone" }, { microflow: "M.Void", out: "R" }]), read);
  assert.equal(p.length, 4);
  assert.match(p[0], /queued call to M\.Void has out "R".*CE7033/);
  assert.match(p[1], /M\.Bool returns a Boolean; only a microflow that returns Nothing can run on a task queue \(Studio Pro: CE7033\)/);
  assert.match(p[2], /M\.Odd's return type couldn't be read/);
  assert.match(p[3], /M\.Gone couldn't be read \(Could not find 'M\.Gone'\)/);
  assert.deepEqual(await queuedCallProblems({ steps: [{ kind: "call", microflow: "M.Bool" }] }, read), [], "an unqueued call isn't checked");
});

// A fake connection: ped_read_document answers from `docs` (name -> microflow), "Could not find" otherwise. `like`
// "11.15" takes depth and answers the whole document; "11.12" answers like 11.12.6: `depth` refused (a JSON-RPC
// input validation error), `paths` read one level below the path (child objects as {$Type} stubs, list items one level).
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const stub = (v) => (isObj(v) ? { $Type: v.$Type } : Array.isArray(v) ? v.map((x) => (isObj(x) ? { $Type: x.$Type } : x)) : v);
const oneLevel = (v) => (isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stub(x)])) : v);
const shallow = (v) => (Array.isArray(v) ? v.map(oneLevel) : oneLevel(v));
// `omit`: pointers a whole 11.15 read leaves out (as it leaves out a variable's Integer type and a create's commit "No").
function fakeStudioPro(docs, like = "11.15", { omit = [] } = {}) {
  const reads = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = body ? JSON.parse(body) : {};
      const reply = (o) => { res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...o })); };
      const send = (result) => reply({ result });
      if (msg.method === "tools/list") return send({ tools: [{ name: "ped_read_document" }] });
      if (msg.method !== "tools/call") return send({});
      const a = msg.params.arguments || {};
      reads.push(`${msg.params.name} ${a.documentName}${a.paths ? ` ${a.paths}` : ""}`);
      if (like === "11.12" && "depth" in a) return reply({ error: { code: -32602, message: 'MCP error -32602: Input validation error: Invalid arguments for tool ped_read_document: [{"code":"unrecognized_keys","keys":["depth"],"message":"Unrecognized key: \\"depth\\""}]' } });
      const d = docs[a.documentName];
      if (!d) return send({ content: [{ type: "text", text: `ERROR: Could not find '${a.documentName}'` }], isError: false });
      // 11.15 leaves defaults out of a whole read: a Void return type is only there read by path
      let whole = like === "11.15" && d.microflowReturnType?.$Type === "DataTypes$VoidType" ? (({ microflowReturnType, ...rest }) => rest)(d) : d;
      if (like === "11.15" && omit.length) {
        whole = structuredClone(whole);
        for (const p of omit) { const ks = p.split("/").filter(Boolean); const last = ks.pop(); delete ks.reduce((x, k) => x?.[k], whole)?.[last]; }
      }
      const results = (a.paths || ["/"]).map((p) => {
        const v = p === "/" ? whole : p.split("/").filter(Boolean).reduce((x, k) => x?.[k], d);
        if (v === undefined) return { path: p, error: `Property '${p.slice(1)}' not found at path: ` };
        return { path: p, result: like === "11.12" ? shallow(v) : v };
      });
      send({ content: [{ type: "text", text: JSON.stringify({ folderPath: "F", results }) }], isError: false });
    });
  });
  return new Promise((resolve) => server.listen(0, () => resolve({ server, reads, port: server.address().port })));
}

test("readDocument on 11.12.x: depth refused, so the document is read path by path, depth levels down", async () => {
  const { connect, readDocumentFull } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/mcp.mjs", import.meta.url).href);
  const doc = { $Type: "Microflows$Microflow", name: "N", microflowReturnType: { $Type: "DataTypes$BooleanType" },
    objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [
      { $Type: "Microflows$StartEvent", relativeMiddlePoint: { x: 1, y: 2 } },
      { $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$MicroflowCallAction", microflowCall: { $Type: "Microflows$MicroflowCall", microflow: "M.T", parameterMappings: [{ $Type: "Microflows$MicroflowCallParameterMapping", argument: "1" }] } } }] },
    flows: [{ $Type: "Microflows$SequenceFlow", originConnectionIndex: 1 }] };
  const { server, reads, port } = await fakeStudioPro({ "M.N": doc }, "11.12");
  try {
    const client = await connect(port);
    const full = await readDocumentFull(client, "Microflows$Microflow", "M.N", { depth: 8 });
    assert.deepEqual(full.result, doc);
    assert.equal(full.folderPath, "F");
    assert.ok(reads.includes("ped_read_document M.N /"), "the root read by path");
    reads.length = 0;
    const top = await readDocumentFull(client, "Microflows$Microflow", "M.N", { depth: 1 });
    assert.deepEqual(top.result.microflowReturnType, { $Type: "DataTypes$BooleanType" });
    assert.equal(reads.length, 2, "depth 1: the refused read, then the root");
  } finally { server.close(); }
});
function build(spec, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const out = path.join(dir, "out");
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--out", out, ...args], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
    let stdout = "";
    p.stdout.on("data", (c) => (stdout += c));
    p.on("close", (status) => resolve({ status, stdout, wrote: fs.existsSync(out) }));
  });
}
const queued = (microflow, extra = {}) => ({ name: "Caller", module: "M", steps: [{ kind: "call", microflow, queue: "M.Q", ...extra }] });

test("mf-build on 11.12.x reads the called microflow without depth and refuses a value, writing nothing", async () => {
  const { server, port } = await fakeStudioPro({ "M.Bool": { $Type: "Microflows$Microflow", microflowReturnType: { $Type: "DataTypes$BooleanType" } }, "M.Void": { $Type: "Microflows$Microflow", microflowReturnType: { $Type: "DataTypes$VoidType" } } }, "11.12");
  try {
    const r = await build(queued("M.Bool"), "--version", "11.12.6", "--mcp-port", String(port));
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stdout, /REFUSED   M\.Bool returns a Boolean; only a microflow that returns Nothing can run on a task queue \(Studio Pro: CE7033\)/);
    assert.equal(r.wrote, false);
    const ok = await build(queued("M.Void"), "--version", "11.12.6", "--mcp-port", String(port));
    assert.equal(ok.status, 0, ok.stdout);
    assert.equal(ok.wrote, true);
  } finally { server.close(); }
});

test("mf-build on 11.15 reads the return type by path (a whole read leaves Void out) and refuses a value, writing nothing", async () => {
  const flow = (t) => ({ $Type: "Microflows$Microflow", name: "X", microflowReturnType: { $Type: `DataTypes$${t}Type` } });
  const { server, reads, port } = await fakeStudioPro({ "M.Bool": flow("Boolean"), "M.Str": flow("String"), "M.Void": flow("Void"), "M.Void15": flow("Void") });
  try {
    for (const [mf, v] of [["M.Bool", "11.15.0"], ["M.Str", "11.15.0"]]) {
      const r = await build(queued(mf), "--version", v, "--mcp-port", String(port));
      assert.equal(r.status, 2, r.stdout);
      assert.match(r.stdout, /REFUSED .*returns a (Boolean|String); only a microflow that returns Nothing.*CE7033/);
      assert.match(r.stdout, /Nothing written\./);
      assert.equal(r.wrote, false, "no outline or ops written");
    }
    const missing = await build(queued("M.Gone"), "--version", "11.15.0", "--mcp-port", String(port));
    assert.equal(missing.status, 2);
    assert.match(missing.stdout, /M\.Gone couldn't be read/);
    assert.equal(missing.wrote, false);
    const withOut = await build(queued("M.Void", { out: "R" }), "--version", "11.15.0", "--mcp-port", String(port));
    assert.equal(withOut.status, 2);
    assert.match(withOut.stdout, /has out "R"/);
    for (const [mf, v] of [["M.Void", "11.15.0"], ["M.Void15", "11.15.0"]]) {
      const ok = await build(queued(mf), "--version", v, "--mcp-port", String(port));
      assert.equal(ok.status, 0, ok.stdout);
      assert.equal(ok.wrote, true);
    }
    assert.ok(reads.length && reads.every((r) => r.startsWith("ped_read_document ")), "reads only");
  } finally { server.close(); }
});

test("mf-build with a queued call and no port or no Studio Pro refuses and writes nothing", async () => {
  const none = await build(queued("M.Void"), "--version", "11.12.6");
  assert.equal(none.status, 2);
  assert.match(none.stdout, /NO PORT/);
  assert.equal(none.wrote, false);
  const closed = await build(queued("M.Void"), "--version", "11.12.6", "--mcp-port", "1");
  assert.equal(closed.status, 2);
  assert.match(closed.stdout, /NO CONNECTION on port 1/);
  assert.equal(closed.wrote, false);
});

// ---- SPB-056: the shapes 11.12.6 needs, and how it reads them back ------------------------------------------------
test("11.12.x: positions go in relativeMiddlePoint (x and y are ignored there); 11.15 keeps x and y", () => {
  const spec = { name: "P", module: "M", params: [{ name: "V", type: "Integer" }], steps: [{ kind: "var", name: "N", type: "Integer", value: "$V" }] };
  for (const v of ["11.12.2", "11.12.6"]) {
    const objs = outline(spec, v).objects;
    assert.deepEqual(objs.map((o) => o.relativeMiddlePoint), [{ x: 100, y: 200 }, { x: 100, y: 120 }, { x: 250, y: 200 }, { x: 400, y: 200 }]);
    assert.ok(objs.every((o) => !("x" in o) && !("y" in o)));
  }
  const objs = outline(spec, "11.15.0").objects;
  assert.deepEqual(objs.map((o) => [o.x, o.y]), [[100, 200], [100, 120], [250, 200], [400, 200]]);
  assert.ok(objs.every((o) => !("relativeMiddlePoint" in o)));
});

test("--compare on 11.12.x: reads path by path, and matches a type read back as DataTypes and a retrieve by association", async () => {
  const spec = { name: "C", module: "M", params: [{ name: "T", type: "Object", entity: "M.Tag" }],
    steps: [{ kind: "var", name: "N", type: "Integer", value: "1" }, { kind: "retrieve", from: "T", association: "M.Tag_Item", out: "I" }] };
  const at = (x, y, more = {}) => ({ relativeMiddlePoint: { x, y }, ...more });
  // as 11.12.6 stores what mf-build sent (read live in SPB-056)
  const stored = { $Type: "Microflows$Microflow", name: "C", microflowReturnType: { $Type: "DataTypes$VoidType" },
    objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [
      { $Type: "Microflows$StartEvent", ...at(100, 200) },
      { $Type: "Microflows$MicroflowParameterObject", ...at(100, 120), name: "T" },
      { $Type: "Microflows$ActionActivity", ...at(250, 200), action: { $Type: "Microflows$CreateVariableAction", variableType: { $Type: "DataTypes$IntegerType" }, errorHandlingType: "Rollback", variableName: "N", initialValue: "1" } },
      { $Type: "Microflows$ActionActivity", ...at(400, 200), action: { $Type: "Microflows$RetrieveAction", retrieveSource: { $Type: "Microflows$AssociationRetrieveSource", startVariableName: "T", association: "M.Tag_Item" }, errorHandlingType: "Rollback", outputVariableName: "I" } },
      { $Type: "Microflows$EndEvent", ...at(550, 200), returnValue: "" }] },
    flows: [1, 2, 3].map((k) => ({ $Type: "Microflows$SequenceFlow", originConnectionIndex: k })) };
  const { server, port } = await fakeStudioPro({ "M.C": stored }, "11.12");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const compare = () => new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--version", "11.12.6", "--mcp-port", String(port), "--compare"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
    let out = ""; p.stdout.on("data", (c) => (out += c)); p.on("close", (status) => resolve({ status, out }));
  });
  try {
    const ok = await compare();
    assert.equal(ok.status, 0, ok.out);
    assert.match(ok.out, /RESULT    M\.C matches the spec \(5 objects, 3 flows/);
    stored.objectCollection.objects[3].action.retrieveSource.association = "M.Other";
    stored.objectCollection.objects[2].action.variableType = { $Type: "DataTypes$StringType" };
    const bad = await compare();
    assert.equal(bad.status, 1, bad.out);
    assert.match(bad.out, /DIFFERENT .*\/action\/variableType: expected "Integer"/);
    assert.match(bad.out, /DIFFERENT .*association: expected "M\.Tag_Item", found "M\.Other"/);
  } finally { server.close(); }
});

test("--compare on 11.15: what a deep read leaves out is read by path before it counts as a difference", async () => {
  const spec = { name: "D", module: "M", steps: [{ kind: "var", name: "N", type: "Integer", value: "1" }, { kind: "create", entity: "M.E", out: "O", commit: "No", items: {} }] };
  const at = (x, y, more = {}) => ({ relativeMiddlePoint: { x, y }, ...more });
  const stored = { $Type: "Microflows$Microflow", name: "D", objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [
    { $Type: "Microflows$StartEvent", ...at(100, 200) },
    { $Type: "Microflows$ActionActivity", ...at(250, 200), action: { $Type: "Microflows$CreateVariableAction", variableType: { $Type: "DataTypes$IntegerType" }, variableName: "N", initialValue: "1" } },
    { $Type: "Microflows$ActionActivity", ...at(400, 200), action: { $Type: "Microflows$CreateObjectAction", entity: "M.E", outputVariableName: "O", commit: "No", items: [] } },
    { $Type: "Microflows$EndEvent", ...at(550, 200) }] },
    flows: [1, 2, 3].map((k) => ({ $Type: "Microflows$SequenceFlow", originConnectionIndex: k })) };
  const omit = ["/objectCollection/objects/1/action/variableType", "/objectCollection/objects/2/action/commit"];
  const { server, reads, port } = await fakeStudioPro({ "M.D": stored }, "11.15", { omit });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const compare = () => new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--version", "11.15.0", "--mcp-port", String(port), "--compare"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
    let out = ""; p.stdout.on("data", (c) => (out += c)); p.on("close", (status) => resolve({ status, out }));
  });
  try {
    const ok = await compare();
    assert.equal(ok.status, 0, ok.out);
    assert.ok(reads.some((r) => r.includes(omit.join(","))), "the left-out values read by path");
    stored.objectCollection.objects[1].action.variableType = { $Type: "DataTypes$StringType" };
    const bad = await compare();
    assert.equal(bad.status, 1, bad.out);
    assert.match(bad.out, /DIFFERENT \/objectCollection\/objects\/1\/action\/variableType: expected "Integer"/);
  } finally { server.close(); }
});
