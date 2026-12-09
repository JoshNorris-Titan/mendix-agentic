// mf-build.mjs on Studio Pro 11.17 (SPB-070): the create script, then --update against a fake 11.17 connection that
// answers with real reads of the same flow from the throwaway's 11.17 copy (fixtures/studio-pro-11.17/mf-small.*,
// captured 2026-12-09: right after the create, and after the main update). The scripts built here are the ones that
// were sent there and passed check-errors and `mx check`. Run with: node --test plugins/mendix-agentic/test/mf-lisp.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readScript } from "../lib/lisp.mjs";
import { documentsWritten } from "../hooks/lib.mjs";
import { str, actionLisp, idsFromRead } from "../skills/studio-pro-authoring/scripts/lib/mf-lisp.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, "..", "skills", "studio-pro-authoring", "scripts", "mf-build.mjs");
const FX = path.join(HERE, "fixtures", "studio-pro-11.17");
const fx = (f) => fs.readFileSync(path.join(FX, f), "utf8").replace(/\r\n/g, "\n");
const SPEC = path.join(FX, "mf-small.spec.json");

// a fake 11.17 connection whose every lisp_run_script answers `answer` (a read of the flow)
function fake(answer) {
  const scripts = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const m = JSON.parse(body);
      if (m.id === undefined) { res.writeHead(202).end(); return; }
      let result = {};
      if (m.method === "initialize") result = { serverInfo: { name: "mendix-studio-pro", version: "11.17.0" } };
      else if (m.method === "tools/list") result = { tools: [{ name: "lisp_run_script" }, { name: "pg_read_page" }] };
      else if (m.method === "tools/call") { scripts.push(m.params.arguments.script); result = { content: [{ type: "text", text: `(${JSON.stringify(answer)})` }] }; }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    });
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ port: server.address().port, scripts, close: () => server.close() })));
}
// runs the builder in an empty folder; returns { code, out, files }
function build(extra = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-lisp-test-"));
  const r = spawnSync(process.execPath, [SCRIPT, "--spec", SPEC, "--version", "11.17.0", "--out", dir, ...extra], { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } });
  const files = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]));
  return { code: r.status, out: r.stdout + r.stderr, files };
}
// spawnSync blocks this process, so the fake server can't answer: run the builder asynchronously
function buildAsync(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mf-lisp-test-"));
  return new Promise((resolve) => {
    import("node:child_process").then(({ execFile }) => {
      execFile(process.execPath, [SCRIPT, "--spec", SPEC, "--version", "11.17.0", "--out", dir, ...extra], { cwd: dir, encoding: "utf8", env: { ...process.env, CLAUDE_PROJECT_DIR: dir } }, (err, stdout, stderr) => {
        const files = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f), "utf8")]));
        resolve({ code: err ? err.code : 0, out: stdout + stderr, files });
      });
    });
  });
}

test("the create script is the one proven on 11.17, with no positions", () => {
  const r = build();
  assert.equal(r.code, 0, r.out);
  assert.equal(r.files["create.lisp"].replace(/\r\n/g, "\n"), fx("mf-small.create.lisp"));
  assert.doesNotMatch(r.files["create.lisp"], /:x |:y |ConnectionSide|relativeMiddlePoint/);
  assert.match(r.out, /--update/);
});

test("the hooks read each built script as a write to that flow", () => {
  for (const f of ["mf-small.create.lisp", "mf-small.update.lisp", "mf-small.finish.lisp"]) {
    const s = readScript(fx(f));
    assert.ok(s.ok, f);
    assert.equal(s.writes, true, `${f} is a write`);
    const docs = documentsWritten("mcp__mendix__lisp_run_script", { script: fx(f) });
    assert.ok(docs.length > 0, f);
    assert.match(JSON.stringify(docs), /MyFirstModule\.ZZ_MfSmall/, f);
  }
});

test("--update after the create: the main update, from the read's ids, with no check yet (range and sort pending)", async () => {
  const sp = await fake(fx("mf-small.read-after-create.txt"));
  try {
    const r = await buildAsync(["--update", "--mcp-port", String(sp.port)]);
    assert.equal(r.code, 0, r.out);
    assert.equal(r.files["update.lisp"].replace(/\r\n/g, "\n"), fx("mf-small.update.lisp"));
    assert.match(r.out, /run --update once more/);
    assert.doesNotMatch(r.files["update.lisp"], /check-errors/);
    assert.match(sp.scripts[0], /^\(read \(Microflows\$Microflow MyFirstModule\.ZZ_MfSmall :depth 6\)\)$/);
  } finally { sp.close(); }
});

test("--update after the main update: the range and sort on Studio Pro's source, then the check", async () => {
  const sp = await fake(fx("mf-small.read-after-update.txt"));
  try {
    const r = await buildAsync(["--update", "--mcp-port", String(sp.port)]);
    assert.equal(r.code, 0, r.out);
    assert.equal(r.files["finish.lisp"].replace(/\r\n/g, "\n"), fx("mf-small.finish.lisp"));
    assert.match(r.files["finish.lisp"], /\(check-errors :type Microflows\$Microflow :document MyFirstModule\.ZZ_MfSmall\)\n$/);
  } finally { sp.close(); }
});

test("--compare is refused on 11.17", () => {
  const r = build(["--compare"]);
  assert.equal(r.code, 2);
  assert.match(r.out, /check-errors/);
});

test("idsFromRead refuses a flow that isn't the one the spec builds", () => {
  const objects = [{ $Type: "Microflows$StartEvent" }, { $Type: "Microflows$ActionActivity" }, { $Type: "Microflows$EndEvent" }];
  const doc = (types) => ({ $id: "r", objectCollection: { objects: types.map((t, k) => ({ $Type: t, $id: `i${k}` })) } });
  assert.deepEqual(idsFromRead(doc(["Microflows$StartEvent", "Microflows$ActionActivity", "Microflows$EndEvent"]), objects).ids, { 0: "i0", 1: "i1", 2: "i2" });
  assert.throws(() => idsFromRead(doc(["Microflows$StartEvent", "Microflows$EndEvent"]), objects), /2 objects/);
  assert.throws(() => idsFromRead(doc(["Microflows$StartEvent", "Microflows$ExclusiveMerge", "Microflows$EndEvent"]), objects), /ExclusiveMerge/);
});

test("strings: double quotes, with quotes and backslashes escaped", () => {
  assert.equal(str(`it's "x" \\ y`), `"it's \\"x\\" \\\\ y"`);
  assert.equal(actionLisp({ $Type: "Microflows$DeleteAction", deleteVariableName: "O" }), `(DeleteAction :deleteVariableName "O")`);
  assert.throws(() => actionLisp({ $Type: "Microflows$ShowPageAction" }), /no 11\.17 form/);
});
