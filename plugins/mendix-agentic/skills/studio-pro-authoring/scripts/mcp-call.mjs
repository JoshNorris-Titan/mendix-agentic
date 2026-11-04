// Call the Studio Pro connection directly, outside a Claude session.
// Used by the connection re-test (see ../reference/tested-limits.md) and for diagnosis.
//
//   node mcp-call.mjs <port> tools                      list tools with their input schemas
//   node mcp-call.mjs <port> <tool> '<json arguments>'  call one tool, print its text result
//   node mcp-call.mjs <port> <tool> @<file.json>       the same, arguments read from a file
//                                                      (a whole page is too long for a command line)
//
// It speaks plain MCP over HTTP: initialize, then one request. It does nothing a Claude
// session could not do, and none of the starter's hooks run for calls made through it.
import fs from "node:fs";
const [port, tool, argArg] = process.argv.slice(2);
const argJson = argArg && argArg.startsWith("@") ? fs.readFileSync(argArg.slice(1), "utf8") : argArg;
if (!port || !tool) {
  console.error("usage: node mcp-call.mjs <port> tools | <tool> '<json arguments>'");
  process.exit(2);
}
const url = `http://localhost:${port}/mcp`;
const baseHeaders = { "content-type": "application/json", accept: "application/json, text/event-stream" };

async function post(body, session, timeoutMs = 120000) {
  const headers = { ...baseHeaders, ...(session ? { "mcp-session-id": session } : {}) };
  const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const text = await r.text();
  const data = text.includes("data:")
    ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("")
    : text;
  return { session: r.headers.get("mcp-session-id"), json: data.trim() ? JSON.parse(data) : null };
}

const init = await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mendix-agentic", version: "1" } } });
const session = init.session;
await post({ jsonrpc: "2.0", method: "notifications/initialized" }, session);

if (tool === "tools") {
  const r = await post({ jsonrpc: "2.0", id: 2, method: "tools/list" }, session);
  for (const t of r.json.result.tools) {
    console.log(`## ${t.name}\n${(t.description || "").trim()}\ninput: ${JSON.stringify(t.inputSchema)}\n`);
  }
} else {
  const started = Date.now();
  const r = await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: tool, arguments: argJson ? JSON.parse(argJson) : {} } }, session);
  const res = r.json.result;
  const text = res ? res.content.map((c) => c.text ?? JSON.stringify(c)).join("\n") : JSON.stringify(r.json.error);
  console.log(`${res && res.isError ? "TOOL ERROR" : "OK"} (${Date.now() - started} ms)\n${text}`);
}
