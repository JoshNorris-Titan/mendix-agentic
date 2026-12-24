// lib/lisp.mjs: Studio Pro 11.17's model scripts (lisp_run_script) as the suite reads them, and check-all.mjs against
// a fake 11.17 connection. The fixture is a real answer from the 11.17 throwaway copy (SPB-066 probe, 2026-12-09).
// Run with: node --test plugins/mendix-agentic/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const L = await import(new URL("../lib/lisp.mjs", import.meta.url).href);
const { connectionKind, errorCheckShape, writesSaveThemselves, isModelWrite } = await import(new URL("../hooks/lib.mjs", import.meta.url).href);
const FIX = path.join(PLUGIN, "test", "fixtures", "studio-pro-11.17");

test("connection kind, error-check shape and saving by version", () => {
  assert.deepEqual(["11.17.0", "11.17.99", "11.15.0", "11.12.6", "11.12.2", "11.16.0", "11.17.1", "11.18.0", "11.18.99", "12.0.0", null].map(connectionKind),
    ["script", null, "documents", "documents", "documents", "documents", "script", "script", null, null, null]);
  assert.equal(errorCheckShape("11.17.0"), "script");
  assert.equal(writesSaveThemselves("11.17.0"), true);
  assert.equal(writesSaveThemselves("11.17.99"), null);
});

test("parse: strings in either quote with escapes, keywords, numbers, commas as space", () => {
  const [f] = L.parse(`(create Constants$Constant Main 'Folder/Sub' (Constant "Say \\"hi\\"\\n" :type 'String', 42))`);
  assert.equal(f.items[0].v, "create");
  assert.equal(f.items[3].v, "Folder/Sub");
  const c = f.items[4];
  assert.equal(c.items[1].v, 'Say "hi"\n');
  assert.deepEqual(c.items[2], { t: "kw", v: "type" });
  assert.deepEqual(c.items[4], { t: "num", v: 42 });
  assert.throws(() => L.parse("(read (A B)"), /unbalanced/);
  assert.throws(() => L.parse("(read 'x)"), /unclosed string/);
});

test("readScript: reads vs writes, and the documents each write touches", () => {
  const r = L.readScript("(find-document Pages$Page Main) (list-folder Main) (read (Pages$Page Main.P :depth 2)) (describe Microflows$Microflow) (check-errors :type Pages$Page :document Main.P)");
  assert.equal(r.writes, false);
  assert.deepEqual(r.forms.find((f) => f.check).check, { type: "Pages$Page", document: "Main.P", page: false, severities: false });
  const w = L.readScript(`(create-module Sales) (create Enumerations$Enumeration Sales "Enums" (Enumeration 'Status')) (update Security$ProjectSecurity nil (set (id "a1") :strictMode true)) (update Security$ModuleSecurity Sales (insert (into moduleRoles) (ModuleRole "User"))) (delete-document Microflows$Microflow Sales.ACT_Old)`);
  assert.equal(w.writes, true);
  assert.deepEqual(w.docs.map((d) => [d.name, d.type]), [
    ["Sales", "Projects$Module"], ["Sales.Status", "Enumerations$Enumeration"], ["Security$ProjectSecurity", "Security$ProjectSecurity"],
    ["Sales", "Security$ModuleSecurity"], [L.WHOLE_APP, ""],
  ]);
  // an unknown command counts as a write; so does a script that doesn't parse but names a write
  assert.equal(L.readScript("(frobnicate x)").writes, true);
  assert.equal(L.readScript("(update A B (set (id 'x') :y 1)").writes, true);
  assert.equal(L.readScript("(read (A B)").writes, false);
  assert.equal(isModelWrite("mcp__mendix__lisp_run_script", { script: "(read (A B))" }), false);
  assert.equal(isModelWrite("mcp__mendix__ped_update_document", {}), true);
});

