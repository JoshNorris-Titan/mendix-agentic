// check-all.mjs: the error-check call's argument shape follows the Studio Pro version. A fake Studio Pro
// connection answers like 11.12.6 (documents required, filters and {} refused, an unknown name "Could not find") or
// like 11.15 (filters, prefix). Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "check-all.mjs");
const { errorCheckShape, errorCheckCalls } = await import(new URL("../hooks/lib.mjs", import.meta.url).href);

// A fake connection. `version` "11.12" or "11.15"; `known` the names that exist. Records every ped_check_errors call.
// `broken`: name -> the error text Studio Pro gives for it.
function studioPro(version, known, broken = {}) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = body ? JSON.parse(body) : {};
      const send = (result) => { res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })); };
      if (msg.method !== "tools/call") return send({});
      const a = msg.params.arguments || {};
      calls.push(a);
      const text = (t, isError = false) => send({ content: [{ type: "text", text: t }], isError });
      if (version === "11.12") {
        if (!Array.isArray(a.documents)) return text("Invalid arguments: documents is required", true);
        const missing = a.documents.find((d) => !known.includes(d.documentName));
        if (missing) return text(`Could not find '${missing.documentName}'`);
        const bad = a.documents.find((d) => broken[d.documentName]);
        return text(bad ? broken[bad.documentName] : "No errors found.");
      }
      if (a.documents) return text("Invalid arguments: unrecognized key documents", true);
      return text("No errors found.");
    });
  });
  return new Promise((resolve) => server.listen(0, () => resolve({ server, calls })));
}

function workspace(settings) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-checkall-"));
  fs.mkdirSync(path.join(ws, ".claude", "state"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "Check test", ...settings }));
  return ws;
}

function run(ws, port, ...args) {
  // this Studio Pro's checker is known to keep up, so a clean answer counts at once (SPB-293; its own tests: error-check.test.mjs)
  fs.writeFileSync(path.join(ws, ".claude", "state", "last-check.json"), JSON.stringify({ unknown: { steady: true, seenAt: Date.now() } }));
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [SCRIPT, "--mcp-port", String(port), ...args], { cwd: ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (out += c));
    p.on("close", (status) => resolve({ status, out }));
  });
}

test("errorCheckShape: filters on 11.15.0 to 11.16.1, documents on 11.12.2 to 11.14.0, unknown (null) for every untested version", () => {
  assert.equal(errorCheckShape("11.15.0"), "filters");
  assert.equal(errorCheckShape("11.16.1"), "filters");
  assert.equal(errorCheckShape("11.15.99"), null);
  assert.equal(errorCheckShape("11.16.99"), null);
  assert.equal(errorCheckShape("12.0.0"), null);
  assert.equal(errorCheckShape("11.12.2"), "documents");
  assert.equal(errorCheckShape("11.12.6"), "documents");
  assert.equal(errorCheckShape("11.13.0"), "documents");
  assert.equal(errorCheckShape("11.13.99"), null);
  assert.equal(errorCheckShape(null), null);
  const c = errorCheckCalls([{ name: "Main.ACT_Save", type: "Microflows$Microflow" }, { name: "Main", type: "Projects$Module" }, { name: "Main", type: "DomainModels$DomainModel" }]);
  assert.deepEqual(JSON.parse(c.documents), { documents: [{ documentType: "Microflows$Microflow", documentName: "Main.ACT_Save" }, { documentType: "DomainModels$DomainModel", documentName: "Main" }] });
  assert.deepEqual(c.filters.map((f) => JSON.parse(f)), [{ filters: { documentNamePrefix: "Main.ACT_Save" } }, { filters: { documentNamePrefix: "Main" } }, { filters: { documentNamePrefix: "Main" } }]);
});

