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
// A project-level document (no documentName) is docs.__project; `fail`: name -> a JSON-RPC error its reads answer.
// ped_find_document lists docs whose key starts with "<module>.". `mangle(results, args)`: rewrite a reply's answers.
function fakeStudioPro(docs, like = "11.15", { omit = [], fail = {}, mangle, tools = ["ped_read_document"] } = {}) {
  const reads = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = body ? JSON.parse(body) : {};
      const reply = (o) => { res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...o })); };
      const send = (result) => reply({ result });
      if (msg.method === "tools/list") return send({ tools: tools.map((name) => ({ name })) });
      if (msg.method !== "tools/call") return send({});
      const a = msg.params.arguments || {};
      reads.push(`${msg.params.name} ${a.documentName}${a.paths ? ` ${a.paths}` : ""}`);
      if (like === "11.12" && "depth" in a) return reply({ error: { code: -32602, message: 'MCP error -32602: Input validation error: Invalid arguments for tool ped_read_document: [{"code":"unrecognized_keys","keys":["depth"],"message":"Unrecognized key: \\"depth\\""}]' } });
      // the app's modules: the documents' modules (SPB-136 review: ds-smoke checks fallback user roles against them)
      if (msg.params.name === "list_modules") return send({ content: [{ type: "text", text: JSON.stringify({ modules: [...new Set(Object.keys(docs).filter((k) => k !== "__project").map((k) => k.split(".")[0]))].map((moduleName) => ({ moduleName, writable: true, fromMarketplace: false })) }) }] });
      if (msg.params.name === "ped_find_document") return send({ content: [{ type: "text", text: JSON.stringify({ foundDocuments: Object.keys(docs).filter((k) => k.startsWith(`${a.moduleName}.`)).map((qualifiedName) => ({ qualifiedName, folderPath: "" })) }) }] });
      if (a.documentName === undefined && fail.__project) return send({ content: [{ type: "text", text: fail.__project }], isError: false });
      if (fail[a.documentName]) return reply({ error: { code: -32603, message: fail[a.documentName] } });
      const d = docs[a.documentName ?? "__project"];
      if (!d) return send({ content: [{ type: "text", text: `ERROR: Could not find '${a.documentName}'` }], isError: false });
      // 11.15 leaves defaults out of a whole read: a Void return type is only there read by path
      let whole = like === "11.15" && d.microflowReturnType?.$Type === "DataTypes$VoidType" ? (({ microflowReturnType, ...rest }) => rest)(d) : d;
      if (like === "11.15" && omit.length) {
        whole = structuredClone(whole);
        for (const p of omit) { const ks = p.split("/").filter(Boolean); const last = ks.pop(); delete ks.reduce((x, k) => x?.[k], whole)?.[last]; }
      }
      let results = (a.paths || ["/"]).map((p) => {
        const v = p === "/" ? whole : p.split("/").filter(Boolean).reduce((x, k) => x?.[k], d);
        if (v === undefined) return { path: p, error: `Property '${p.slice(1)}' not found at path: ` };
        return { path: p, result: like === "11.12" ? shallow(v) : v };
      });
      if (mangle) results = mangle(results, a);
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
    // one refused read, then one call per level (each level's paths in one call), not one per object
    assert.ok(reads.length <= 9, `${reads.length} calls`);
    reads.length = 0;
    const top = await readDocumentFull(client, "Microflows$Microflow", "M.N", { depth: 1 });
    assert.deepEqual(top.result.microflowReturnType, { $Type: "DataTypes$BooleanType" });
    assert.deepEqual(reads, ["ped_read_document M.N /"], "depth 1: the root only; the depth refusal is remembered per connection");
  } finally { server.close(); }
});