test("readObjects: a real 11.17 read becomes the objects a JSON read gave", () => {
  const text = fs.readFileSync(path.join(FIX, "read-three-documents.txt"), "utf8");
  const [answer] = L.results(text);
  const [dm, sec, mf] = L.readObjects(answer);
  assert.equal(dm.query, "DomainModels$DomainModel MyFirstModule");
  assert.equal(dm.value.$Type, "DomainModels$DomainModel");
  assert.deepEqual(dm.value.entities, []);
  assert.equal(dm.value.annotations[0].$Type, "DomainModels$Annotation");
  assert.deepEqual(dm.value.annotations[0].location, [60, 240]);
  assert.match(dm.value.annotations[0].caption, /module\. \r\n\r\nAdd new/);
  assert.equal(sec.value.securityLevel, "CheckNothing");
  assert.equal(sec.value.userRoles[0].name, "Administrator");
  assert.ok(sec.value.userRoles[0].moduleRoles.includes("MyFirstModule.User"));
  assert.equal(mf.value.name, "MyFirstLogic");
  assert.equal(mf.value.applyEntityAccess, false);
  assert.deepEqual(mf.value.allowedModuleRoles, []);
  const flow = mf.value.flows[0];
  assert.equal(flow.$Type, "Microflows$SequenceFlow");
  assert.deepEqual(flow.origin, { $ref: "1dae" });
  assert.throws(() => L.readObjects("error: there is no Constants$Constant named Main.Nope"), /there is no/);
});

test("answers: results per command, created names, clean checks, check ids, find-document", () => {
  assert.deepEqual(L.results([{ type: "text", text: '("Created Main.A" "(skipped)")' }]), ["Created Main.A", "(skipped)"]);
  assert.deepEqual(L.createdNames('("Created Main.A" "Created Core.B")'), ["Main.A", "Core.B"]);
  assert.equal(L.isClean("No problems found\n<system-reminder>x</system-reminder>"), true);
  assert.equal(L.checkId('(problems (Main.A Constants$Constant (error "x" ("-"))) :check 3 :page (1 1 1))'), 3);
  assert.deepEqual(L.documentsListed('(documents (Main.Home_Web "") (Main.ACT_A "Flows/Sub"))'), [
    { qualifiedName: "Main.Home_Web", module: "Main", name: "Home_Web", folder: "" },
    { qualifiedName: "Main.ACT_A", module: "Main", name: "ACT_A", folder: "Flows/Sub" },
  ]);
  assert.deepEqual(L.checkCommands([{ name: "Main", type: "Projects$Module" }, { name: "Security$ProjectSecurity", type: "Security$ProjectSecurity" }, { name: "Main.P", type: "Pages$Page" }]),
    ["(check-errors :type DomainModels$DomainModel :document Main)", "(check-errors :type Security$ProjectSecurity)", "(check-errors :type Pages$Page :document Main.P)"]);
  assert.deepEqual(L.checkCommands([{ name: "Main.P", type: "Pages$Page" }, { name: L.WHOLE_APP, type: "" }]), ["(check-errors)"]);
});

// A fake 11.17 connection: tools/list offers lisp_run_script; check-errors answers from `broken` (exact case, prefix),
// and a read of a name not in `known` is an error.
function studioPro1117(known, broken = {}) {
  const scripts = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = body ? JSON.parse(body) : {};
      const send = (result) => { res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, result })); };
      if (msg.method === "tools/list") return send({ tools: [{ name: "lisp_run_script" }, { name: "execute_handler" }] });
      if (msg.method !== "tools/call") return send({});
      const script = msg.params.arguments.script;
      scripts.push(script);
      const doc = (script.match(/:document (\S+?)\)/) || [])[1];
      const read = (script.match(/\(read \(\S+ (\S+) /) || [])[1];
      let out;
      if (read) out = known.includes(read) ? `(read-result (X ${read}) (Constant (id "a1") "${read}"))` : `error: there is no X named ${read}`;
      else {
        const hit = Object.keys(broken).filter((n) => doc && n.startsWith(doc));
        out = hit.length ? `(problems ${hit.map((n) => `(${n} X (error "${broken[n]}" ("-")))`).join(" ")} :check 9 :page (1 ${hit.length} ${hit.length}))` : "No problems found";
      }
      send({ content: [{ type: "text", text: `(${JSON.stringify(out)})` }] });
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, scripts, close: () => server.close() })));
}

