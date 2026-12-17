// SPB-135: every suite script that reads a document to a depth goes through lib/mcp.mjs readDocument, so it works where
// ped_read_document refuses `depth` (11.12.6: one level per path) as well as where it takes it (11.15). Fake connections
// on localhost stand in for Studio Pro.
// Run with: node --test plugins/mendix-agentic/test/depth-reads.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPTS = path.join(PLUGIN, "skills", "studio-pro-authoring", "scripts");
const { connect, readDocumentFull } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/mcp.mjs", import.meta.url).href);

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const stub = (v) => (isObj(v) ? { $Type: v.$Type } : Array.isArray(v) ? v.map((x) => (isObj(x) ? { $Type: x.$Type } : x)) : v);
const oneLevel = (v) => (isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stub(x)])) : v);
const shallow = (v) => (Array.isArray(v) ? v.map(oneLevel) : oneLevel(v));
const REFUSAL = 'MCP error -32602: Input validation error: Invalid arguments for tool ped_read_document: [{"code":"unrecognized_keys","keys":["depth"],"message":"Unrecognized key: \\"depth\\""}]';

// docs: "<type> <name>" -> the document ("<type>" alone for a project-level one). like "11.12" refuses depth and answers
// one level below each path; "11.15" takes depth and answers in full. answers: tool -> its text, for every other tool.
async function fake(docs, like, answers = {}) {
  const reads = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = body ? JSON.parse(body) : {};
      const reply = (o) => { res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...o })); };
      const text = (t) => reply({ result: { content: [{ type: "text", text: t }], isError: false } });
      if (msg.method === "tools/list") return reply({ result: { tools: ["ped_read_document", ...Object.keys(answers)].map((name) => ({ name, inputSchema: { type: "object" } })) } });
      if (msg.method !== "tools/call") return reply({ result: {} });
      const { name, arguments: a = {} } = msg.params;
      if (name !== "ped_read_document") return text(answers[name] ?? "{}");
      reads.push(a);
      if (like === "11.12" && "depth" in a) return reply({ error: { code: -32602, message: REFUSAL } });
      const d = docs[[a.documentType, a.documentName].filter(Boolean).join(" ")];
      if (!d) return text(`ERROR: Could not find '${a.documentName ?? a.documentType}'`);
      text(JSON.stringify({ folderPath: "F", results: (a.paths || ["/"]).map((p) => {
        const v = p.split("/").filter(Boolean).reduce((x, k) => x?.[k], d);
        return v === undefined ? { path: p, error: `Property '${p}' not found` } : { path: p, result: like === "11.12" ? shallow(v) : v };
      }) }));
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  return { server, reads, port: server.address().port };
}

function workspace(settings = {}) {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), "mx-depth-"));
  fs.mkdirSync(path.join(ws, ".claude"));
  fs.writeFileSync(path.join(ws, ".claude", "mendix-project.json"), JSON.stringify(settings));
  return ws;
}
function run(script, args, ws) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(SCRIPTS, script), ...args.map(String)], { cwd: ws, env: { ...process.env, CLAUDE_PROJECT_DIR: ws } });
    let out = "";
    p.stdout.on("data", (c) => (out += c));
    p.stderr.on("data", (c) => (out += c));
    p.on("close", (status) => resolve({ status, out }));
  });
}
// the text a probe printed under the label that starts with `label`
const section = (out, label) => out.split(/^=== /m).find((s) => s.startsWith(label)) ?? "";