test("readDocument on 11.12.x: a large document is read in few calls, and past the budget fails loudly by name", async () => {
  const { connect, readDocument, ReadBudgetError } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/mcp.mjs", import.meta.url).href);
  // the reviewer's shape: 40 entities, 10 attributes and 3 access rules of 10 member accesses each
  const dm = { $Type: "DomainModels$DomainModel", entities: Array.from({ length: 40 }, (_, e) => ({ $Type: "DomainModels$Entity", name: `E${e}`,
    generalization: { $Type: "DomainModels$NoGeneralization", persistable: true },
    attributes: Array.from({ length: 10 }, (_, i) => ({ $Type: "DomainModels$Attribute", name: `A${i}`, type: { $Type: "DomainModels$StringAttributeType", length: 200 } })),
    accessRules: Array.from({ length: 3 }, () => ({ $Type: "DomainModels$AccessRule", moduleRoles: ["M.User"], memberAccesses: Array.from({ length: 10 }, (_, i) => ({ $Type: "DomainModels$MemberAccess", attribute: `M.E${e}.A${i}`, accessRights: "ReadWrite" })) })) })) };
  const { server, reads, port } = await fakeStudioPro({ M: dm }, "11.12");
  try {
    const client = await connect(port);
    assert.deepEqual(await readDocument(client, "DomainModels$DomainModel", "M", { depth: 5 }), dm);
    assert.ok(reads.length < 120, `${reads.length} calls (one per object was over 1000)`);
    reads.length = 0;
    await assert.rejects(readDocument(client, "DomainModels$DomainModel", "M", { depth: 5, maxCalls: 5 }),
      (e) => e instanceof ReadBudgetError && e.name === "ReadBudgetError" && /stopped after 5 call\(s\).*budget 5 calls/.test(e.message));
    assert.equal(reads.length, 5, "it stops at the budget");
    await assert.rejects(readDocument(client, "DomainModels$DomainModel", "Gone", { depth: 3 }), /Could not find 'Gone'/);
  } finally { server.close(); }
});
test("path reads match answers by path: a dropped answer is an error, never another path's value", async () => {
  const { connect, readDocument, readProperties } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/mcp.mjs", import.meta.url).href);
  const doc = { $Type: "X", a: { $Type: "A", v: 1 }, b: { $Type: "B", v: 2 }, c: { $Type: "C", v: 3 } };
  // the reply leaves out /a's answer from a multi-path call
  const drop = await fakeStudioPro({ D: doc }, "11.12", { mangle: (rs) => (rs.length > 1 ? rs.filter((r) => r.path !== "/a") : rs) });
  try {
    const client = await connect(drop.port);
    await assert.rejects(readDocument(client, "T", "D", { depth: 2 }), (e) => /read T D \/a: no answer for this path in the reply/.test(e.message) && e.path === "/a");
    await assert.rejects(readProperties(client, "T", "D", ["/a", "/b"]), /T D \/a: no answer for this path in the reply/);
  } finally { drop.server.close(); }
  // answers with no paths at all are taken in order
  const bare = await fakeStudioPro({ D: doc }, "11.12", { mangle: (rs) => rs.map(({ path, ...r }) => r) });
  try {
    const client = await connect(bare.port);
    assert.deepEqual(await readDocument(client, "T", "D", { depth: 2 }), doc);
    assert.deepEqual(await readProperties(client, "T", "D", ["/b/v", "/c/v"]), { "/b/v": 2, "/c/v": 3 });
  } finally { bare.server.close(); }
});