function checkAll(ws, args) {
  return new Promise((resolve) => {
    const p = spawn("node", [path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts", "check-all.mjs"), ...args], { cwd: ws });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ code, out, summary: JSON.parse(out.trim().split("\n").pop()) }));
  });
}

test("check-all on 11.17: check-errors per document, a missing name is NOT FOUND, errors counted; no version needed", async () => {
  const sp = await studioPro1117(["Main.ACT_A", "Main.ACT_B"], { "Main.ACT_B": "No action defined" });
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-ca17-"));
  try {
    fs.mkdirSync(path.join(ws, ".claude", "state"), { recursive: true });
    fs.writeFileSync(path.join(ws, ".claude", "state", "last-check.json"), JSON.stringify({ unknown: { steady: true, seenAt: Date.now() } }));
    for (const version of ["11.17.0", undefined]) {
      fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify({ name: "T", checkout: ".", mcpPort: sp.port, ...(version ? { studioProVersion: version } : {}) }));
      sp.scripts.length = 0;
      const r = await checkAll(ws, ["--docs", "Microflow:Main.ACT_A,Microflow:Main.ACT_B,Microflow:Main.ACT_Nope,Main", "--retries", "0"]);
      assert.equal(r.code, 1, r.out);
      assert.deepEqual(r.summary.results.map((x) => x.status), ["CLEAN", "ERRORS", "UNKNOWN", "ERRORS"], r.out);
      assert.match(r.out, /NOT FOUND: there is no X named Main\.ACT_Nope/);
      assert.match(r.out, /\[error\] No action defined/);
      assert.ok(sp.scripts.includes("(check-errors :type Microflows$Microflow :document Main.ACT_A)"), sp.scripts.join("\n"));
      assert.ok(sp.scripts.includes("(check-errors :document Main)"), sp.scripts.join("\n"));
    }
  } finally { sp.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

// SPB-234: 11.17.0's script vocabulary has no list-documents or list-modules (its system prompt; Studio Pro answers
// "unknown form" to both), so they count as writes like any unknown command; its five reads stay reads.
test("readScript: list-documents and list-modules are not 11.17 commands, so they count as writes; unknownCommands names them", () => {
  assert.deepEqual([...L.READ_COMMANDS].sort(), ["check-errors", "describe", "find-document", "list-folder", "read"]);
  for (const s of ["(list-documents)", "(list-modules)", "(find-document Pages$Page Main) (list-documents)"]) {
    const r = L.readScript(s);
    assert.equal(r.writes, true, s);
    assert.deepEqual(r.docs, [{ name: L.WHOLE_APP, type: "" }], s);
  }
  assert.deepEqual(L.unknownCommands("(list-documents) (read (A B)) (list-modules) (list-documents)"), ["list-documents", "list-modules"]);
  assert.deepEqual(L.unknownCommands("(find-document Pages$Page Main) (list-folder Main) (create-module Z)"), []);
  assert.deepEqual(L.unknownCommands("(let ((m 1)) (update A B))"), ["let"]);
  assert.deepEqual(L.unknownCommands("(read (A B)"), [], "a script that doesn't parse names nothing");
  // only real command names: never a form with no head symbol, never text in a comment
  assert.deepEqual(L.unknownCommands("foo ((list-documents))"), []);
  assert.deepEqual(L.unknownCommands("(read (A B)) ; (list-documents)"), []);
});

// SPB-234 review: the refusal's reason only names what is really there, and only gives listing advice when it fits
test("writeReason: a known write, a comment, a headless form, unknown commands; listing advice only for list-documents/list-modules", () => {
  const ADVICE = /find-document.*list-folder.*list_modules tool/;
  // a known write in the script: the generic refusal is the reason, nothing more
  assert.equal(L.writeReason("(find-document Pages$Page Main) (list-documents) (create-module Z)"), "");
  // comments: still refused, and their text is never quoted
  for (const s of ["(read (A B)) ; (list-documents)", "(read (A B)) #| (list-documents) |#"]) {
    assert.equal(L.readScript(s).writes, true, s);
    const why = L.writeReason(s);
    assert.match(why, /has a comment/, s);
    assert.doesNotMatch(why, /list-documents|no command|list_modules/, s);
  }
  // a comment comes first, even when the only write is inside it, and when the comment stops the script parsing
  for (const s of ["(read (A B)) ; (create-module Z)", "(read (A B)) #| (create-module Z) |#", "; Josh's\n(create-module Z)", "; x\n(create-module Z)"]) {
    assert.equal(L.readScript(s).writes, true, s);
    assert.match(L.writeReason(s), /^The script has a comment/, s);
    assert.doesNotMatch(L.writeReason(s), /create-module/, s);
  }
  // a comment whose apostrophe stops the parse, with read commands only, is judged by its words: a read, let through
  assert.equal(L.readScript("; Josh's note\n(read (A B))").writes, false);
  // a command written as a string is said as such
  assert.match(L.writeReason('("frob")'), /^The script has a command written as a string/);
  assert.equal(L.hasComment("(read (A \"x;y\")) (read (B 'a#|b'))"), false, "; and #| inside strings are not comments");
  // no command name: said plainly, never "(no command)"
  for (const s of ["foo", "((list-documents))"]) {
    const why = L.writeReason(s);
    assert.equal(why, "The script has a form with no command name, so it counts as a write.", s);
  }
  // a top-level let: named, with no document-listing advice
  const letWhy = L.writeReason("(let ((m 1)) (read (A B)))");
  assert.match(letWhy, /^let is not a read command over this connection/);
  assert.doesNotMatch(letWhy, ADVICE);
  assert.doesNotMatch(L.writeReason("(frob x)"), ADVICE);
  // list-documents / list-modules: named, with where to list instead
  assert.match(L.writeReason("(list-documents) (list-modules)"), /^list-documents, list-modules are not read commands over this connection/);
  assert.match(L.writeReason("(list-modules)"), ADVICE);
  assert.equal(L.writeReason("(update A B"), "", "a script that doesn't parse gets the generic reason");
});

test("readScript: a write that names no document owes the whole app (review, SPB-072)", () => {
  assert.deepEqual(L.readScript(`(let ((m 1)) (update Microflows$Microflow Main.ACT_X (set (id "a") :caption "x")))`).docs, [{ name: "(whole app)", type: "" }]);
  const bad = L.readScript("; Josh's note\n(create Constants$Constant Main \"\" (Constant \"L\"))");
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.docs, [{ name: "(whole app)", type: "" }]);
  assert.deepEqual(L.readScript("(read (Microflows$Microflow Main.A))").docs, []);
  assert.equal(L.readScript("(check-errors :severities (warning))").forms[0].check.severities, true);
  assert.deepEqual(L.checkCommands([{ name: "Main.(new Microflows$Microflow)", type: "Microflows$Microflow" }]), ["(check-errors :type Microflows$Microflow :document Main)"]);
});

// ---- Studio Pro 11.18, answers saved from the live connection (SPB-258) ----
const at1118 = (f) => L.readObjects(L.results(fs.readFileSync(new URL(`./fixtures/studio-pro-11.18/${f}`, import.meta.url), "utf8"))[0]);
test("11.18's flow reads: its own lists of parameters and objects read as the one collection the suite knows, parameters first", () => {
  const kinds = (f) => at1118(f)[0].value.objectCollection.objects.map((o) => (o.action?.$Type ?? o.$Type).replace("Microflows$", ""));
  assert.equal(kinds("mf-all.read.txt")[0], "MicroflowParameterObject");
  assert.equal(kinds("mf-all.read.txt").length, 11);
  assert.ok(kinds("nanoflow.read.txt").includes("JavaScriptActionCallAction"), kinds("nanoflow.read.txt").join());
  assert.ok(kinds("rule.read.txt").includes("EndEvent"));
  const rule = at1118("rule.read.txt")[0].value;
  assert.equal(rule.objects, undefined); assert.equal(rule.parameters, undefined);
  // a loop's body is a collection in both versions, and stays as it is
  const loop = at1118("mf-loop.read.txt")[0].value.objectCollection.objects.find((o) => o.$Type === "Microflows$LoopedActivity");
  assert.deepEqual(loop.objectCollection.objects.map((o) => o.action.$Type), ["Microflows$LogMessageAction"]);
  const split = at1118("mf-rule-split.read.txt")[0].value.objectCollection.objects.find((o) => o.$Type === "Microflows$ExclusiveSplit");
  assert.equal(split.splitCondition.$Type, "Microflows$RuleSplitCondition");
});
test("11.18's domain model reads by name, and a document that isn't there is an error", () => {
  const dm = at1118("domain-model.read.txt")[0].value;
  assert.deepEqual(dm.entities.map((e) => e.name), ["Customer", "Order"]);
  assert.deepEqual(dm.entities[1].accessRules[0].moduleRoles, ["MyFirstModule.User"]);
  assert.throws(() => L.readObjects(fs.readFileSync(new URL("./fixtures/studio-pro-11.18/not-found.read.txt", import.meta.url), "utf8")), /there is no Microflows\$Nanoflow/);
});
