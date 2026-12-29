// SPB-300: lib/vc-answer.mjs, the one reading of an answer to a commit or push, for the scripts' connection and Claude's own call
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { answerKind } from "../lib/vc-answer.mjs";
import { open } from "../lib/vc-connection.mjs";

test("answerKind: only Studio Pro's own refusal is one; nothing sent is never; all the rest may still land", () => {
  const T = {
    ok: [["vc_commit", "Committed successfully.", false], ["vc_push", "Push succeeded.", false]],
    refused: [["vc_commit", "There are no changes to commit."], ["vc_commit", "Error invoking tool 'vc_commit': There are no changes to commit."], ["vc_commit", "Nothing to commit", false], ["vc_commit", "Error: nothing to commit"], ["vc_commit", "The commit was aborted by a hook."],
      ["vc_push", "Push failed: fatal: unable to access: Connection timed out"], ["vc_push", "Push failed: network is unreachable"], ["vc_push", "Push failed: rejected", false], ["vc_push", "Push failed: connect ECONNREFUSED 10.0.0.1:443"],
      ["vc_push", "Error: Your changes could not be sent to the remote repository. fatal: unable to access: Operation timed out"], ["vc_push", "fatal: unable to access 'https://x/': Could not resolve host"], ["vc_commit", "Failed to commit: the index is locked"]],
    never: [["vc_commit", "connect ECONNREFUSED 127.0.0.1:7800"], ["vc_push", "fetch failed: connect ECONNREFUSED"], ["vc_commit", 'MCP server "mendix" is not connected']],
    late: [["vc_commit", ""], ["vc_commit", undefined], ["vc_commit", "Request timed out"], ["vc_commit", "MCP error -32001: Request timed out"], ["vc_commit", "Error invoking tool 'vc_commit': Request did not receive a response within the configured timeout."], ["vc_push", "The operation was aborted due to timeout"],
      ["vc_commit", "fetch failed"], ["vc_commit", "read ECONNRESET"], ["vc_commit", "Error: the socket hang up"], ["vc_commit", "MCP error -32000: Connection closed"], ["vc_commit", "Unexpected end of JSON input"], ["vc_commit", "Streamable HTTP error: 502"], ["vc_commit", "tools/call: HTTP 500 x"], ["vc_commit", "Interrupted by user"], ["vc_commit", "Something nobody has seen", false], ["vc_commit", "Committed successfully.", true]],
  };
  for (const [kind, rows] of Object.entries(T)) for (const [handler, text, failed = true] of rows) assert.equal(answerKind(handler, text, { failed }), kind, `${handler}: ${text}`);
});

test("vc-connection reads by the same rule: whatever breaks after the commit was sent is no answer", async () => {
  const said = (text, isError = true) => (r, id) => r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id, result: { isError, content: [{ type: "text", text }] } }));
  const BROKEN = { sse: (r) => r.writeHead(200, { "Content-Type": "text/event-stream" }).end(), cut: (r) => r.writeHead(200, { "Content-Type": "application/json" }).end('{"jsonrpc":"2.0",'), 500: (r) => r.writeHead(500).end("x"), 502: (r) => r.writeHead(502).end("<html>"), drop: (r, id, q) => q.socket.destroy(), empty: said("", false), odd: said("Hm.") };
  const go = async (answer) => {
    const srv = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => { const m = JSON.parse(b), n = m.params?.name; if (m.id === undefined) return r.writeHead(202).end(); if (n === "execute_handler") return answer(r, m.id, q);
      r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: m.method === "initialize" ? { serverInfo: { version: "11.17.0" } } : m.method === "tools/list" ? { tools: [{ name: "execute_handler" }, { name: "query_handlers" }] } : { content: [{ type: "text", text: JSON.stringify({ handlers: [{ name: "vc_commit" }, { name: "vc_push" }] }) }] } })); }); });
    await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
    try { return await (await open(srv.address().port, { mpr: "C:/a/A.mpr", owner: () => ({ is: "own" }), signIn: () => ({ state: "absent", windows: [] }), decline: () => ({ go() {}, end: async () => 0 }) })).commit("m"); } finally { srv.close(); srv.closeAllConnections(); }
  };
  for (const [name, a] of Object.entries(BROKEN)) { const r = await go(a); assert.deepEqual([r.ok, r.timedOut], [false, true], `${name}: ${JSON.stringify(r)}`); assert.ok(r.text, name); }
  const no = await go(said("There are no changes to commit.")); assert.deepEqual([no.ok, no.timedOut], [false, undefined]);
});