// Does a script send depth to ped_read_document? Looks at each call's argument block: from the tool name on, the lines
// after it while a bracket opened there is still open, or while the text so far ends in "," or a shell's "\" or
// PowerShell's "`" (the arguments on the next line, or the tool name on a line of its own). A depth key counts in any form: depth: / "depth": (JS, JSON, Python
// dicts), depth= (Python kwargs, PowerShell hashtables), and JS shorthand { depth }. Comment lines are skipped.
// Known limits: arguments built elsewhere and passed by name (const args = {..., depth}; call("ped_read_document",
// args)) or spread in (...args); a depth key more than 40 lines in; a ")" inside a string ends the block early; and an
// end-of-line comment inside the block that names a depth key is flagged.
const COMMENT = /^\s*(\/\/|\/\*|\*|#|<#)/;
const DEPTH_KEY = /["']?\bdepth\b["']?\s*(:|=(?!=))|[{,]\s*depth\s*[,}]/;
function sendsDepth(src) {
  const lines = src.split(/\r?\n/);
  return lines.some((line, n) => {
    const at = line.indexOf("ped_read_document");
    if (at < 0 || COMMENT.test(line)) return false;
    let open = 0, opened = false, block = "";
    for (let k = n, text = line.slice(at); k < lines.length && k < n + 40; text = lines[++k]) {
      if (k > n && COMMENT.test(text)) continue;
      let end = text.length;
      for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if ("({[".includes(c)) { open++; opened = true; }
        else if (")}]".includes(c) && --open <= 0) { end = i + 1; break; }
        else if (c === ";" && open <= 0) { end = i; break; }
      }
      block += `${text.slice(0, end)}\n`;
      if (end < text.length || (opened && open <= 0)) break;
      if (!opened && !/[,\\`]\s*$/.test(text)) break; // nothing opened, no "," or line continuation: the arguments ended
    }
    return DEPTH_KEY.test(block);
  });
}

test("the depth check finds every form of a depth key in a ped_read_document call, and skips comments and messages", () => {
  const sends = {
    "js shorthand": 'await c.call("ped_read_document", { documentType: t, depth });',
    "quoted key": 'client.tool("ped_read_document", {"documentType": "X", "depth": 3})',
    "mcp-call JSON argument": `node mcp-call.mjs 7796 ped_read_document '{"documentType":"X","depth":3}'`,
    "multi-line object": 'call("ped_read_document", {\n  documentType: "X",\n  // a note\n  depth: 3,\n});',
    "python kwarg": 'tool("ped_read_document", dict(documentType="X", depth=3))',
    "powershell hashtable": 'Invoke-Mcp ped_read_document @{ documentType = "X"; depth = 3 }',
    "arguments on the next line": 'call("ped_read_document",\n  { documentType: "X", depth: 3 });',
    "tool name on its own line": 'client.tool(\n  "ped_read_document",\n  {"depth": 3},\n)',
    "shell": 'node mcp-call.mjs 7796 ped_read_document \\\n  \'{"documentType":"X","depth":3}\'',
  };
  const harmless = {
    "a comment": '// ped_read_document refuses depth: read path by path',
    "a message": 'console.log("ped_read_document took depth, ok");',
    "a lisp read in a comment": '# unlike ped_read_document, (read (T N :depth 4)) works',
    "a call without depth, depth on the next statement": 'call("ped_read_document", { paths: ["/"] });\nconst depth = 3;',
    "a list of tool names": 'const READ = new Set(["ped_read_document", "pg_read_page"]);\nconst x = { depth: 1 };',
    "a list of tool names over lines": 'const READ = new Set([\n  "ped_read_document",\n  "pg_read_page",\n]);\nconst x = { depth: 1 };',
    "the call's arguments on the next line, no depth": 'call("ped_read_document",\n  { paths: ["/"] });\nread({ depth: 2 });',
  };
  for (const [k, v] of Object.entries(sends)) assert.equal(sendsDepth(v), true, k);
  for (const [k, v] of Object.entries(harmless)) assert.equal(sendsDepth(v), false, k);
});

test("only lib/mcp.mjs sends depth in a ped_read_document call", () => {
  const files = fs.readdirSync(PLUGIN, { recursive: true }).map(String).filter((f) => /\.(mjs|cjs|js|ps1|psm1|py|sh)$/.test(f) && !/^test[\\/]|node_modules/.test(f));
  assert.ok(files.length > 50, "the plugin's scripts were found");
  const senders = files.filter((f) => sendsDepth(fs.readFileSync(path.join(PLUGIN, f), "utf8"))).map((f) => f.replaceAll("\\", "/"));
  assert.deepEqual(senders, ["skills/studio-pro-authoring/scripts/lib/mcp.mjs"]);
});

const SETTINGS = { "Settings$ProjectSettings": { $Type: "Settings$ProjectSettings", settingsParts: [{ $Type: "Settings$ModelSettings" },
  { $Type: "Settings$ConfigurationSettings", configurations: [{ $Type: "Settings$ServerConfiguration", name: "Other", runtimePortNumber: 1 }, { $Type: "Settings$ServerConfiguration", name: "Default", runtimePortNumber: 59997 }] }] } };

test("app-run: the configured port is read where depth is refused, and where it is taken", async () => {
  const handler = { execute_handler: JSON.stringify({ running: false, launching: false }), query_handlers: JSON.stringify({ handlers: [{ name: "mendix_app" }] }) };
  for (const like of ["11.12", "11.15"]) {
    const s = await fake(SETTINGS, like, handler);
    const ws = workspace({});
    try {
      const r = await run("app-run.mjs", ["--status", "--mcp-port", s.port], ws);
      assert.equal(r.status, 1, r.out); // not running
      assert.match(r.out, /URL from Default configuration's runtime port/, like);
      assert.match(r.out, /^URL=http:\/\/localhost:59997\/$/m, like);
    } finally { s.server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
  }
});

const flow = (called) => ({ $Type: "Microflows$Microflow", objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [
  { $Type: "Microflows$StartEvent" },
  { $Type: "Microflows$ActionActivity", action: { $Type: "Microflows$MicroflowCallAction", microflowCall: { $Type: "Microflows$MicroflowCall", microflow: called } } }] } });
// a loop in a loop in a loop: its call sits deeper than depth 8
const nested = (f, n) => (n ? nested({ $Type: "Microflows$Microflow", objectCollection: { $Type: "Microflows$MicroflowObjectCollection", objects: [{ ...f, $Type: "Microflows$LoopedActivity" }] } }, n - 1) : f);

test("find-affected-tests: a name deep in a test flow is found where depth is refused, and where it is taken", async () => {
  const docs = { "Microflows$Microflow M.UT_A": flow("M.SUB_X"), "Microflows$Microflow M.UT_B": flow("M.SUB_XY") };
  const list = { ped_list_folder: JSON.stringify({ documents: ["UT_A", "UT_B"].map((name) => ({ type: "Microflows$Microflow", name })), folders: [] }) };
  for (const like of ["11.12", "11.15"]) {
    const s = await fake(docs, like, list);
    const ws = workspace({});
    try {
      const r = await run("find-affected-tests.mjs", ["--port", s.port, "--module", "M", "--folder", "T", "M.SUB_X"], ws);
      assert.equal(r.status, 0, r.out);
      assert.match(r.out, /M\.SUB_X: 1 test\(s\)\n {2}M\.UT_A\n/, like);
      assert.doesNotMatch(r.out, /WARNING/, like);
    } finally { s.server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
  }
});

test("find-affected-tests: a flow deeper than the read says so, and one that can't be read stops the search", async () => {
  const s = await fake({ "Microflows$Microflow M.UT_Deep": nested(flow("M.SUB_X"), 3) }, "11.12", { ped_list_folder: JSON.stringify({ documents: [{ type: "Microflows$Microflow", name: "UT_Deep" }] }) });
  const gone = await fake({}, "11.12", { ped_list_folder: JSON.stringify({ documents: [{ type: "Microflows$Microflow", name: "UT_Gone" }] }) });
  const ws = workspace({});
  try {
    const [deep, missing] = await Promise.all([s, gone].map((f) => run("find-affected-tests.mjs", ["--port", f.port, "--module", "M", "--folder", "T", "M.SUB_X"], ws)));
    assert.equal(deep.status, 0, deep.out);
    assert.match(deep.out, /WARNING  M\.UT_Deep was not fully read at depth 8/);
    assert.equal(missing.status, 2, missing.out);
    assert.match(missing.out, /could not read M\.UT_Gone: .*Could not find 'M\.UT_Gone'/);
    assert.doesNotMatch(missing.out, /no test mentions it/);
  } finally { s.server.close(); gone.server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("probe-readonly: reads where depth is refused and still shows the refusal; an unreachable document is recorded", async () => {
  // as on 11.12.6: navigation is readable, project security isn't
  const docs = { ...SETTINGS, "Navigation$NavigationDocument": { $Type: "Navigation$NavigationDocument", profiles: [{ $Type: "Navigation$NavigationProfile", name: "Responsive" }] } };
  const [old, now] = await Promise.all([fake(docs, "11.12"), fake(docs, "11.15")]);
  const ws = workspace({});
  try {
    const [a, b] = await Promise.all([old, now].map((f) => run("probe-readonly.mjs", [f.port, "M"], ws)));
    assert.equal(a.status, 0, a.out);
    assert.match(section(a.out, "project settings"), /DEPTH REFUSED by the connection: .*Unrecognized key[\s\S]*\nOK \(\d+ ms\) read path by path, 2 call\(s\)\n\{"\$Type":"Settings\$ProjectSettings"/);
    assert.match(section(a.out, "navigation"), /DEPTH REFUSED[\s\S]*\nOK \(\d+ ms\) read path by path, 1 call\(s\)\n.*"profiles"/);
    assert.match(section(a.out, "project security"), /DEPTH REFUSED[\s\S]*\nERROR \(\d+ ms\) .*Could not find/);
    assert.match(section(b.out, "project settings"), /\nOK \(\d+ ms\) depth 2 accepted\n/);
    assert.doesNotMatch(b.out, /DEPTH REFUSED/);
  } finally { old.server.close(); now.server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
});

test("probe-writes: its read-backs work where depth is refused and still show the refusal", async () => {
  const docs = { "Security$ModuleSecurity ZZ": { $Type: "Security$ModuleSecurity", moduleRoles: [{ $Type: "Security$ModuleRole", name: "ZZ_Tester" }] },
    "DomainModels$DomainModel ZZ": { $Type: "DomainModels$DomainModel", entities: [{ $Type: "DomainModels$Entity", name: "ZZ_Thing", accessRules: [{ $Type: "DomainModels$AccessRule", defaultMemberAccessRights: "None" }] }] } };
  const [old, now] = await Promise.all([fake(docs, "11.12"), fake(docs, "11.15")]);
  const checkout = workspace({});
  try {
    fs.writeFileSync(path.join(checkout, "A.mpr"), "");
    fs.mkdirSync(path.join(checkout, "mprcontents"));
    fs.writeFileSync(path.join(checkout, "mprcontents", "u.mxunit"), "");
    execFileSync("git", ["init", "-q", checkout]);
    const [a, b] = await Promise.all([old, now].map((f) => run("probe-writes.mjs", [f.port, checkout, "ZZ"], checkout)));
    assert.equal(a.status, 0, a.out);
    for (const l of ["5b", "5d"]) assert.match(section(a.out, l), /DEPTH REFUSED by the connection: .*Unrecognized key[\s\S]*\nOK .*read path by path[\s\S]*"name":"ZZ_Tester"/, l);
    for (const l of ["5g", "5i"]) {
      assert.match(section(a.out, l), /DEPTH REFUSED[\s\S]*\nOK .*read path by path, 1 call\(s\)\n\[\{"\$Type":"DomainModels\$AccessRule","defaultMemberAccessRights":"None"\}\]/, l);
      assert.match(section(b.out, l), /\nOK .*depth 2 accepted\n\[\{"\$Type":"DomainModels\$AccessRule"/, l);
    }
    assert.ok(now.reads.some((r) => r.depth === 2 && r.paths?.[0] === "/entities/0/accessRules"), "11.15 is still asked for the path with depth");
  } finally { old.server.close(); now.server.close(); fs.rmSync(checkout, { recursive: true, force: true }); }
});

test("readDocument from a path: the same answer either way, a missing path is an error, cut counts what is below the read", async () => {
  const docs = { "T D": { $Type: "T", a: { $Type: "A", list: [{ $Type: "L", deep: { $Type: "X", v: 1 } }] } } };
  for (const like of ["11.12", "11.15"]) {
    const s = await fake(docs, like);
    try {
      const client = await connect(s.port);
      const r = await readDocumentFull(client, "T", "D", { path: "/a/list", depth: 3 });
      assert.deepEqual(r.result, docs["T D"].a.list, like);
      assert.ok(!r.cut, like);
      await assert.rejects(readDocumentFull(client, "T", "D", { path: "/nope", depth: 1 }), /read T D \/nope: Property '\/nope' not found/);
      if (like === "11.12") {
        assert.equal((await readDocumentFull(client, "T", "D", { depth: 1 })).cut, 1, "a is below the read");
        assert.match(r.refused, /Unrecognized key/);
      }
    } finally { s.server.close(); }
  }
});

test("readDocument from a path on 11.17: the script reads that much deeper and the path is picked out of its answer", async () => {
  const scripts = [];
  const client = { kind: async () => "script", script: async (s) => { scripts.push(s); return ['(read-result (DomainModels$DomainModel M) (DomainModel (id "a") ((Entity (id "b") "E"))))\n(element-shapes ((signature DomainModels$DomainModel (entities)) (signature DomainModels$Entity (name))))']; } };
  assert.equal((await readDocumentFull(client, "DomainModels$DomainModel", "M", { path: "/entities/0/name", depth: 2 })).result, "E");
  assert.deepEqual(scripts, ["(read (DomainModels$DomainModel M :depth 5))"]);
  await assert.rejects(readDocumentFull(client, "DomainModels$DomainModel", "M", { path: "/entities/1", depth: 2 }), /\/entities\/1: not in the answer/);
});

// ---- the fresh review of SPB-135 -------------------------------------------------------------------------------------
// a connection that answers every read with `results` as given
function answering(results) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const msg = body ? JSON.parse(body) : {};
        const reply = (o) => { res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...o })); };
        if (msg.method === "tools/list") return reply({ result: { tools: [{ name: "ped_read_document" }, { name: "ped_list_folder" }] } });
        if (msg.method !== "tools/call") return reply({ result: {} });
        const text = msg.params.name === "ped_list_folder" ? JSON.stringify({ documents: [{ type: "Microflows$Microflow", name: "UT_A" }] }) : JSON.stringify({ results });
        reply({ result: { content: [{ type: "text", text }], isError: false } });
      });
    });
    server.listen(0, () => resolve({ server, port: server.address().port }));
  });
}

test("review 1: a whole-document read whose answer is an error, or empty, fails with the connection's words", async () => {
  const { probeRead } = await import(new URL("../skills/studio-pro-authoring/scripts/lib/probe-read.mjs", import.meta.url).href);
  for (const [results, words] of [[[{ path: "/", error: "Something broke" }], /Something broke/], [[], /no answer in the reply/]]) {
    const s = await answering(results);
    const ws = workspace({});
    try {
      await assert.rejects(readDocumentFull(await connect(s.port), "Security$ProjectSecurity", null, { depth: 1 }), words);
      assert.match(await probeRead(s.port, { documentType: "Security$ProjectSecurity", depth: 1 }), new RegExp(`^ERROR \\(\\d+ ms\\) .*${words.source}`));
      const r = await run("find-affected-tests.mjs", ["--port", s.port, "--module", "M", "--folder", "T", "M.SUB_X"], ws);
      assert.equal(r.status, 2, r.out);
      assert.match(r.out, new RegExp(`could not read M\\.UT_A: .*${words.source}`));
    } finally { s.server.close(); fs.rmSync(ws, { recursive: true, force: true }); }
  }
});

test("review 4: \"\" and \"/\" read the whole document on every connection; a path ending in \"/\" is refused on every one", async () => {
  const doc = { $Type: "T", a: { $Type: "A", b: { $Type: "B", v: 1 } } };
  const script = { kind: async () => "script", script: async () => ['(read-result (T D) (T (id "1")))'] };
  for (const like of ["11.12", "11.15"]) {
    const s = await fake({ "T D": doc }, like);
    try {
      const client = await connect(s.port);
      for (const p of ["", "/"]) assert.deepEqual((await readDocumentFull(client, "T", "D", { path: p, depth: 3 })).result, doc, `${like} ${JSON.stringify(p)}`);
      assert.ok(s.reads.every((r) => !r.paths || r.paths.every((x) => x === "/" || x.startsWith("/a"))), `${like}: no path "" sent: ${JSON.stringify(s.reads)}`);
      await assert.rejects(readDocumentFull(client, "T", "D", { path: "/a/", depth: 2 }), /\/a\/: a path is a JSON pointer/, like);
    } finally { s.server.close(); }
  }
  await assert.rejects(readDocumentFull(script, "T", "D", { path: "/a/", depth: 2 }), /\/a\/: a path is a JSON pointer/);
});

test("review 3: keys with \"/\" or \"~\" are escaped in path reads and decoded in an 11.17 path (RFC 6901)", async () => {
  // this fake decodes pointers as a real connection does
  const doc = { $Type: "T", "a/b": { $Type: "A", inner: { $Type: "B", v: 1 } }, "t~x": { $Type: "C", inner: { $Type: "D", v: 2 } } };
  const decode = (p) => p.split("/").filter(Boolean).map((k) => k.replace(/~1/g, "/").replace(/~0/g, "~"));
  const sent = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = body ? JSON.parse(body) : {};
      const reply = (o) => { res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }); res.end(msg.id === undefined ? "" : JSON.stringify({ jsonrpc: "2.0", id: msg.id, ...o })); };
      if (msg.method === "tools/list") return reply({ result: { tools: [{ name: "ped_read_document" }] } });
      if (msg.method !== "tools/call") return reply({ result: {} });
      const a = msg.params.arguments;
      if ("depth" in a) return reply({ error: { code: -32602, message: REFUSAL } });
      sent.push(...a.paths);
      const results = a.paths.map((p) => { const v = decode(p).reduce((x, k) => x?.[k], doc); return v === undefined ? { path: p, error: `Property '${p}' not found` } : { path: p, result: shallow(v) }; });
      reply({ result: { content: [{ type: "text", text: JSON.stringify({ results }) }], isError: false } });
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    assert.deepEqual((await readDocumentFull(await connect(server.address().port), "T", "D", { depth: 3 })).result, doc);
    assert.ok(sent.includes("/a~1b") && sent.includes("/t~0x"), JSON.stringify(sent));
  } finally { server.close(); }
  const script = { kind: async () => "script", script: async () => ['(read-result (DomainModels$DomainModel M) (DomainModel (id "a") ((Entity (id "b") "E"))))\n(element-shapes ((signature DomainModels$DomainModel (entities)) (signature DomainModels$Entity (name))))'] };
  // the 11.17 answer has no such key, so the decoded key is what the error names
  await assert.rejects(readDocumentFull(script, "DomainModels$DomainModel", "M", { path: "/a~1b", depth: 1 }), /\/a~1b: not in the answer/);
  const { readObjects } = await import(new URL("../lib/lisp.mjs", import.meta.url).href);
  const tilde = { kind: async () => "script", script: async () => ['(read-result (T D) (T (id "1") "v"))\n(element-shapes ((signature T$T (a/b))))'] };
  assert.equal(readObjects((await tilde.script())[0])[0].value["a/b"], "v", "the fake's answer has a key a/b");
  assert.equal((await readDocumentFull(tilde, "T$T", "D", { path: "/a~1b", depth: 1 })).result, "v");
});

test("review 2: on 11.17 a depth past the script's cap of 8 is reported in cut, which callers warn on", async () => {
  const answer = ['(read-result (DomainModels$DomainModel M) (DomainModel (id "a") ((Entity (id "b") "E"))))\n(element-shapes ((signature DomainModels$DomainModel (entities)) (signature DomainModels$Entity (name))))'];
  const scripts = [];
  const client = { kind: async () => "script", script: async (s) => { scripts.push(s); return answer; } };
  assert.equal((await readDocumentFull(client, "DomainModels$DomainModel", "M", { path: "/entities/0/name", depth: 7 })).cut, 2);
  assert.equal((await readDocumentFull(client, "DomainModels$DomainModel", "M", { path: "/entities/0/name", depth: 5 })).cut, 0);
  assert.deepEqual(scripts, ["(read (DomainModels$DomainModel M :depth 8))", "(read (DomainModels$DomainModel M :depth 8))"]);
});

test("review 6: find-affected-tests lists its exit codes, and nothing answering is exit 2, NO CONNECTION", async () => {
  const src = fs.readFileSync(path.join(SCRIPTS, "find-affected-tests.mjs"), "utf8");
  assert.match(src, /^\/\/ Exit codes: 0 .*\n\/\/ 2 usage .*NO CONNECTION.*couldn't be listed.*\n\/\/ .*/m);
  const closed = http.createServer();
  const port = await new Promise((resolve) => closed.listen(0, "127.0.0.1", () => resolve(closed.address().port)));
  await new Promise((resolve) => closed.close(resolve));
  const ws = workspace({});
  try {
    const r = await run("find-affected-tests.mjs", ["--port", port, "--module", "M", "--folder", "T", "M.SUB_X"], ws);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out.trim(), new RegExp(`^NO CONNECTION on port ${port} \\(.+\\)`));
    assert.doesNotMatch(r.out, /\n\s+at /);
  } finally { fs.rmSync(ws, { recursive: true, force: true }); }
});