test("readDocument on 11.12.x: the budget is time; a 400-entity domain model reads through", async () => {
  const { connect, readDocumentFull } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/mcp.mjs", import.meta.url).href);
  const dm = { $Type: "DomainModels$DomainModel", entities: Array.from({ length: 400 }, (_, e) => ({ $Type: "DomainModels$Entity", name: `E${e}`,
    generalization: { $Type: "DomainModels$NoGeneralization", persistable: true },
    attributes: Array.from({ length: 8 }, (_, i) => ({ $Type: "DomainModels$Attribute", name: `A${i}`, type: { $Type: "DomainModels$StringAttributeType", length: 200 } })),
    accessRules: Array.from({ length: 3 }, () => ({ $Type: "DomainModels$AccessRule", moduleRoles: ["M.User"], memberAccesses: Array.from({ length: 8 }, (_, i) => ({ $Type: "DomainModels$MemberAccess", attribute: `M.E${e}.A${i}`, accessRights: "ReadWrite" })) })) })) };
  const { server, port } = await fakeStudioPro({ M: dm }, "11.12");
  try {
    const client = await connect(port);
    const r = await readDocumentFull(client, "DomainModels$DomainModel", "M", { depth: 5 });
    assert.deepEqual(r.result, dm);
    assert.ok(r.calls > 200, `${r.calls} calls: past the old 200-call cap, inside the default budget`);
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
test("a version with no row: the connection says whether it takes scripts; a documents one is refused, nothing guessed (SPB-254)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(voidFlow));
  const env = { ...process.env, CLAUDE_PROJECT_DIR: dir };
  const run = (v, ...more) => new Promise((resolve) => {
    const c = spawn(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--out", path.join(dir, "out"), "--version", v, ...more], { cwd: dir, env });
    let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d));
    c.on("close", (status) => resolve({ status, out, files: fs.existsSync(path.join(dir, "out")) ? fs.readdirSync(path.join(dir, "out")) : [] }));
  });
  // every version with no row the same way, next to a proven one or not
  for (const v of ["11.12.99", "11.16.99", "11.17.99", "12.0.0"]) {
    const closed = await run(v);
    assert.equal(closed.status, 2, v);
    assert.match(closed.out, /NOT PROVEN on Studio Pro .* couldn't be asked .* Open the app in Studio Pro/);
    const { server, port } = await fakeStudioPro({}, "11.12");
    try {
      const docs = await run(v, "--mcp-port", String(port));
      assert.equal(docs.status, 2, v);
      assert.match(docs.out, /It takes documents.*--version 11\.12\.9 or --version 11\.16\.1.*Nothing written/s);
    } finally { server.close(); }
    assert.deepEqual(closed.files, []);
  }
  const { server, port } = await fakeStudioPro({}, "11.12", { tools: ["lisp_run_script"] });
  try {
    const script = await run("11.17.99", "--mcp-port", String(port));
    assert.equal(script.status, 0, script.out);
    assert.deepEqual(script.files, ["create.lisp"]);
    assert.match(script.out, /NOTE: Studio Pro 11\.17\.99 has no row/);
  } finally { server.close(); }
});

test("11.12.2 and 11.12.6: positions go in relativeMiddlePoint (x and y are ignored there, SPB-056/SPB-134); 11.15 keeps x and y", () => {
  const spec = { name: "P", module: "M", params: [{ name: "V", type: "Integer" }], steps: [{ kind: "var", name: "N", type: "Integer", value: "$V" }] };
  for (const v of ["11.12.2", "11.12.6"]) {
    const objs = outline(spec, v).objects;
    assert.deepEqual(outline(spec, `${v}.12345`).objects.map((o) => o.relativeMiddlePoint), objs.map((o) => o.relativeMiddlePoint), `a build number on ${v}`);
    assert.deepEqual(objs.map((o) => o.relativeMiddlePoint), [{ x: 100, y: 200 }, { x: 100, y: 120 }, { x: 250, y: 200 }, { x: 400, y: 200 }], v);
    assert.ok(objs.every((o) => !("x" in o) && !("y" in o)), v);
  }
  for (const v of ["11.15.0"]) {
    const o2 = outline(spec, v).objects;
    assert.deepEqual(o2.map((o) => [o.x, o.y]), [[100, 200], [100, 120], [250, 200], [400, 200]], v);
    assert.ok(o2.every((o) => !("relativeMiddlePoint" in o)), v);
  }
});

test("11.12.2: a retrieve with a range is refused before anything is written, in a split and with a build number too (SPB-134); other versions build it", () => {
  const retrieve = { kind: "retrieve", entity: "M.E", out: "Rows", range: { offset: 0, limit: 10 } };
  const run = (spec, v) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
    fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
    const r = spawnSync(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--out", path.join(dir, "out"), "--version", v], { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
    return { ...r, wrote: fs.existsSync(path.join(dir, "out")) };
  };
  const flat = { name: "R", module: "M", steps: [retrieve] };
  const nested = { name: "S", module: "M", steps: [{ kind: "split", expression: "true", then: [], else: [retrieve] }] };
  for (const [spec, v] of [[flat, "11.12.2"], [nested, "11.12.2"], [flat, "11.12.2.98765"]]) {
    const r = run(spec, v);
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stdout, /CAN'T BUILD on 11\.12\.2: the retrieve into \$Rows has a range/);
    assert.match(r.stdout, /Nothing written\./);
    assert.equal(r.wrote, false);
  }
  const ok = run({ name: "F", module: "M", steps: [{ ...retrieve, range: undefined, first: true }] }, "11.12.2");
  assert.equal(ok.status, 0, ok.stdout);
  for (const v of ["11.12.6", "11.15.0"]) {
    const r = run(flat, v);
    assert.equal(r.status, 0, v);
    assert.doesNotMatch(r.stderr, /range is unproven/, v);
  }
});

test("--compare on 11.12.2 with a ranged spec still compares (only a build is refused), and shows the range 11.12.2 left", async () => {
  const spec = { name: "G", module: "M", steps: [{ kind: "retrieve", entity: "M.E", out: "Rows", range: { offset: 0, limit: 10 } }] };
  const at = (x, y, more = {}) => ({ relativeMiddlePoint: { x, y }, ...more });
  const stored = { $Type: "Microflows$Microflow", name: "G", microflowReturnType: { $Type: "DataTypes$VoidType" },
    objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [
      { $Type: "Microflows$StartEvent", ...at(100, 200) },
      { $Type: "Microflows$ActionActivity", ...at(250, 200), action: { $Type: "Microflows$RetrieveAction", retrieveSource: { $Type: "Microflows$DatabaseRetrieveSource", entity: "M.E", xPathConstraint: "", range: { $Type: "Microflows$CustomRange", offsetExpression: "0", limitExpression: "10" } }, errorHandlingType: "Rollback", outputVariableName: "Rows" } },
      { $Type: "Microflows$EndEvent", ...at(400, 200), returnValue: "" }] },
    flows: [1, 2].map((k) => ({ $Type: "Microflows$SequenceFlow", originConnectionIndex: k })) };
  const { server, port } = await fakeStudioPro({ "M.G": stored }, "11.12");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const compare = () => new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--version", "11.12.2", "--mcp-port", String(port), "--compare"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
    let out = ""; p.stdout.on("data", (c) => (out += c)); p.on("close", (status) => resolve({ status, out }));
  });
  try {
    const ok = await compare();
    assert.equal(ok.status, 0, ok.out);
    assert.doesNotMatch(ok.out, /CAN'T BUILD/);
    assert.match(ok.out, /RESULT    M\.G matches the spec/);
    // what 11.12.2's connection leaves: the constructor's "all objects" range (SPB-134)
    stored.objectCollection.objects[1].action.retrieveSource.range = { $Type: "Microflows$ConstantRange", singleObject: false };
    const bad = await compare();
    assert.equal(bad.status, 1, bad.out);
    assert.match(bad.out, /DIFFERENT .*retrieveSource\/range/);
  } finally { server.close(); }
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
    assert.match(ok.out, /READ      M\.C path by path \(the read refuses depth\): \d+ call\(s\)/);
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

test("ds-smoke: a domain model read that fails is a failure, not an entity that isn't there (11.12.x fake)", async () => {
  const DS = path.join(path.dirname(SCRIPT), "ds-smoke.mjs");
  const flow = (entity) => ({ $Type: "Microflows$Microflow", applyEntityAccess: true, allowedModuleRoles: ["M.User"],
    objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [{ $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$CreateObjectAction", entity, outputVariableName: "O", items: [] } }] } });
  const docs = { __project: { $Type: "Security$ProjectSecurity", userRoles: [{ $Type: "Security$UserRole", name: "U", moduleRoles: ["M.User"] }] },
    "M.DS_Make": flow("M.E"), "M.DS_Other": flow("Gone.E") };
  const run = (port) => new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-smoke-test-"));
    const p = spawn(process.execPath, [DS, "--mcp-port", String(port), "--modules", "M"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
    let out = ""; p.stdout.on("data", (c) => (out += c)); p.on("close", (status) => resolve({ status, out }));
  });
  // the M domain model's read breaks part way (a connection error): exit 2, named, not "not in its module's domain model"
  const broken = await fakeStudioPro(docs, "11.12", { fail: { M: "MCP error -32603: connection reset" } });
  try {
    const r = await run(broken.port);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /READ FAILED the M domain model \(for M\.E\): Error: .*connection reset/);
    assert.doesNotMatch(r.out, /not in its module's domain model/);
  } finally { broken.server.close(); }
  // a child path the domain model read can't find part way is a failed read, not "no such module"
  const partial = await fakeStudioPro({ ...docs, M: { $Type: "DomainModels$DomainModel", entities: [{ $Type: "DomainModels$Entity", name: "E", accessRules: [{ $Type: "DomainModels$AccessRule", moduleRoles: ["M.User"] }] }] } }, "11.12",
    { mangle: (rs, a) => (a.documentName === "M" ? rs.map((r) => (/accessRules/.test(r.path) ? { path: r.path, error: `Property '${r.path.slice(1)}' not found at path: ` } : r)) : rs) });
  try {
    const r = await run(partial.port);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /READ FAILED the M domain model \(for M\.E\): Error: read DomainModels\$DomainModel M \/entities\/0\/accessRules.*not found at path/);
  } finally { partial.server.close(); }
  // a flow that can't be read is exit 2, not "flagged"
  const badFlow = await fakeStudioPro(docs, "11.12", { mangle: (rs, a) => (a.documentName === "M.DS_Make" ? rs.map((r) => (r.path.startsWith("/objectCollection") ? { path: r.path, error: "connection reset" } : r)) : rs) });
  try {
    const r = await run(badFlow.port);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /READ FAILED M\.DS_Make: Error: .*connection reset/);
  } finally { badFlow.server.close(); }
  // 11.12.6 can't read project security at all: a plain NOT SUPPORTED, not a crash
  const noSec = await fakeStudioPro(docs, "11.12", { fail: { __project: "ERROR: Unknown document type 'Security$ProjectSecurity'. " } });
  try {
    const r = await run(noSec.port);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /^NOT SUPPORTED: this Studio Pro's connection \(version not set\) answers "Unknown document type" for Security\$ProjectSecurity/);
  } finally { noSec.server.close(); }
  // a module with no domain model at all still reads as an unknown entity, as before
  const ok = await fakeStudioPro({ ...docs, M: { $Type: "DomainModels$DomainModel", entities: [{ $Type: "DomainModels$Entity", name: "E", accessRules: [{ $Type: "DomainModels$AccessRule", moduleRoles: ["M.User"], allowCreate: true }] }] } }, "11.12");
  try {
    const r = await run(ok.port);
    assert.doesNotMatch(r.out, /READ FAILED/, r.out);
    assert.match(r.out, /Gone\.E \(not in its module's domain model\)/);
  } finally { ok.server.close(); }
});

// A Mendix unit as BSON, the way mprcontents stores one (lists start with a storage marker), for the disk route
function bsonUnit(obj, isArray = false) {
  const parts = [];
  const entries = isArray ? [[0, 2], ...obj.map((v, i) => [i + 1, v])] : Object.entries(obj);
  for (const [k, v] of entries) {
    const key = Buffer.from(String(k) + "\0");
    if (typeof v === "string") { const s = Buffer.from(v + "\0"); const len = Buffer.alloc(4); len.writeInt32LE(s.length); parts.push(Buffer.from([2]), key, len, s); }
    else if (typeof v === "boolean") parts.push(Buffer.from([8]), key, Buffer.from([v ? 1 : 0]));
    else if (typeof v === "number") { const n = Buffer.alloc(4); n.writeInt32LE(v); parts.push(Buffer.from([16]), key, n); }
    else if (Array.isArray(v)) parts.push(Buffer.from([4]), key, bsonUnit(v, true));
    else parts.push(Buffer.from([3]), key, bsonUnit(v));
  }
  const body = Buffer.concat([...parts, Buffer.from([0])]);
  const len = Buffer.alloc(4); len.writeInt32LE(body.length + 4);
  return Buffer.concat([len, body]);
}

// SPB-136: on 11.12.6 the connection can't read project security; the model service, else the checkout, gives the user
// roles. The flow role M.User reaches Other.E only through user role U, which holds Other.Reader (read-only on Other.E).
test("ds-smoke on 11.12.6: user roles from the model service, else the checkout, else NOT SUPPORTED naming both", async () => {
  const DS = path.join(path.dirname(SCRIPT), "ds-smoke.mjs");
  const flow = { $Type: "Microflows$Microflow", applyEntityAccess: true, allowedModuleRoles: ["M.User"],
    objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [{ $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$CreateObjectAction", entity: "Other.E", outputVariableName: "O", items: [] } }] } };
  const other = { $Type: "DomainModels$DomainModel", entities: [{ $Type: "DomainModels$Entity", name: "E", accessRules: [{ $Type: "DomainModels$AccessRule", moduleRoles: ["Other.Reader"], allowCreate: false }] }] };
  const sp = await fakeStudioPro({ "M.DS_Make": flow, Other: other }, "11.12", { fail: { __project: "ERROR: Unknown document type 'Security$ProjectSecurity'. " } });
  const roles = [{ $ID: "r1", $Type: "Security$UserRole", name: "U", moduleRoles: ["M.User", "Other.Reader"] }];
  const asked = [];
  const ms = http.createServer((req, res) => {
    asked.push(`${req.method} ${req.url} ${req.headers.authorization}`);
    if (req.method !== "GET") { res.writeHead(405); return res.end(); }
    if (req.url.startsWith("/model/units?documentType=Security%24ProjectSecurity")) { res.writeHead(200); return res.end(JSON.stringify([{ $ID: "ps1" }])); }
    if (req.url === "/model/unit/by-id/ps1") { res.writeHead(200); return res.end(JSON.stringify({ $ID: "ps1", $Type: "Security$ProjectSecurity", userRoles: roles })); }
    res.writeHead(404); res.end("no");
  });
  await new Promise((r) => ms.listen(0, "127.0.0.1", r));
  const lad = fs.mkdtempSync(path.join(os.tmpdir(), "ds-smoke-lad-"));
  fs.mkdirSync(path.join(lad, "mendix-agentic"));
  fs.writeFileSync(path.join(lad, "mendix-agentic", "spb136.model-token"), `${ms.address().port} tok136`);
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), "ds-smoke-co-"));
  fs.mkdirSync(path.join(checkout, "mprcontents", "ab", "cd"), { recursive: true });
  fs.writeFileSync(path.join(checkout, "mprcontents", "ab", "cd", "abcd.mxunit"),
    bsonUnit({ $Type: "Security$ProjectSecurity", UserRoles: [{ $Type: "Security$UserRole", Name: "U", ModuleRoles: ["M.User", "Other.Reader"] }] }));
  const run = (args) => new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-smoke-test-"));
    const p = spawn(process.execPath, [DS, "--mcp-port", String(sp.port), "--modules", "M", ...args], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir, LOCALAPPDATA: lad } });
    let out = ""; p.stdout.on("data", (c) => (out += c)); p.on("close", (status) => resolve({ status, out }));
  });
  try {
    // the model service: read-only GETs with the app's token, and the role followed through user role U
    const a = await run(["--model-app", "spb136", "--checkout", checkout]);
    assert.equal(a.status, 1, a.out);
    assert.match(a.out, /^SECURITY  user roles from the model service \(127\.0\.0\.1:\d+, spb136\)/m);
    assert.doesNotMatch(a.out, /last save/);
    assert.match(a.out, /M\.User \(user role U: Other\.Reader\) may not create Other\.E/);
    assert.ok(asked.length === 2 && asked.every((x) => x.startsWith("GET ") && x.endsWith("Bearer tok136")), asked.join("\n"));
    // no model service for that app: the checkout on disk, said to be the last save; same finding
    const b = await run(["--model-app", "nosuchapp", "--checkout", checkout]);
    assert.equal(b.status, 1, b.out);
    assert.match(b.out, /^SECURITY  user roles from the checkout on disk \(.*abcd\.mxunit; the last save\)/m);
    assert.match(b.out, /The last save: save in Studio Pro first/);
    assert.match(b.out, /M\.User \(user role U: Other\.Reader\) may not create Other\.E/);
    // the right granted: OK on the same route
    other.entities[0].accessRules[0].allowCreate = true;
    const c = await run(["--model-app", "nosuchapp", "--checkout", checkout]);
    assert.equal(c.status, 0, c.out);
    // neither route: exit 2, each route's reason named, nothing scanned
    const d = await run(["--model-app", "nosuchapp", "--checkout", path.join(checkout, "missing")]);
    assert.equal(d.status, 2, d.out);
    assert.match(d.out, /^NOT SUPPORTED: .*model service: no model service token for nosuchapp.*; checkout: no MPR v2 checkout \(mprcontents\)/);
    assert.doesNotMatch(d.out, /RESULT/);
    // two project security units on disk (a half-resolved merge) is not guessed between
    fs.writeFileSync(path.join(checkout, "mprcontents", "ab", "cd", "abce.mxunit"), fs.readFileSync(path.join(checkout, "mprcontents", "ab", "cd", "abcd.mxunit")));
    const e = await run(["--model-app", "nosuchapp", "--checkout", checkout]);
    assert.equal(e.status, 2, e.out);
    assert.match(e.out, /checkout: 2 Security\$ProjectSecurity units under .*, not one/);
  } finally { sp.server.close(); ms.close(); }
});

// SPB-136 review: user roles from another app are refused, a flow role no user role holds is not OK, the model
// service's refusal is named without its reply body, a bare option is refused, and a bad unit file is named.
test("ds-smoke on 11.12.6 (review): wrong app, unheld role, why not the model service, bare options, bad units", async () => {
  const DS = path.join(path.dirname(SCRIPT), "ds-smoke.mjs");
  const flow = { $Type: "Microflows$Microflow", applyEntityAccess: true, allowedModuleRoles: ["M.User"],
    objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [{ $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$CreateObjectAction", entity: "Other.E", outputVariableName: "O", items: [] } }] } };
  const other = { $Type: "DomainModels$DomainModel", entities: [{ $Type: "DomainModels$Entity", name: "E", accessRules: [{ $Type: "DomainModels$AccessRule", moduleRoles: ["Other.Reader"], allowCreate: true }] }] };
  const sp = await fakeStudioPro({ "M.DS_Make": flow, Other: other }, "11.12", { fail: { __project: "ERROR: Unknown document type 'Security$ProjectSecurity'. " } });
  const SECRET = "s3cret-body-text";
  const ms = http.createServer((req, res) => { res.writeHead(401); res.end(SECRET); });
  await new Promise((r) => ms.listen(0, "127.0.0.1", r));
  const lad = fs.mkdtempSync(path.join(os.tmpdir(), "ds-smoke-lad-"));
  fs.mkdirSync(path.join(lad, "mendix-agentic"));
  fs.writeFileSync(path.join(lad, "mendix-agentic", "refuses.model-token"), `${ms.address().port} tok`);
  const checkoutWith = (roles) => {
    const c = fs.mkdtempSync(path.join(os.tmpdir(), "ds-smoke-co-"));
    fs.mkdirSync(path.join(c, "mprcontents", "ab"), { recursive: true });
    fs.writeFileSync(path.join(c, "mprcontents", "ab", "ps.mxunit"), bsonUnit({ $Type: "Security$ProjectSecurity", UserRoles: roles.map(([Name, ModuleRoles]) => ({ $Type: "Security$UserRole", Name, ModuleRoles })) }));
    return c;
  };
  const run = (args) => new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-smoke-test-"));
    const p = spawn(process.execPath, [DS, "--mcp-port", String(sp.port), "--modules", "M", ...args], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir, LOCALAPPDATA: lad } });
    let out = ""; p.stdout.on("data", (c) => (out += c)); p.on("close", (status) => resolve({ status, out }));
  });
  try {
    // another app's user roles (the throwaway's modules) against this app: WRONG APP, exit 2, nothing scanned
    const wrong = await run(["--model-app", "none", "--checkout", checkoutWith([["User", ["Administration.User", "FeedbackModule.User", "System.User", "MyFirstModule.User"]]])]);
    assert.equal(wrong.status, 2, wrong.out);
    assert.match(wrong.out, /^WRONG APP: the user roles from the checkout on disk .* name module\(s\) Administration, FeedbackModule, MyFirstModule, which the app on port \d+ doesn't have/m);
    assert.doesNotMatch(wrong.out, /^OK|RESULT/m);
    // this app's modules, but no user role holds the flow's role: flagged, exit 1, never OK
    const unheld = await run(["--model-app", "none", "--checkout", checkoutWith([["U", ["Other.Reader", "System.User"]]])]);
    assert.equal(unheld.status, 1, unheld.out);
    assert.match(unheld.out, /^FLAG      M\.DS_Make/m);
    assert.match(unheld.out, /no user role holds M\.User/);
    assert.doesNotMatch(unheld.out, /every write is allowed/);
    // the model service refuses (401): the checkout is used, the SECURITY lines say why, and its body is never printed
    const why = await run(["--model-app", "refuses", "--checkout", checkoutWith([["U", ["M.User", "Other.Reader"]]])]);
    assert.equal(why.status, 0, why.out);
    assert.match(why.out, /The model service wasn't used: the model service on 127\.0\.0\.1:\d+ refused the unit list: HTTP 401.*\(each request has 10 s\)/);
    assert.match(why.out, /^OK        M\.DS_Make/m);
    assert.ok(!why.out.includes(SECRET), why.out);
    // a bare option is a usage error, not the default
    for (const bare of [["--checkout"], ["--model-app", "--checkout", "x"]]) {
      const r = await run(bare);
      assert.equal(r.status, 2, r.out);
      assert.match(r.out, /^USAGE: --(checkout|model-app) needs a value/);
    }
  } finally { sp.server.close(); ms.close(); }
});

test("project-security.mjs: no reply body in errors, a time limit per step, bad units and role lists named", async () => {
  const { userRolesFromModelService, userRolesFromDisk, unknownModules } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/project-security.mjs", import.meta.url).href);
  const lad = fs.mkdtempSync(path.join(os.tmpdir(), "ps-lad-"));
  fs.mkdirSync(path.join(lad, "mendix-agentic"));
  const serve = async (handler) => { const s = http.createServer(handler); await new Promise((r) => s.listen(0, "127.0.0.1", r)); return s; };
  const SECRET = "s3cret";
  const cases = [
    ["notjson", (req, res) => { res.writeHead(200); res.end(`not json ${SECRET}`); }, /answered the unit list with something that isn't JSON$/],
    ["hangs", (req, res) => { res.writeHead(200); res.write("["); }, /gave the unit list no answer within 0\.3 s/],
    ["nullrole", (req, res) => { res.writeHead(200); res.end(req.url.startsWith("/model/units") ? JSON.stringify([{ $ID: "p" }]) : JSON.stringify({ userRoles: [null] })); }, /user role 0 has no name/],
  ];
  for (const [app, handler, expected] of cases) {
    const s = await serve(handler);
    fs.writeFileSync(path.join(lad, "mendix-agentic", `${app}.model-token`), `${s.address().port} tok`);
    try {
      const err = await userRolesFromModelService(app, { localAppData: lad, timeoutMs: 300 }).then(() => null, (e) => e);
      assert.ok(err, app);
      assert.match(err.message, expected);
      assert.ok(!err.message.includes(SECRET), err.message);
    } finally { s.closeAllConnections(); s.close(); }
  }
  // a unit file that names the type but whose length header is wrong, or that can't be decoded: named
  const c = fs.mkdtempSync(path.join(os.tmpdir(), "ps-co-"));
  fs.mkdirSync(path.join(c, "mprcontents"));
  const good = bsonUnit({ $Type: "Security$ProjectSecurity", UserRoles: [] });
  const f = path.join(c, "mprcontents", "bad.mxunit");
  const badLen = Buffer.from(good); badLen.writeInt32LE(good.length + 7, 0);
  fs.writeFileSync(f, badLen);
  assert.throws(() => userRolesFromDisk(c), (e) => e.message.includes(f) && /length header doesn't match/.test(e.message));
  const badType = Buffer.from(good); badType[4] = 0x7f; // an element type the reader doesn't know
  fs.writeFileSync(f, badType);
  assert.throws(() => userRolesFromDisk(c), (e) => e.message.includes(f) && /can't be read: unsupported BSON type/.test(e.message));
  assert.deepEqual(unknownModules([{ name: "U", moduleRoles: ["System.User", "A.R", "B.R"] }], ["A"]), ["B"]);
});

test("--compare: a position missing from the read is read by path, and one that can't be read is a difference", async () => {
  const spec = { name: "Q", module: "M", steps: [{ kind: "var", name: "N", type: "String", value: "'a'" }] };
  const at = (x, y) => ({ relativeMiddlePoint: { x, y } });
  const stored = { $Type: "Microflows$Microflow", name: "Q", objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [
    { $Type: "Microflows$StartEvent", ...at(100, 200) },
    { $Type: "Microflows$ActionActivity", ...at(250, 200), action: { $Type: "Microflows$CreateVariableAction", variableName: "N", initialValue: "'a'" } },
    { $Type: "Microflows$EndEvent", ...at(400, 200) }] },
    flows: [1, 2].map((k) => ({ $Type: "Microflows$SequenceFlow", originConnectionIndex: k })) };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
  const compare = (port) => new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--version", "11.15.0", "--mcp-port", String(port), "--compare"], { cwd: dir, env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
    let out = ""; p.stdout.on("data", (c) => (out += c)); p.on("close", (status) => resolve({ status, out }));
  });
  const omit = ["/objectCollection/objects/1/relativeMiddlePoint"];
  let f = await fakeStudioPro({ "M.Q": stored }, "11.15", { omit });
  try {
    const ok = await compare(f.port);
    assert.equal(ok.status, 0, ok.out);
    assert.ok(f.reads.some((r) => r.includes("/objectCollection/objects/1/relativeMiddlePoint")), "read by path");
  } finally { f.server.close(); }
  stored.objectCollection.objects[1].relativeMiddlePoint = { x: 0, y: 0 };
  f = await fakeStudioPro({ "M.Q": stored }, "11.15", { omit });
  try {
    const moved = await compare(f.port);
    assert.equal(moved.status, 1, moved.out);
    assert.match(moved.out, /objects\/1: position 0,0, spec builds 250,200/);
  } finally { f.server.close(); }
  // the position read itself fails: exit 2 named, not 1 ("differences") with a stack trace
  stored.objectCollection.objects[1].relativeMiddlePoint = { x: 250, y: 200 };
  f = await fakeStudioPro({ "M.Q": stored }, "11.15", { omit, mangle: (rs, a) => (a.paths ? [] : rs) });
  try {
    const broke = await compare(f.port);
    assert.equal(broke.status, 2, broke.out);
    assert.match(broke.out, /NOT READABLE M\.Q's positions: Error: .*no answer for this path in the reply/);
  } finally { f.server.close(); }
  delete stored.objectCollection.objects[1].relativeMiddlePoint;
  f = await fakeStudioPro({ "M.Q": stored }, "11.15");
  try {
    const none = await compare(f.port);
    assert.equal(none.status, 1, none.out);
    assert.match(none.out, /objects\/1: no position could be read, spec builds 250,200/);
  } finally { f.server.close(); }
});

// SPB-133: --compare's connect wasn't caught, so a closed Studio Pro exited 1, the "differences found" code.
test("--compare with nothing listening exits 2 with one NO CONNECTION line, never 1 (differences) or a stack trace", async () => {
  const closed = http.createServer();
  const port = await new Promise((resolve) => closed.listen(0, "127.0.0.1", () => resolve(closed.address().port)));
  await new Promise((resolve) => closed.close(resolve));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-build-test-"));
  fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(voidFlow));
  const r = spawnSync(process.execPath, [SCRIPT, "--spec", path.join(dir, "spec.json"), "--version", "11.15.0", "--mcp-port", String(port), "--compare"], { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stdout.trim(), new RegExp(`^NO CONNECTION on port ${port} \\(.+\\).*$`));
  assert.equal(r.stdout.trim().split(/\r?\n/).length, 1, r.stdout);
  assert.equal(r.stderr, "");
});