test("check-all on 11.12.x sends documents with each type, and an unknown name is not a pass", async () => {
  const { server, calls } = await studioPro("11.12", ["Main.ACT_Save", "Main"]);
  const ws = workspace({ studioProVersion: "11.12.6" });
  try {
    fs.writeFileSync(path.join(ws, ".claude", "state", "ledger.json"), JSON.stringify({ pending: { "main.act_save": { name: "Main.ACT_Save", type: "Microflows$Microflow" } }, writes: [] }));
    let r = await run(ws, server.address().port, "--docs", "Main.ACT_Save,Main");
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(calls.splice(0), [
      { documents: [{ documentType: "Microflows$Microflow", documentName: "Main.ACT_Save" }] },
      { documents: [{ documentType: "DomainModels$DomainModel", documentName: "Main" }] },
    ]);
    r = await run(ws, server.address().port, "--docs", "Main.ACT_Gone", "--type", "Microflows$Microflow");
    assert.equal(r.status, 3, r.out);
    assert.match(r.out, /NOT FOUND: Could not find 'Main\.ACT_Gone'/);
    // no type known for a qualified name: not sent at all
    calls.splice(0);
    r = await run(ws, server.address().port, "--docs", "Main.SUB_Other");
    assert.equal(r.status, 3, r.out);
    assert.match(r.out, /NO TYPE/);
    assert.equal(calls.length, 0);
  } finally { server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("check-all on 11.15 sends filters.documentNamePrefix", async () => {
  const { server, calls } = await studioPro("11.15", []);
  const ws = workspace({ studioProVersion: "11.15.0" });
  try {
    const r = await run(ws, server.address().port, "--docs", "Main.ACT_Save,Main");
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(calls, [{ filters: { documentNamePrefix: "Main.ACT_Save" } }, { filters: { documentNamePrefix: "Main" } }]);
  } finally { server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("check-all with no version set switches to documents when filters are refused", async () => {
  const { server, calls } = await studioPro("11.12", ["Main"]);
  const ws = workspace({});
  try {
    const r = await run(ws, server.address().port, "--docs", "Main");
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(calls, [{ filters: { documentNamePrefix: "Main" } }, { documents: [{ documentType: "DomainModels$DomainModel", documentName: "Main" }] }]);
  } finally { server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

// An untested version (11.16.99, made up) gets no assumed shape: the same fallback as no version.
test("check-all on an untested version tries filters and falls back to documents", async () => {
  const { server, calls } = await studioPro("11.12", ["Main"]);
  const ws = workspace({ studioProVersion: "11.16.99" });
  try {
    const r = await run(ws, server.address().port, "--docs", "Main");
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(calls, [{ filters: { documentNamePrefix: "Main" } }, { documents: [{ documentType: "DomainModels$DomainModel", documentName: "Main" }] }]);
  } finally { server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("check-all: a name can carry its own type, so a mixed list runs at once", async () => {
  const { server, calls } = await studioPro("11.12", ["Main.Order_Edit", "Main.ACT_Save", "Main.ENUM_Status"]);
  const ws = workspace({ studioProVersion: "11.12.6" });
  try {
    const r = await run(ws, server.address().port, "--docs", "Page:Main.Order_Edit,Microflow:Main.ACT_Save,Enumerations$Enumeration:Main.ENUM_Status", "--type", "Pages$Snippet");
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(calls, [
      { documents: [{ documentType: "Pages$Page", documentName: "Main.Order_Edit" }] },
      { documents: [{ documentType: "Microflows$Microflow", documentName: "Main.ACT_Save" }] },
      { documents: [{ documentType: "Enumerations$Enumeration", documentName: "Main.ENUM_Status" }] },
    ]);
  } finally { server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
  // on 11.15 the type goes in as a documentType filter
  const s15 = await studioPro("11.15", []);
  const ws15 = workspace({ studioProVersion: "11.15.0" });
  try {
    const r = await run(ws15, s15.server.address().port, "--docs", "Page:Main.Order_Edit");
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(s15.calls, [{ filters: { documentNamePrefix: "Main.Order_Edit", documentType: "Pages$Page" } }]);
  } finally { s15.server.close(); fs.rmSync(ws15, { recursive: true, force: true }); }
});

test("check-all on 11.12.6: errors listed with no Check ID are errors, not unknown (SPB-041)", async () => {
  // as Studio Pro 11.12.6 gave them on the throwaway, 2026-11-17
  const one = "'ZZ_RB.ACT_Caller': - The selected microflow 'ZZ_RA.EN_NotAFlow' no longer exists. (at locations: /objectCollection/objects/2)";
  const two = "'ZZ_RB.ACT_Two': - The selected microflow 'A.X' no longer exists. (at locations: /objectCollection/objects/1)\n- The selected microflow 'A.Y' no longer exists. (at locations: /objectCollection/objects/2)";
  const { server } = await studioPro("11.12", ["ZZ_RB.ACT_Caller", "ZZ_RB.ACT_Two", "ZZ_RB.ACT_Ok"], { "ZZ_RB.ACT_Caller": one, "ZZ_RB.ACT_Two": two });
  const ws = workspace({ studioProVersion: "11.12.6" });
  try {
    const r = await run(ws, server.address().port, "--docs", "Microflow:ZZ_RB.ACT_Caller,Microflow:ZZ_RB.ACT_Two,Microflow:ZZ_RB.ACT_Ok");
    assert.equal(r.status, 1, r.out);
    const s = JSON.parse(r.out.trim().split(/\r?\n/).pop());
    assert.deepEqual(s.results.map((x) => [x.status, x.errors]), [["ERRORS", 1], ["ERRORS", 2], ["CLEAN", 0]]);
    assert.match(r.out, /ERRORS 1 +Microflow:ZZ_RB\.ACT_Caller\r?\n +- The selected microflow 'ZZ_RA\.EN_NotAFlow' no longer exists/);
  } finally { server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});
