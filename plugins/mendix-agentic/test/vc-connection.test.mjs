// lib/vc-connection.mjs: commit and push through Studio Pro's connection, only on a version where it is proven (SPB-069).
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { open, provenVersion, nothingToCommit } from "../lib/vc-connection.mjs";

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// A stand-in Studio Pro connection: answers initialize with `version`, lists `tools`, and answers the handlers.
function fakeStudioPro({ version, tools = ["execute_handler", "query_handlers", "read_file"], handlers = ["vc_commit", "vc_push"], answers = {} }) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const m = JSON.parse(body);
      if (m.id === undefined) { res.writeHead(202).end(); return; }
      let result;
      if (m.method === "initialize") result = { serverInfo: { name: "mendix-studio-pro", version } };
      else if (m.method === "tools/list") result = { tools: tools.map((name) => ({ name })) };
      else if (m.method === "tools/call") {
        const { name, arguments: args } = m.params;
        calls.push({ name, args });
        let text;
        if (name === "query_handlers") text = JSON.stringify({ handlers: handlers.map((h) => ({ name: h })) });
        else if (name === "read_file") text = JSON.stringify(answers.changes ?? { changedDocuments: [], changedFiles: [] });
        else if (name === "execute_handler") text = answers[args.name] ?? (args.name === "vc_commit" ? "Committed successfully." : "Push succeeded.");
        result = { content: [{ type: "text", text }], isError: false };
      }
      res.writeHead(200, { "Content-Type": "application/json", "Mcp-Session-Id": "s1" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, calls, close: () => server.close() })));
}

test("provenVersion: 11.17 and later only", () => {
  assert.deepEqual(["11.17.0", "11.18.2", "12.0.0", "11.15.0", "11.12.6", "", null, "x"].map(provenVersion),
    [true, true, true, false, false, false, false, false]);
});

test("nothingToCommit: both of Studio Pro's lists empty", () => {
  assert.equal(nothingToCommit({ changedDocuments: [], changedFiles: [] }), true);
  assert.equal(nothingToCommit({ changedDocuments: [{ unitName: "X" }], changedFiles: [] }), false);
  assert.equal(nothingToCommit({ changedDocuments: [], changedFiles: [{ fullPath: "a" }] }), false);
  assert.equal(nothingToCommit(null), false, "an unread list is not 'nothing'");
});

test("open on 11.17 commits and pushes through the handlers", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0" });
  try {
    const c = await open(sp.port);
    assert.ok(c);
    assert.deepEqual(await c.commit("TT-1: x"), { ok: true, text: "Committed successfully." });
    assert.deepEqual(await c.push(), { ok: true, text: "Push succeeded." });
    const ex = sp.calls.filter((x) => x.name === "execute_handler");
    assert.deepEqual(ex.map((x) => x.args), [{ name: "vc_commit", payload: { message: "TT-1: x" } }, { name: "vc_push", payload: {} }]);
  } finally { sp.close(); }
});

test("open is null on 11.15 (unproven: its sign-in box holds the commit) and on 11.12", async () => {
  for (const version of ["11.15.0", "11.12.6"]) {
    const sp = await fakeStudioPro({ version });
    try {
      assert.equal(await open(sp.port), null, version);
      assert.equal(sp.calls.filter((x) => x.name === "execute_handler").length, 0);
    } finally { sp.close(); }
  }
});

test("open is null without the handlers, or with no port, or nothing listening", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0", handlers: ["mendix_app"] });
  try { assert.equal(await open(sp.port), null); } finally { sp.close(); }
  assert.equal(await open(null), null);
  assert.equal(await open(1, { timeoutMs: 2000 }), null);
});

test("a refusal from Studio Pro is not ok, with its own words", async () => {
  const sp = await fakeStudioPro({ version: "11.17.0", answers: { vc_push: "Push failed: rejected" } });
  try {
    const c = await open(sp.port);
    assert.deepEqual(await c.push(), { ok: false, text: "Push failed: rejected" });
  } finally { sp.close(); }
});

test("vc.mjs and commit.mjs use the connection, and keep Studio Pro's window when it is null", () => {
  const vc = fs.readFileSync(path.join(PLUGIN, "skills", "version-control", "scripts", "vc.mjs"), "utf8");
  assert.match(vc, /conn = await openVc\(project\.mcpPort\)/);
  assert.match(vc, /viaConn \? await connCommit\(message\) : sp\("-Step", "commit"/, "commit falls back to the window");
  assert.match(vc, /behind > 0 \? sp\("-Step", "commit", "-Message", message, "-Combine"/, "a combine stays in the window");
  assert.match(vc, /viaConn \? await connPush\(\) : sp\("-Step", "push"\)/);
  const cm = fs.readFileSync(path.join(PLUGIN, "skills", "autonomous", "scripts", "commit.mjs"), "utf8");
  assert.match(cm, /const conn = await openVc\(project\.mcpPort\)/);
  assert.match(cm, /sp-commit\.ps1/, "11.12 keeps sp-commit.ps1");
});
