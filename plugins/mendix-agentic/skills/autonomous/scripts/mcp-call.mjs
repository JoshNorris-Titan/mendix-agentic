// Calls one tool on a Studio Pro MCP server and prints its text result.
// Usage: node mcp-call.mjs <port> <tool> ['<json arguments>']   e.g. node mcp-call.mjs 7796 ped_check_errors
// Exit 0 when the call succeeds, 1 when it fails or the tool reports an error.
const [port, tool, argJson = "{}"] = process.argv.slice(2);
const url = `http://localhost:${port}/mcp`;
let session, id = 1;
async function rpc(method, params, notify = false) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(session && { "Mcp-Session-Id": session }) },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({ jsonrpc: "2.0", method, ...(params && { params }), ...(!notify && { id: id++ }) }),
  });
  session = res.headers.get("mcp-session-id") ?? session;
  if (notify) return null;
  const text = await res.text();
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status} ${text.slice(0, 200)}`);
  const json = (res.headers.get("content-type") ?? "").includes("text/event-stream")
    ? JSON.parse(text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).pop())
    : JSON.parse(text);
  if (json.error) throw new Error(`${method}: ${JSON.stringify(json.error)}`);
  return json.result;
}
try {
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "mendix-agentic-mcp-call", version: "1.0.0" } });
  await rpc("notifications/initialized", undefined, true);
  const res = await rpc("tools/call", { name: tool, arguments: JSON.parse(argJson) });
  console.log((res.content ?? []).map((c) => c.text ?? JSON.stringify(c)).join("\n"));
  if (res.isError) process.exit(1);
} catch (e) {
  console.log(`error: ${e.cause?.code ?? e.message}`);
  process.exit(1);
}
